import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { HttpMethod, HttpRequestItem } from '../shared/types.js';
import { pushConsoleLog } from './consoleLog.js';
import { emitRealtime } from './realtimeBus.js';

export interface CapturedProxyEntry {
  id: string;
  timestamp: string;
  method: HttpMethod;
  url: string;
  status: number;
  durationMs: number;
  requestHeaders: Record<string, string>;
  requestBody: string;
  responseBody: string;
}

let proxyServer: http.Server | null = null;
let proxyPort = 8888;
const capturedEntries: CapturedProxyEntry[] = [];

function normalizeMethod(m?: string): HttpMethod {
  const upper = (m ?? 'GET').toUpperCase();
  if (
    upper === 'GET' ||
    upper === 'POST' ||
    upper === 'PUT' ||
    upper === 'PATCH' ||
    upper === 'DELETE' ||
    upper === 'HEAD' ||
    upper === 'OPTIONS'
  ) {
    return upper;
  }
  return 'GET';
}

export async function startProxyCapture(port = 8888) {
  await stopProxyCapture();
  proxyPort = port;

  proxyServer = http.createServer(async (req, res) => {
    const start = performance.now();
    const method = normalizeMethod(req.method);
    const rawUrl = req.url ?? '/';
    const targetUrl = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : `http://${req.headers.host || '127.0.0.1'}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;

    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const reqBody = Buffer.concat(chunks).toString('utf8');

    const fwdHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (!v || k.toLowerCase() === 'host' || k.toLowerCase() === 'proxy-connection') continue;
      fwdHeaders[k] = Array.isArray(v) ? v.join(', ') : v;
    }

    try {
      const upstream = await fetch(targetUrl, {
        method,
        headers: fwdHeaders,
        body: method !== 'GET' && method !== 'HEAD' && reqBody ? reqBody : undefined,
      });
      const respBuf = Buffer.from(await upstream.arrayBuffer());
      const respText = respBuf.toString('utf8');
      const durationMs = Math.round(performance.now() - start);

      const entry: CapturedProxyEntry = {
        id: randomUUID(),
        timestamp: new Date().toISOString(),
        method,
        url: targetUrl,
        status: upstream.status,
        durationMs,
        requestHeaders: fwdHeaders,
        requestBody: reqBody,
        responseBody: respText.slice(0, 10000),
      };
      capturedEntries.unshift(entry);
      if (capturedEntries.length > 200) capturedEntries.length = 200;

      pushConsoleLog('http', 'info', `Proxy ${method} ${targetUrl} -> ${upstream.status} (${durationMs}ms)`);
      emitRealtime({
        channel: 'proxy',
        timestamp: entry.timestamp,
        entry: {
          id: entry.id,
          timestamp: entry.timestamp,
          method: entry.method,
          url: entry.url,
          status: entry.status,
          durationMs: entry.durationMs,
        },
      });

      const outHeaders: Record<string, string> = {};
      upstream.headers.forEach((v, k) => {
        if (k.toLowerCase() !== 'content-encoding' && k.toLowerCase() !== 'transfer-encoding') {
          outHeaders[k] = v;
        }
      });
      res.writeHead(upstream.status, outHeaders);
      res.end(respBuf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Proxy upstream error';
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: msg }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    proxyServer!.once('error', reject);
    proxyServer!.listen(port, '127.0.0.1', () => resolve());
  });

  return getProxyStatus();
}

export async function stopProxyCapture() {
  if (proxyServer) {
    await new Promise<void>((resolve) => proxyServer!.close(() => resolve()));
    proxyServer = null;
  }
  return getProxyStatus();
}

export function getProxyStatus() {
  return {
    running: Boolean(proxyServer),
    port: proxyPort,
    url: `http://127.0.0.1:${proxyPort}`,
    entries: capturedEntries,
  };
}

export function clearProxyEntries() {
  capturedEntries.length = 0;
}

export function toHttpRequestItem(entry: CapturedProxyEntry): HttpRequestItem {
  return {
    id: randomUUID(),
    kind: 'http',
    name: `${entry.method} ${new URL(entry.url).pathname}`,
    method: entry.method,
    url: entry.url,
    params: [],
    pathParams: [],
    headers: Object.entries(entry.requestHeaders).map(([key, value]) => ({
      id: randomUUID(),
      key,
      value,
      enabled: true,
    })),
    auth: { type: 'none' },
    body: entry.requestBody
      ? { mode: 'raw', raw: entry.requestBody, rawLanguage: 'json' }
      : { mode: 'none' },
  };
}
