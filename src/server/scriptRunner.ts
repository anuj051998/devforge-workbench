import crypto from 'node:crypto';
import vm from 'node:vm';
import { fetch as undiciFetch } from 'undici';
import type {
  ExecuteResponsePayload,
  HttpRequestItem,
  TestAssertionResult,
} from '../shared/types.js';

function createCryptoJs() {
  const wrapWordArray = (buf: Buffer) => ({
    toString: (enc?: { stringify?: (w: { _buf: Buffer }) => string }) =>
      enc?.stringify ? enc.stringify({ _buf: buf }) : buf.toString('hex'),
    _buf: buf,
  });

  const toBuf = (input: string | { _buf: Buffer }) =>
    typeof input === 'string' ? Buffer.from(input, 'utf8') : input._buf;

  const hash = (alg: string, msg: string | { _buf: Buffer }) =>
    wrapWordArray(crypto.createHash(alg).update(toBuf(msg)).digest());

  const hmac = (alg: string, msg: string | { _buf: Buffer }, key: string | { _buf: Buffer }) =>
    wrapWordArray(crypto.createHmac(alg, toBuf(key)).update(toBuf(msg)).digest());

  return {
    MD5: (msg: string | { _buf: Buffer }) => hash('md5', msg),
    SHA1: (msg: string | { _buf: Buffer }) => hash('sha1', msg),
    SHA256: (msg: string | { _buf: Buffer }) => hash('sha256', msg),
    SHA512: (msg: string | { _buf: Buffer }) => hash('sha512', msg),
    HmacMD5: (msg: string | { _buf: Buffer }, key: string | { _buf: Buffer }) => hmac('md5', msg, key),
    HmacSHA1: (msg: string | { _buf: Buffer }, key: string | { _buf: Buffer }) => hmac('sha1', msg, key),
    HmacSHA256: (msg: string | { _buf: Buffer }, key: string | { _buf: Buffer }) => hmac('sha256', msg, key),
    HmacSHA512: (msg: string | { _buf: Buffer }, key: string | { _buf: Buffer }) => hmac('sha512', msg, key),
    enc: {
      Base64: {
        stringify: (w: { _buf: Buffer }) => w._buf.toString('base64'),
        parse: (s: string) => wrapWordArray(Buffer.from(s, 'base64')),
      },
      Hex: {
        stringify: (w: { _buf: Buffer }) => w._buf.toString('hex'),
        parse: (s: string) => wrapWordArray(Buffer.from(s, 'hex')),
      },
      Utf8: {
        stringify: (w: { _buf: Buffer }) => w._buf.toString('utf8'),
        parse: (s: string) => wrapWordArray(Buffer.from(s, 'utf8')),
      },
    },
  };
}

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
  const { pendingRequests, ...result } = runScriptInternal(options);
  if (pendingRequests.length > 0) {
    result.logs.push(`[${options.phase}:warn] pm.sendRequest() requires async runner`);
  }
  return result;
}

export async function runScriptAsync(options: {
  code?: string;
  phase: 'pre' | 'post';
  vars: Record<string, string>;
  request: HttpRequestItem;
  response?: ExecuteResponsePayload;
}): Promise<{
  logs: string[];
  tests: TestAssertionResult[];
  envUpdates: Record<string, string>;
  visualizerHtml?: string;
}> {
  const { pendingRequests, ...result } = runScriptInternal(options);
  if (pendingRequests.length > 0) {
    await Promise.all(pendingRequests);
  }
  return result;
}

function runScriptInternal(options: {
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
  pendingRequests: Promise<void>[];
} {
  const logs: string[] = [];
  const tests: TestAssertionResult[] = [];
  const envUpdates: Record<string, string> = {};
  const pendingRequests: Promise<void>[] = [];
  let visualizerHtml: string | undefined;

  if (!options.code?.trim()) {
    return { logs, tests, envUpdates, pendingRequests };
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
    sendRequest: (
      reqOrUrl:
        | string
        | {
            url: string;
            method?: string;
            header?: Record<string, string>;
            headers?: Record<string, string>;
            body?: { mode?: string; raw?: string } | string;
          },
      callback?: (
        err: Error | null,
        res?: {
          code: number;
          status: string;
          headers: Record<string, string>;
          text: () => string;
          json: () => unknown;
        }
      ) => void
    ) => {
      const target =
        typeof reqOrUrl === 'string'
          ? { url: reqOrUrl, method: 'GET' }
          : reqOrUrl;
      const hdrs = target.headers ?? target.header ?? {};
      let bodyStr: string | undefined;
      if (typeof target.body === 'string') {
        bodyStr = target.body;
      } else if (target.body && typeof target.body === 'object' && target.body.raw) {
        bodyStr = target.body.raw;
      }
      const p = undiciFetch(target.url, {
        method: (target.method ?? 'GET').toUpperCase(),
        headers: hdrs,
        body: bodyStr,
      })
        .then(async (res) => {
          const textBody = await res.text();
          const resHeaders: Record<string, string> = {};
          res.headers.forEach((v, k) => {
            resHeaders[k] = v;
          });
          callback?.(null, {
            code: res.status,
            status: res.statusText,
            headers: resHeaders,
            text: () => textBody,
            json: () => JSON.parse(textBody),
          });
        })
        .catch((err) => {
          callback?.(err instanceof Error ? err : new Error(String(err)));
        });
      pendingRequests.push(p);
      return p;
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
      CryptoJS: createCryptoJs(),
      atob: (s: string) => Buffer.from(s, 'base64').toString('binary'),
      btoa: (s: string) => Buffer.from(s, 'binary').toString('base64'),
      URL,
      URLSearchParams,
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

  return { logs, tests, envUpdates, visualizerHtml, pendingRequests };
}
