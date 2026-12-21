import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { Agent, fetch as undiciFetch, ProxyAgent } from 'undici';
import type {
  AppSettings,
  AuthConfig,
  ExecuteResponsePayload,
  HttpRequestItem,
  ProjectSettings,
} from '../shared/types.js';
import { buildCookieHeaderForUrl, upsertResponseCookies } from './cookieJar.js';
import { emitRealtime } from './realtimeBus.js';
import { applyPathParams, interpolateString } from './variables.js';

export async function executeHttpRequest(
  reqItem: HttpRequestItem,
  vars: Record<string, string>,
  settings: ProjectSettings,
  inheritedAuth?: AuthConfig,
  appSettings?: AppSettings,
  cookieFolderPath?: string
): Promise<ExecuteResponsePayload> {
  const start = performance.now();
  let resolvedUrl = '';

  try {
    const rawUrl = interpolateString(reqItem.url.trim(), vars);
    const withPathParams = applyPathParams(rawUrl, reqItem.pathParams ?? [], vars);
    const urlObj = new URL(
      /^https?:\/\//i.test(withPathParams) ? withPathParams : `http://${withPathParams}`
    );

    // Apply enabled query params
    for (const param of reqItem.params ?? []) {
      if (param.enabled && param.key.trim()) {
        urlObj.searchParams.set(
          interpolateString(param.key.trim(), vars),
          interpolateString(param.value, vars)
        );
      }
    }

    // Resolve effective auth
    const auth =
      reqItem.auth.type === 'inherit' && inheritedAuth ? inheritedAuth : reqItem.auth;

    const headers: Record<string, string> = {};
    for (const h of reqItem.headers ?? []) {
      if (h.enabled && h.key.trim()) {
        headers[interpolateString(h.key.trim(), vars)] = interpolateString(h.value, vars);
      }
    }

    if ((auth.type === 'bearer' || auth.type === 'oauth2') && auth.bearerToken) {
      headers['Authorization'] = `Bearer ${interpolateString(auth.bearerToken, vars)}`;
    } else if (auth.type === 'basic') {
      const user = interpolateString(auth.basicUsername ?? '', vars);
      const pass = interpolateString(auth.basicPassword ?? '', vars);
      const token = Buffer.from(`${user}:${pass}`).toString('base64');
      headers['Authorization'] = `Basic ${token}`;
    } else if (auth.type === 'apikey' && auth.apiKeyName && auth.apiKeyValue) {
      const keyName = interpolateString(auth.apiKeyName, vars);
      const keyVal = interpolateString(auth.apiKeyValue, vars);
      if (auth.apiKeyIn === 'query') {
        urlObj.searchParams.set(keyName, keyVal);
      } else {
        headers[keyName] = keyVal;
      }
    }

    resolvedUrl = urlObj.toString();

    if (appSettings?.defaultHeaders?.length) {
      for (const dh of appSettings.defaultHeaders) {
        if (!dh.enabled || !dh.key.trim()) continue;
        const k = interpolateString(dh.key.trim(), vars);
        if (!hasHeaderCaseInsensitive(headers, k)) {
          headers[k] = interpolateString(dh.value, vars);
        }
      }
    }
    if (!hasHeaderCaseInsensitive(headers, 'accept')) {
      headers['Accept'] = '*/*';
    }
    if (appSettings?.defaultUserAgent?.trim() && !hasHeaderCaseInsensitive(headers, 'user-agent')) {
      headers['User-Agent'] = appSettings.defaultUserAgent.trim();
    }
    if (appSettings?.noCacheHeader && !hasHeaderCaseInsensitive(headers, 'cache-control')) {
      headers['Cache-Control'] = 'no-cache';
    }
    if (cookieFolderPath && !hasHeaderCaseInsensitive(headers, 'cookie')) {
      const cookieHdr = await buildCookieHeaderForUrl(cookieFolderPath, resolvedUrl);
      if (cookieHdr) headers['Cookie'] = cookieHdr;
    }

    // Prepare body
    let bodyPayload: string | Buffer | undefined;
    const methodAllowsBody = reqItem.method !== 'GET' && reqItem.method !== 'HEAD';
    if (methodAllowsBody && reqItem.body.mode !== 'none') {
      if (reqItem.body.mode === 'json') {
        bodyPayload = interpolateString(reqItem.body.raw ?? '', vars);
        if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
          headers['Content-Type'] = 'application/json';
        }
      } else if (reqItem.body.mode === 'binary') {
        if (reqItem.body.binaryBase64) {
          bodyPayload = Buffer.from(reqItem.body.binaryBase64, 'base64');
        }
        if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
          headers['Content-Type'] =
            reqItem.body.binaryMime || 'application/octet-stream';
        }
      } else if (reqItem.body.mode === 'graphql') {
        const query = interpolateString(reqItem.body.graphqlQuery ?? '', vars);
        let variables: unknown = {};
        const rawVars = interpolateString(reqItem.body.graphqlVariables ?? '{}', vars).trim();
        if (rawVars) {
          try {
            variables = JSON.parse(rawVars);
          } catch {
            variables = {};
          }
        }
        bodyPayload = JSON.stringify({ query, variables });
        if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
          headers['Content-Type'] = 'application/json';
        }
      } else if (reqItem.body.mode === 'raw') {
        bodyPayload = interpolateString(reqItem.body.raw ?? '', vars);
        if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
          const lang = reqItem.body.rawLanguage ?? 'text';
          headers['Content-Type'] =
            lang === 'json'
              ? 'application/json'
              : lang === 'xml'
                ? 'application/xml'
                : lang === 'html'
                  ? 'text/html'
                  : 'text/plain';
        }
      } else if (reqItem.body.mode === 'urlencoded') {
        const sp = new URLSearchParams();
        for (const item of reqItem.body.urlencoded ?? []) {
          if (item.enabled && item.key.trim()) {
            sp.append(
              interpolateString(item.key.trim(), vars),
              interpolateString(item.value, vars)
            );
          }
        }
        bodyPayload = sp.toString();
        if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }
      } else if (reqItem.body.mode === 'formdata') {
        const fd = new FormData();
        for (const item of reqItem.body.formdata ?? []) {
          if (!item.enabled || !item.key.trim()) continue;
          const k = interpolateString(item.key.trim(), vars);
          if (item.type === 'file') {
            const fileList =
              item.files && item.files.length > 0
                ? item.files
                : item.fileBase64
                  ? [
                      {
                        fileName: item.fileName || 'file',
                        fileMime: item.fileMime || 'application/octet-stream',
                        fileBase64: item.fileBase64,
                      },
                    ]
                  : [];
            for (const f of fileList) {
              const bytes = Buffer.from(f.fileBase64, 'base64');
              const blob = new Blob([bytes], {
                type: item.contentType?.trim() || f.fileMime || 'application/octet-stream',
              });
              fd.append(k, blob, f.fileName || 'file');
            }
          } else {
            const val = interpolateString(item.value, vars);
            const explicitCt =
              item.contentType?.trim() ||
              (item.type === 'json'
                ? 'application/json'
                : item.type === 'xml'
                  ? 'application/xml'
                  : '');
            if (explicitCt) {
              const blob = new Blob([val], { type: explicitCt });
              fd.append(k, blob, `${k}.${item.type === 'json' ? 'json' : item.type === 'xml' ? 'xml' : 'txt'}`);
            } else {
              fd.append(k, val);
            }
          }
        }
        const tempRes = new Response(fd);
        const ct = tempRes.headers.get('content-type');
        if (ct) headers['Content-Type'] = ct;
        bodyPayload = Buffer.from(await tempRes.arrayBuffer());
      }
    }

    if (auth.type === 'awsv4' && auth.awsAccessKeyId && auth.awsSecretAccessKey) {
      const accessKey = interpolateString(auth.awsAccessKeyId, vars);
      const secretKey = interpolateString(auth.awsSecretAccessKey, vars);
      const region = interpolateString(auth.awsRegion || 'us-east-1', vars);
      const service = interpolateString(auth.awsService || 'execute-api', vars);
      const sessionToken = auth.awsSessionToken
        ? interpolateString(auth.awsSessionToken, vars)
        : undefined;
      signAwsV4({
        method: reqItem.method,
        urlObj,
        headers,
        body: bodyPayload,
        accessKey,
        secretKey,
        region,
        service,
        sessionToken,
      });
    }

    const connectOpts: Record<string, unknown> = {
      rejectUnauthorized: settings.verifySsl,
    };
    if (settings.certPemPath?.trim() && settings.keyPemPath?.trim()) {
      connectOpts.cert = await fs.readFile(settings.certPemPath.trim());
      connectOpts.key = await fs.readFile(settings.keyPemPath.trim());
    } else if (settings.pfxPath?.trim()) {
      connectOpts.pfx = await fs.readFile(settings.pfxPath.trim());
      if (settings.passphrase) connectOpts.passphrase = settings.passphrase;
    }

    const dispatcher = appSettings?.proxyUrl?.trim()
      ? new ProxyAgent({
          uri: appSettings.proxyUrl.trim(),
          requestTls: connectOpts,
        })
      : new Agent({
          connect: connectOpts,
        });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), settings.timeoutMs || 30000);

    try {
      const response = await undiciFetch(resolvedUrl, {
        method: reqItem.method,
        headers,
        body: bodyPayload,
        dispatcher,
        signal: controller.signal,
        redirect: settings.followRedirects ? 'follow' : 'manual',
      });

      const arrayBuf = await response.arrayBuffer();
      const durationMs = Math.round(performance.now() - start);
      const buffer = Buffer.from(arrayBuf);
      const contentType = response.headers.get('content-type') ?? 'text/plain';
      const contentDisposition = response.headers.get('content-disposition') ?? '';
      const mimeOnly = contentType.split(';')[0].trim().toLowerCase();
      const MAX_BODY_BYTES = 5 * 1024 * 1024;
      const isBinary =
        (mimeOnly.startsWith('image/') && !mimeOnly.includes('svg')) ||
        mimeOnly === 'application/pdf' ||
        mimeOnly.startsWith('audio/') ||
        mimeOnly.startsWith('video/') ||
        mimeOnly === 'application/octet-stream' ||
        mimeOnly === 'application/zip' ||
        mimeOnly === 'application/gzip' ||
        mimeOnly.startsWith('application/vnd.') ||
        mimeOnly.startsWith('font/') ||
        (/attachment/i.test(contentDisposition) &&
          !mimeOnly.startsWith('text/') &&
          !mimeOnly.includes('json') &&
          !mimeOnly.includes('xml'));
      const responseText = isBinary
        ? `data:${mimeOnly || 'application/octet-stream'};base64,${buffer.subarray(0, MAX_BODY_BYTES).toString('base64')}`
        : buffer.byteLength > MAX_BODY_BYTES
          ? buffer.subarray(0, MAX_BODY_BYTES).toString('utf8') +
            `\n\n/* ... truncated (${buffer.byteLength} bytes total) ... */`
          : buffer.toString('utf8');

      const respHeaders: Record<string, string> = {};
      const cookies: Array<{ name: string; value: string; raw: string }> = [];

      const setCookies = response.headers.getSetCookie?.() ?? [];
      if (setCookies.length > 0) {
        respHeaders['set-cookie'] = setCookies.join('\n');
        for (const rawCookie of setCookies) {
          const firstPart = rawCookie.split(';')[0] ?? '';
          const eqIdx = firstPart.indexOf('=');
          if (eqIdx > 0) {
            cookies.push({
              name: firstPart.slice(0, eqIdx).trim(),
              value: firstPart.slice(eqIdx + 1).trim(),
              raw: rawCookie,
            });
          }
        }
      }

      response.headers.forEach((v, k) => {
        if (k.toLowerCase() !== 'set-cookie') {
          respHeaders[k] = v;
        }
      });

      if (cookieFolderPath && cookies.length > 0) {
        await upsertResponseCookies(cookieFolderPath, resolvedUrl, cookies);
      }

      emitRealtime({
        channel: 'http',
        timestamp: new Date().toISOString(),
        phase: 'done',
        method: reqItem.method,
        url: response.url || resolvedUrl,
        status: response.status,
        durationMs,
      });

      return {
        ok: response.status >= 200 && response.status < 400,
        status: response.status,
        statusText: response.statusText || getStatusText(response.status),
        durationMs,
        sizeBytes: buffer.byteLength,
        resolvedUrl: response.url || resolvedUrl,
        requestHeaders: headers,
        headers: respHeaders,
        cookies,
        body: responseText,
        contentType: respHeaders['content-type'] ?? 'text/plain',
      };
    } finally {
      clearTimeout(timer);
      await dispatcher.close();
    }
  } catch (err) {
    const durationMs = Math.round(performance.now() - start);
    const message = formatErrorWithCause(err);
    emitRealtime({
      channel: 'http',
      timestamp: new Date().toISOString(),
      phase: 'error',
      method: reqItem.method,
      url: resolvedUrl || reqItem.url,
      durationMs,
      error: message,
    });
    return {
      ok: false,
      status: 0,
      statusText: 'Network Error',
      durationMs,
      sizeBytes: 0,
      resolvedUrl: resolvedUrl || reqItem.url,
      requestHeaders: {},
      headers: {},
      cookies: [],
      body: '',
      contentType: 'text/plain',
      error: message,
    };
  }
}

