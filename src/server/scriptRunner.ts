import crypto from 'node:crypto';
import { fetch as undiciFetch } from 'undici';
import type {
  ExecuteResponsePayload,
  HttpRequestItem,
  TestAssertionResult,
} from '../shared/types.js';
import { runInQuickJsSandbox } from './scriptSandbox.js';

function computeCryptoHost(op: string, msg: string, msgEnc: string, key?: string, keyEnc?: string): string {
  const decode = (val: string, enc: string): Buffer => {
    if (enc === 'base64') return Buffer.from(val, 'base64');
    if (enc === 'hex') return Buffer.from(val, 'hex');
    return Buffer.from(val, 'utf8');
  };
  const buf = decode(msg, msgEnc || 'utf8');
  if (op.startsWith('Hmac')) {
    const alg = op.slice(4).toLowerCase();
    const kBuf = decode(key ?? '', keyEnc || 'utf8');
    return crypto.createHmac(alg, kBuf).update(buf).digest('hex');
  }
  return crypto.createHash(op.toLowerCase()).update(buf).digest('hex');
}

const GUEST_PRELUDE = `
(function () {
  const phase = __INIT_PHASE__;
  const varStore = Object.assign({}, __INIT_VARS__ || {});
  const reqData = __INIT_REQUEST__ || {};
  const resData = __INIT_RESPONSE__;

  globalThis.console = {
    log: (...args) => __host_log(phase, args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')),
    warn: (...args) => __host_log(phase + ':warn', args.map(String).join(' ')),
    error: (...args) => __host_log(phase + ':err', args.map(String).join(' ')),
  };

  globalThis.atob = (s) => __host_b64('decode', String(s));
  globalThis.btoa = (s) => __host_b64('encode', String(s));

  const wrapWordArray = (val, enc) => ({
    _val: val,
    _enc: enc,
    toString: (fmt) => {
      if (fmt && fmt._fmt === 'Base64') return __host_hex_to_enc(val, enc, 'base64');
      if (fmt && fmt._fmt === 'Utf8') return __host_hex_to_enc(val, enc, 'utf8');
      if (fmt && fmt._fmt === 'Hex') return __host_hex_to_enc(val, enc, 'hex');
      return enc === 'hex' ? val : __host_hex_to_enc(val, enc, 'hex');
    },
  });

  globalThis.CryptoJS = {
    MD5: (m) => wrapWordArray(__host_crypto('md5', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc), 'hex'),
    SHA1: (m) => wrapWordArray(__host_crypto('sha1', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc), 'hex'),
    SHA256: (m) => wrapWordArray(__host_crypto('sha256', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc), 'hex'),
    SHA512: (m) => wrapWordArray(__host_crypto('sha512', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc), 'hex'),
    HmacMD5: (m, k) => wrapWordArray(__host_crypto('Hmacmd5', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc, typeof k === 'string' ? k : k._val, typeof k === 'string' ? 'utf8' : k._enc), 'hex'),
    HmacSHA1: (m, k) => wrapWordArray(__host_crypto('Hmacsha1', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc, typeof k === 'string' ? k : k._val, typeof k === 'string' ? 'utf8' : k._enc), 'hex'),
    HmacSHA256: (m, k) => wrapWordArray(__host_crypto('Hmacsha256', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc, typeof k === 'string' ? k : k._val, typeof k === 'string' ? 'utf8' : k._enc), 'hex'),
    HmacSHA512: (m, k) => wrapWordArray(__host_crypto('Hmacsha512', typeof m === 'string' ? m : m._val, typeof m === 'string' ? 'utf8' : m._enc, typeof k === 'string' ? k : k._val, typeof k === 'string' ? 'utf8' : k._enc), 'hex'),
    enc: {
      Base64: { _fmt: 'Base64', stringify: (w) => __host_hex_to_enc(w._val, w._enc, 'base64'), parse: (s) => wrapWordArray(String(s), 'base64') },
      Hex: { _fmt: 'Hex', stringify: (w) => __host_hex_to_enc(w._val, w._enc, 'hex'), parse: (s) => wrapWordArray(String(s), 'hex') },
      Utf8: { _fmt: 'Utf8', stringify: (w) => __host_hex_to_enc(w._val, w._enc, 'utf8'), parse: (s) => wrapWordArray(String(s), 'utf8') },
    },
  };

  globalThis.URLSearchParams = class URLSearchParams {
    constructor(init = '') {
      this._pairs = [];
      if (typeof init === 'string') {
        const clean = init.startsWith('?') ? init.slice(1) : init;
        if (clean) {
          for (const part of clean.split('&')) {
            const idx = part.indexOf('=');
            const k = idx === -1 ? part : part.slice(0, idx);
            const v = idx === -1 ? '' : part.slice(idx + 1);
            this._pairs.push([decodeURIComponent(k.replace(/\\+/g, ' ')), decodeURIComponent(v.replace(/\\+/g, ' '))]);
          }
        }
      } else if (init && typeof init === 'object') {
        for (const k of Object.keys(init)) this._pairs.push([k, String(init[k])]);
      }
    }
    get(k) { const f = this._pairs.find((p) => p[0] === k); return f ? f[1] : null; }
    set(k, v) { this.delete(k); this._pairs.push([k, String(v)]); }
    append(k, v) { this._pairs.push([k, String(v)]); }
    delete(k) { this._pairs = this._pairs.filter((p) => p[0] !== k); }
    has(k) { return this._pairs.some((p) => p[0] === k); }
    toString() { return this._pairs.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&'); }
  };

  globalThis.URL = class URL {
    constructor(input) {
      const m = String(input).match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\\/\\/([^/?#]+)([^?#]*)(\\?[^#]*)?(#.*)?$/);
      if (!m) throw new TypeError('Invalid URL: ' + input);
      this.protocol = m[1].toLowerCase() + ':';
      this.host = m[2];
      const hp = m[2].split(':');
      this.hostname = hp[0];
      this.port = hp[1] || '';
      this.pathname = m[3] || '/';
      this.search = m[4] || '';
      this.hash = m[5] || '';
      this.origin = this.protocol + '//' + this.host;
      this.searchParams = new URLSearchParams(this.search);
    }
    toString() {
      const q = this.searchParams.toString();
      return this.origin + this.pathname + (q ? '?' + q : '') + this.hash;
    }
  };

  function createExpect(actual) {
    const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
    return {
      to: {
        equal: (expected) => assert(actual === expected, 'Expected ' + JSON.stringify(actual) + ' to equal ' + JSON.stringify(expected)),
        eql: (expected) => assert(JSON.stringify(actual) === JSON.stringify(expected), 'Expected ' + JSON.stringify(actual) + ' to deeply equal ' + JSON.stringify(expected)),
        include: (sub) => {
          if (typeof actual === 'string') assert(actual.includes(String(sub)), 'Expected "' + actual + '" to include "' + String(sub) + '"');
          else if (Array.isArray(actual)) assert(actual.includes(sub), 'Expected array to include ' + JSON.stringify(sub));
          else if (actual && typeof actual === 'object') assert(Object.prototype.hasOwnProperty.call(actual, String(sub)), 'Expected object to have property "' + String(sub) + '"');
          else assert(false, 'Cannot check include on ' + typeof actual);
        },
        have: { property: (prop) => assert(Boolean(actual && typeof actual === 'object' && prop in actual), 'Expected object to have property "' + prop + '"') },
        be: {
          a: (t) => { const at = Array.isArray(actual) ? 'array' : typeof actual; assert(at === t.toLowerCase(), 'Expected ' + at + ' to be a ' + t); },
          an: (t) => { const at = Array.isArray(actual) ? 'array' : typeof actual; assert(at === t.toLowerCase(), 'Expected ' + at + ' to be an ' + t); },
          above: (n) => assert(Number(actual) > n, 'Expected ' + String(actual) + ' to be above ' + n),
          below: (n) => assert(Number(actual) < n, 'Expected ' + String(actual) + ' to be below ' + n),
          true: () => assert(actual === true, 'Expected ' + String(actual) + ' to be true'),
          false: () => assert(actual === false, 'Expected ' + String(actual) + ' to be false'),
          ok: () => assert(Boolean(actual), 'Expected ' + String(actual) + ' to be truthy'),
        },
        exist: () => assert(actual !== null && actual !== undefined, 'Expected value to exist'),
      },
    };
  }

  const __sendCallbacks = new Map();
  let __sendSeq = 0;
  globalThis.__invokeSendRequestCb = (id, errMsg, resObj) => {
    const cb = __sendCallbacks.get(id);
    __sendCallbacks.delete(id);
    if (!cb) return;
    const wrappedRes = resObj
      ? {
          code: resObj.code,
          status: resObj.status,
          headers: resObj.headers,
          text: () => resObj.text,
          json: () => JSON.parse(resObj.text),
        }
      : undefined;
    cb(errMsg ? new Error(errMsg) : null, wrappedRes);
  };

  globalThis.pm = {
    environment: {
      get: (key) => varStore[key],
      set: (key, val) => { const s = String(val ?? ''); varStore[key] = s; __host_env_set(key, s); },
    },
    collectionVariables: {
      get: (key) => varStore[key],
      set: (key, val) => { varStore[key] = String(val ?? ''); },
    },
    variables: {
      get: (key) => varStore[key],
      set: (key, val) => { varStore[key] = String(val ?? ''); },
    },
    request: reqData,
    response: resData
      ? {
          code: resData.status,
          status: resData.statusText,
          responseTime: resData.durationMs,
          headers: resData.headers,
          text: () => resData.body,
          json: () => JSON.parse(resData.body),
        }
      : undefined,
    test: (name, fn) => {
      try {
        fn();
        __host_test(String(name), true, '');
      } catch (err) {
        __host_test(String(name), false, err && err.message ? err.message : String(err));
      }
    },
    expect: createExpect,
    visualizer: {
      set: (template, data) => __host_visualizer(String(template ?? ''), data ?? null),
    },
    sendRequest: (reqOrUrl, cb) => {
      const id = ++__sendSeq;
      if (typeof cb === 'function') __sendCallbacks.set(id, cb);
      __host_send_request(id, reqOrUrl);
    },
  };

  delete globalThis.__INIT_PHASE__;
  delete globalThis.__INIT_VARS__;
  delete globalThis.__INIT_REQUEST__;
  delete globalThis.__INIT_RESPONSE__;
})();
`;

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
  const logs: string[] = [];
  const tests: TestAssertionResult[] = [];
  const envUpdates: Record<string, string> = {};
  const pendingRequests: Array<
    Promise<{
      id: number;
      errMsg: string | null;
      resObj: { code: number; status: string; headers: Record<string, string>; text: string } | null;
    }>
  > = [];
  let visualizerHtml: string | undefined;

  if (!options.code?.trim()) {
    return { logs, tests, envUpdates, visualizerHtml };
  }

  try {
    await runInQuickJsSandbox({
      code: options.code,
      preludeCode: GUEST_PRELUDE,
      timeoutMs: 1500,
      afterEval: async (invokeGuest) => {
        if (pendingRequests.length === 0) return;
        const settled = await Promise.all(pendingRequests);
        for (const item of settled) {
          invokeGuest(
            `__invokeSendRequestCb(${item.id}, ${JSON.stringify(item.errMsg)}, ${JSON.stringify(item.resObj)});`
          );
        }
      },
      globalsJson: {
        __INIT_PHASE__: options.phase,
        __INIT_VARS__: options.vars,
        __INIT_REQUEST__: {
          url: options.request.url,
          method: options.request.method,
          headers: options.request.headers,
        },
        __INIT_RESPONSE__: options.response ?? null,
      },
      hostFns: {
        __host_log: (tag, msg) => {
          logs.push(`[${String(tag)}] ${String(msg)}`);
        },
        __host_env_set: (key, val) => {
          envUpdates[String(key)] = String(val ?? '');
        },
        __host_test: (name, passed, error) => {
          tests.push(
            passed
              ? { name: String(name), passed: true }
              : { name: String(name), passed: false, error: String(error) }
          );
        },
        __host_b64: (mode, val) => {
          if (mode === 'encode') return Buffer.from(String(val), 'binary').toString('base64');
          return Buffer.from(String(val), 'base64').toString('binary');
        },
        __host_crypto: (op, msg, msgEnc, key, keyEnc) =>
          computeCryptoHost(
            String(op),
            String(msg),
            String(msgEnc || 'utf8'),
            key !== undefined ? String(key) : undefined,
            keyEnc !== undefined ? String(keyEnc) : undefined
          ),
        __host_hex_to_enc: (val, fromEnc, toEnc) => {
          const buf = Buffer.from(
            String(val),
            fromEnc === 'base64' ? 'base64' : fromEnc === 'utf8' ? 'utf8' : 'hex'
          );
          return buf.toString(
            toEnc === 'base64' ? 'base64' : toEnc === 'utf8' ? 'utf8' : 'hex'
          );
        },
        __host_visualizer: (template, data) => {
          const tpl = String(template ?? '');
          const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined;
          const rendered = tpl.replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (_m, pathStr: string) => {
            if (!obj) return '';
            let cur: unknown = obj;
            for (const p of pathStr.split('.')) {
              if (cur && typeof cur === 'object' && p in cur) {
                cur = (cur as Record<string, unknown>)[p];
              } else {
                return '';
              }
            }
            return cur === undefined || cur === null ? '' : String(cur);
          });
          const dataScript = obj ? `<script>window.__PM_DATA__ = ${JSON.stringify(obj)};</script>` : '';
          visualizerHtml = `${dataScript}${rendered}`;
        },
        __host_send_request: (id, reqOrUrl) => {
          const reqId = Number(id);
          const target =
            typeof reqOrUrl === 'string'
              ? { url: reqOrUrl, method: 'GET' }
              : ((reqOrUrl as {
                  url: string;
                  method?: string;
                  header?: Record<string, string>;
                  headers?: Record<string, string>;
                  body?: { mode?: string; raw?: string } | string;
                }) ?? { url: '' });
          const hdrs = target.headers ?? target.header ?? {};
          const bodyStr =
            typeof target.body === 'string'
              ? target.body
              : target.body && typeof target.body === 'object' && target.body.raw
                ? target.body.raw
                : undefined;
          const p = undiciFetch(target.url, {
            method: (target.method ?? 'GET').toUpperCase(),
            headers: hdrs,
            body: bodyStr,
          })
            .then(async (res) => {
              const text = await res.text();
              const headers: Record<string, string> = {};
              res.headers.forEach((v, k) => {
                headers[k] = v;
              });
              return {
                id: reqId,
                errMsg: null,
                resObj: {
                  code: res.status,
                  status: res.statusText,
                  headers,
                  text,
                },
              };
            })
            .catch((err) => {
              const msg = err instanceof Error ? err.message : String(err);
              logs.push(`[${options.phase}:err] sendRequest failed: ${msg}`);
              return { id: reqId, errMsg: msg, resObj: null };
            });
          pendingRequests.push(p);
        },
      },
    });
  } catch (err) {
    logs.push(`[${options.phase}:error] ${err instanceof Error ? err.message : String(err)}`);
  }

  return { logs, tests, envUpdates, visualizerHtml };
}
