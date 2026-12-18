import vm from 'node:vm';
import type {
  ExecuteResponsePayload,
  HttpRequestItem,
  TestAssertionResult,
} from '../shared/types.js';

function createExpect(actual: unknown) {
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(msg);
  };

  const toObj = {
    equal: (expected: unknown) =>
      assert(actual === expected, `Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`),
    eql: (expected: unknown) =>
      assert(
        JSON.stringify(actual) === JSON.stringify(expected),
        `Expected ${JSON.stringify(actual)} to deeply equal ${JSON.stringify(expected)}`
      ),
    include: (sub: unknown) => {
      if (typeof actual === 'string') {
        assert(actual.includes(String(sub)), `Expected "${actual}" to include "${String(sub)}"`);
      } else if (Array.isArray(actual)) {
        assert(actual.includes(sub), `Expected array to include ${JSON.stringify(sub)}`);
      } else if (actual && typeof actual === 'object') {
        assert(
          Object.prototype.hasOwnProperty.call(actual, String(sub)),
          `Expected object to have property "${String(sub)}"`
        );
      } else {
        assert(false, `Cannot check include on ${typeof actual}`);
      }
    },
    have: {
      property: (prop: string) =>
        assert(
          Boolean(actual && typeof actual === 'object' && prop in (actual as object)),
          `Expected object to have property "${prop}"`
        ),
    },
    be: {
      a: (typeName: string) => {
        const actualType = Array.isArray(actual) ? 'array' : typeof actual;
        assert(actualType === typeName.toLowerCase(), `Expected ${actualType} to be a ${typeName}`);
      },
      an: (typeName: string) => {
        const actualType = Array.isArray(actual) ? 'array' : typeof actual;
        assert(actualType === typeName.toLowerCase(), `Expected ${actualType} to be an ${typeName}`);
      },
      above: (n: number) =>
        assert(Number(actual) > n, `Expected ${String(actual)} to be above ${n}`),
      below: (n: number) =>
        assert(Number(actual) < n, `Expected ${String(actual)} to be below ${n}`),
      true: () => assert(actual === true, `Expected ${String(actual)} to be true`),
      false: () => assert(actual === false, `Expected ${String(actual)} to be false`),
      ok: () => assert(Boolean(actual), `Expected ${String(actual)} to be truthy`),
    },
    exist: () => assert(actual !== null && actual !== undefined, 'Expected value to exist'),
  };

  return { to: toObj };
}

export function runScript(options: {
  code?: string;
  phase: 'pre' | 'post';
  vars: Record<string, string>;
  request: HttpRequestItem;
  response?: ExecuteResponsePayload;
}): {
  logs: string[];
  tests: TestAssertionResult[];
  envUpdates: Record<string, string>;
  visualizerHtml?: string;
} {
  const logs: string[] = [];
  const tests: TestAssertionResult[] = [];
  const envUpdates: Record<string, string> = {};
  let visualizerHtml: string | undefined;

  if (!options.code?.trim()) {
    return { logs, tests, envUpdates };
  }

  const varStore = { ...options.vars };

  const pm = {
    environment: {
      get: (key: string) => varStore[key],
      set: (key: string, val: unknown) => {
        const s = String(val ?? '');
        varStore[key] = s;
        envUpdates[key] = s;
      },
    },
    collectionVariables: {
      get: (key: string) => varStore[key],
      set: (key: string, val: unknown) => {
        varStore[key] = String(val ?? '');
      },
    },
    variables: {
      get: (key: string) => varStore[key],
      set: (key: string, val: unknown) => {
        varStore[key] = String(val ?? '');
      },
    },
    request: {
      url: options.request.url,
      method: options.request.method,
      headers: options.request.headers,
    },
    response: options.response
      ? {
          code: options.response.status,
          status: options.response.statusText,
          responseTime: options.response.durationMs,
          headers: options.response.headers,
          text: () => options.response!.body,
          json: () => JSON.parse(options.response!.body),
        }
      : undefined,
    test: (name: string, fn: () => void) => {
      try {
        fn();
        tests.push({ name, passed: true });
      } catch (err) {
        tests.push({
          name,
          passed: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
    expect: createExpect,
    visualizer: {
      set: (template: string, data?: Record<string, unknown>) => {
        const rendered = String(template ?? '').replace(
          /\{\{([a-zA-Z0-9_.-]+)\}\}/g,
          (_m, pathStr: string) => {
            if (!data || typeof data !== 'object') return '';
            const parts = pathStr.split('.');
            let cur: unknown = data;
            for (const p of parts) {
              if (cur && typeof cur === 'object' && p in cur) {
                cur = (cur as Record<string, unknown>)[p];
              } else {
                return '';
              }
            }
            return cur === undefined || cur === null ? '' : String(cur);
          }
        );
        const dataScript = data
          ? `<script>window.__PM_DATA__ = ${JSON.stringify(data)};</script>`
          : '';
        visualizerHtml = `${dataScript}${rendered}`;
      },
    },
  };

  const sandboxConsole = {
    log: (...args: unknown[]) =>
      logs.push(
        `[${options.phase}] ` +
          args
            .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
            .join(' ')
      ),
    warn: (...args: unknown[]) =>
      logs.push(`[${options.phase}:warn] ` + args.map(String).join(' ')),
    error: (...args: unknown[]) =>
      logs.push(`[${options.phase}:err] ` + args.map(String).join(' ')),
  };

  try {
    const context = vm.createContext({
      pm,
      console: sandboxConsole,
      JSON,
      Math,
      Date,
    });
    vm.runInContext(options.code, context, { timeout: 1000 });
  } catch (err) {
    logs.push(
      `[${options.phase}:error] ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return { logs, tests, envUpdates, visualizerHtml };
}