function hasHeaderCaseInsensitive(headers: Record<string, string>, target: string): boolean {
  const lower = target.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === lower);
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function signAwsV4(opts: {
  method: string;
  urlObj: URL;
  headers: Record<string, string>;
  body?: string | Buffer;
  accessKey: string;
  secretKey: string;
  region: string;
  service: string;
  sessionToken?: string;
}): void {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const host = opts.urlObj.host;
  const payloadHash = sha256Hex(opts.body ?? '');

  opts.headers['Host'] = host;
  opts.headers['X-Amz-Date'] = amzDate;
  opts.headers['X-Amz-Content-Sha256'] = payloadHash;
  if (opts.sessionToken) {
    opts.headers['X-Amz-Security-Token'] = opts.sessionToken;
  }

  const canonicalHeadersList = Object.entries(opts.headers)
    .map(([k, v]) => [k.toLowerCase(), v.trim()] as const)
    .sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = canonicalHeadersList
    .map(([k, v]) => `${k}:${v}\n`)
    .join('');
  const signedHeaders = canonicalHeadersList.map(([k]) => k).join(';');

  const sortedParams = Array.from(opts.urlObj.searchParams.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  const canonicalQuery = sortedParams
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const canonicalRequest = [
    opts.method.toUpperCase(),
    opts.urlObj.pathname || '/',
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${opts.region}/${opts.service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${opts.secretKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, opts.region);
  const kService = hmacSha256(kRegion, opts.service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign)
    .digest('hex');

  opts.headers['Authorization'] =
    `AWS4-HMAC-SHA256 Credential=${opts.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
}

function formatErrorWithCause(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as Error & { cause?: unknown }).cause;
  if (!cause) return err.message;
  if (cause instanceof Error) {
    const code = (cause as Error & { code?: string }).code;
    const causeText = code && !cause.message.includes(code) ? `${code}: ${cause.message}` : cause.message;
    return causeText && causeText !== err.message ? `${err.message} (${causeText})` : err.message;
  }
  if (typeof cause === 'object') {
    const c = cause as { code?: string; message?: string };
    const parts = [c.code, c.message].filter(Boolean).join(': ');
    return parts ? `${err.message} (${parts})` : err.message;
  }
  return `${err.message} (${String(cause)})`;
}

function getStatusText(code: number): string {
  const map: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    202: 'Accepted',
    204: 'No Content',
    301: 'Moved Permanently',
    302: 'Found',
    304: 'Not Modified',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    409: 'Conflict',
    422: 'Unprocessable Entity',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  };
  return map[code] ?? '';
}
