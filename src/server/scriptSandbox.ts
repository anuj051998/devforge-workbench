import { getQuickJS, type QuickJSWASMModule } from 'quickjs-emscripten';

let qjsPromise: Promise<QuickJSWASMModule> | null = null;

export function getSandboxModule(): Promise<QuickJSWASMModule> {
  if (!qjsPromise) {
    qjsPromise = getQuickJS();
  }
  return qjsPromise;
}

export type SandboxHostFn = (...args: unknown[]) => unknown;

export interface RunQuickJsOptions {
  code: string;
  preludeCode?: string;
  globalsJson?: Record<string, unknown>;
  hostFns?: Record<string, SandboxHostFn>;
  afterEval?: (invokeGuest: (callCode: string) => void) => Promise<void>;
  timeoutMs?: number;
  memoryLimitBytes?: number;
}

/**
 * Executes untrusted JavaScript inside an isolated QuickJS WebAssembly runtime.
 * Only JSON-serialized copies of data and narrow host callbacks cross the boundary;
 * no host V8 objects, prototypes, `process`, `require`, or `fs` are reachable.
 */
export async function runInQuickJsSandbox(options: RunQuickJsOptions): Promise<void> {
  const QuickJS = await getSandboxModule();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(options.memoryLimitBytes ?? 32 * 1024 * 1024);
  runtime.setMaxStackSize(512 * 1024);

  const startedAt = Date.now();
  const timeoutMs = options.timeoutMs ?? 1000;
  runtime.setInterruptHandler(() => Date.now() - startedAt > timeoutMs);

  const vm = runtime.newContext();
  try {
    // Inject copied JSON globals
    if (options.globalsJson) {
      const jsonStr = JSON.stringify(options.globalsJson);
      const handle = vm.newString(jsonStr);
      vm.setProp(vm.global, '__SANDBOX_INIT_JSON__', handle);
      handle.dispose();
      const initRes = vm.evalCode(`
        (() => {
          const __init = JSON.parse(__SANDBOX_INIT_JSON__);
          for (const k of Object.keys(__init)) {
            globalThis[k] = __init[k];
          }
          delete globalThis.__SANDBOX_INIT_JSON__;
        })();
      `);
      if (initRes.error) {
        const errVal = vm.dump(initRes.error);
        initRes.error.dispose();
        throw new Error(typeof errVal === 'object' && errVal && 'message' in errVal ? String((errVal as { message: unknown }).message) : String(errVal));
      }
      initRes.value.dispose();
    }

    // Inject narrow host callbacks (passing only dumped JSON primitives across boundary)
    if (options.hostFns) {
      for (const [fnName, fn] of Object.entries(options.hostFns)) {
        const fnHandle = vm.newFunction(fnName, (...argHandles) => {
          const jsArgs = argHandles.map((h) => vm.dump(h));
          const ret = fn(...jsArgs);
          if (ret === undefined) return vm.undefined;
          const retJson = JSON.stringify(ret);
          const strHandle = vm.newString(retJson);
          // Parse inside guest so no host object reference ever enters guest
          const parsed = vm.evalCode(`JSON.parse(${JSON.stringify(retJson)})`);
          strHandle.dispose();
          if (parsed.error) {
            parsed.error.dispose();
            return vm.undefined;
          }
          return parsed.value;
        });
        vm.setProp(vm.global, fnName, fnHandle);
        fnHandle.dispose();
      }
    }

    if (options.preludeCode) {
      const preRes = vm.evalCode(options.preludeCode, 'sandbox-prelude.js');
      if (preRes.error) {
        const errVal = vm.dump(preRes.error);
        preRes.error.dispose();
        throw new Error(
          typeof errVal === 'object' && errVal && 'message' in errVal
            ? String((errVal as { message: unknown }).message)
            : String(errVal)
        );
      }
      preRes.value.dispose();
    }

    const res = vm.evalCode(options.code, 'user-script.js');
    if (res.error) {
      const errVal = vm.dump(res.error);
      res.error.dispose();
      const msg =
        typeof errVal === 'object' && errVal && 'message' in errVal
          ? String((errVal as { message: unknown }).message)
          : String(errVal);
      throw new Error(msg);
    }
    res.value.dispose();

    if (options.afterEval) {
      await options.afterEval((callCode: string) => {
        const cbRes = vm.evalCode(callCode, 'sandbox-callback.js');
        if (cbRes.error) {
          const errVal = vm.dump(cbRes.error);
          cbRes.error.dispose();
          throw new Error(
            typeof errVal === 'object' && errVal && 'message' in errVal
              ? String((errVal as { message: unknown }).message)
              : String(errVal)
          );
        }
        cbRes.value.dispose();
      });
    }
  } finally {
    vm.dispose();
    runtime.dispose();
  }
}
