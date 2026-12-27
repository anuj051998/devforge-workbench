import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import type { ApiFlow, Collection, HttpMethod, HttpRequestItem } from '../../shared/types.js';
import { toolHistoryRepository } from '../repository/index.js';
import {
  ensureProjectFolder,
  getFlows,
  saveCollection,
  saveFlows,
  saveProjectMeta,
} from '../storage.js';
import { buildAutoWiredFlowFromTraffic } from './sequenceGeneratorService.js';

export interface BrowserTabTarget {
  id: string;
  title: string;
  url: string;
  type: string;
  webSocketDebuggerUrl?: string;
}

export interface RecordedTabCall {
  id: string;
  requestId: string;
  timestamp: string;
  method: HttpMethod;
  url: string;
  resourceType: string;
  status: number;
  statusText: string;
  durationMs: number;
  ttfbMs: number;
  sizeBytes: number;
  requestHeaders: Record<string, string>;
  requestBody: string;
  responseHeaders: Record<string, string>;
  responseBody: string;
  error?: string;
}

export interface RecordedWsFrame {
  id: string;
  requestId: string;
  url: string;
  direction: 'sent' | 'received';
  timestamp: string;
  payload: string;
}

interface PendingCall {
  id: string;
  requestId: string;
  startTimeMs: number;
  wallTimeIso: string;
  method: HttpMethod;
  url: string;
  resourceType: string;
  requestHeaders: Record<string, string>;
  requestBody: string;
  status: number;
  statusText: string;
  ttfbMs: number;
  responseHeaders: Record<string, string>;
}

let activeWs: WebSocket | null = null;
let recordingState = {
  recording: false,
  targetId: '',
  targetTitle: '',
  targetUrl: '',
  startedAt: '',
  includeAllTypes: false,
};
let recordedCalls: RecordedTabCall[] = [];
let recordedWsFrames: RecordedWsFrame[] = [];
let recorderHydrated = false;

function ensureRecorderHydrated(): void {
  if (recorderHydrated) return;
  recorderHydrated = true;
  void toolHistoryRepository
    .listByTool('browser-recorder', 500)
    .then((rows) => {
      for (const row of rows) {
        if (row.response && typeof row.response === 'object') {
          const call = row.response as RecordedTabCall;
          if (!recordedCalls.some((c) => c.id === call.id)) {
            recordedCalls.push(call);
          }
        }
      }
    })
    .catch(() => {});
}

function persistRecordedCall(call: RecordedTabCall): void {
  void toolHistoryRepository.record(
    'browser-recorder',
    `${call.method} ${call.url} → ${call.status}`,
    { method: call.method, url: call.url, headers: call.requestHeaders, body: call.requestBody },
    call,
    call.id
  );
}
const wsUrlMap = new Map<string, string>();
const pendingMap = new Map<string, PendingCall>();
let cdpMsgId = 1;
const bodyWaiters = new Map<number, (body: string) => void>();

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

export async function listBrowserTabs(port = 9223): Promise<{
  available: boolean;
  port: number;
  tabs: BrowserTabTarget[];
  error?: string;
}> {
  try {
    let res = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(2000),
    });
    if (res.status === 404) {
      res = await fetch(`http://127.0.0.1:${port}/json`, {
        signal: AbortSignal.timeout(2000),
      });
    }
    if (!res.ok) {
      return {
        available: false,
        port,
        tabs: [],
        error: `CDP endpoint on port ${port} returned HTTP ${res.status}`,
      };
    }
    const raw = (await res.json()) as BrowserTabTarget[];
    const tabs = raw.filter(
      (t) => t.type === 'page' && !t.url.startsWith('devtools://')
    );
    return { available: true, port, tabs };
  } catch (err) {
    return {
      available: false,
      port,
      tabs: [],
      error:
        err instanceof Error
          ? err.message
          : `No browser remote-debugging endpoint found on port ${port}`,
    };
  }
}

async function findBrowserExecutable(): Promise<string | null> {
  const candidates =
    process.platform === 'win32'
      ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
      : process.platform === 'darwin'
        ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge'];

  for (const p of candidates) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // try next
    }
  }
  return null;
}

export async function launchInspectorBrowser(opts: {
  port?: number;
  startUrl?: string;
  folderPath?: string;
}): Promise<{ ok: boolean; executable?: string; error?: string }> {
  const port = opts.port ?? 9223;
  const exe = await findBrowserExecutable();
  if (!exe) {
    return {
      ok: false,
      error:
        'Could not locate Chrome or Edge executable. Launch your browser manually with --remote-debugging-port=' +
        port,
    };
  }

  const profileDir = path.join(os.tmpdir(), `DevForgeWorkbench-cdp-profile-${port}`);
  await fs.mkdir(profileDir, { recursive: true });

  const args = [
    `--remote-debugging-port=${port}`,
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
  ];
  if (opts.startUrl?.trim()) {
    args.push(opts.startUrl.trim());
  }

  const child = spawn(exe, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();

  // Wait briefly for CDP endpoint to come up
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 350));
    const check = await listBrowserTabs(port);
    if (check.available) {
      return { ok: true, executable: exe };
    }
  }

  return { ok: true, executable: exe };
}

export function stopTabRecording(): { ok: boolean } {
  if (activeWs) {
    try {
      activeWs.close();
    } catch {
      // ignore
    }
    activeWs = null;
  }
  recordingState.recording = false;
  pendingMap.clear();
  bodyWaiters.clear();
  return { ok: true };
}

export async function startTabRecording(opts: {
  port?: number;
  tabId: string;
  includeAllTypes?: boolean;
}): Promise<{ ok: boolean; targetTitle: string; targetUrl: string }> {
  stopTabRecording();

  const { available, tabs, error } = await listBrowserTabs(opts.port ?? 9223);
  if (!available) {
    throw new Error(error || 'Browser remote debugging is not available');
  }
  const target = tabs.find((t) => t.id === opts.tabId);
  if (!target || !target.webSocketDebuggerUrl) {
    throw new Error('Selected tab not found or has no debugger WebSocket URL');
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', (err) => reject(err));
  });

  activeWs = ws;
  recordingState = {
    recording: true,
    targetId: target.id,
    targetTitle: target.title,
    targetUrl: target.url,
    startedAt: new Date().toISOString(),
    includeAllTypes: Boolean(opts.includeAllTypes),
  };

  const sendCdp = (method: string, params: Record<string, unknown> = {}) => {
    const id = cdpMsgId++;
    ws.send(JSON.stringify({ id, method, params }));
    return id;
  };

  const fetchBody = (requestId: string): Promise<string> =>
    new Promise((resolve) => {
      if (!activeWs || activeWs.readyState !== WebSocket.OPEN) {
        resolve('');
        return;
      }
      const id = sendCdp('Network.getResponseBody', { requestId });
      const timer = setTimeout(() => {
        bodyWaiters.delete(id);
        resolve('');
      }, 1500);
      bodyWaiters.set(id, (body) => {
        clearTimeout(timer);
        resolve(body);
      });
    });

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        id?: number;
        method?: string;
        params?: Record<string, unknown>;
        result?: { body?: string; base64Encoded?: boolean };
      };

      if (msg.id && bodyWaiters.has(msg.id)) {
        const cb = bodyWaiters.get(msg.id)!;
        bodyWaiters.delete(msg.id);
        const body = msg.result?.body ?? '';
        cb(msg.result?.base64Encoded ? `[base64 ${body.length} chars]` : body);
        return;
      }

      if (!msg.method || !msg.params) return;

      if (msg.method === 'Network.requestWillBeSent') {
        const p = msg.params as {
          requestId: string;
          type?: string;
          timestamp?: number;
          request: {
            method: string;
            url: string;
            headers?: Record<string, string>;
            postData?: string;
          };
        };
        const rType = p.type ?? 'Other';
        if (
          !recordingState.includeAllTypes &&
          rType !== 'XHR' &&
          rType !== 'Fetch'
        ) {
          return;
        }
        if (!p.request.url.startsWith('http')) return;
        pendingMap.set(p.requestId, {
          id: randomUUID(),
          requestId: p.requestId,
          startTimeMs: (p.timestamp ?? Date.now() / 1000) * 1000,
          wallTimeIso: new Date().toISOString(),
          method: normalizeMethod(p.request.method),
          url: p.request.url,
          resourceType: rType,
          requestHeaders: p.request.headers ?? {},
          requestBody: p.request.postData ?? '',
          status: 0,
          statusText: '',
          ttfbMs: 0,
          responseHeaders: {},
        });
      } else if (msg.method === 'Network.responseReceived') {
        const p = msg.params as {
          requestId: string;
          response: {
            status: number;
            statusText?: string;
            headers?: Record<string, string>;
            timing?: { sendEnd?: number; receiveHeadersEnd?: number };
          };
        };
        const pending = pendingMap.get(p.requestId);
        if (!pending) return;
        pending.status = p.response.status;
        pending.statusText = p.response.statusText ?? '';
        pending.responseHeaders = p.response.headers ?? {};
        const timing = p.response.timing;
        if (
          timing &&
          typeof timing.receiveHeadersEnd === 'number' &&
          typeof timing.sendEnd === 'number' &&
          timing.receiveHeadersEnd >= timing.sendEnd
        ) {
          pending.ttfbMs = Math.round(timing.receiveHeadersEnd - timing.sendEnd);
        }
      } else if (msg.method === 'Network.loadingFinished') {
        const p = msg.params as {
          requestId: string;
          timestamp?: number;
          encodedDataLength?: number;
        };
        const pending = pendingMap.get(p.requestId);
        if (!pending) return;
        pendingMap.delete(p.requestId);
        const endMs = (p.timestamp ?? Date.now() / 1000) * 1000;
        const durationMs = Math.max(0, Math.round(endMs - pending.startTimeMs));
        const responseBody = await fetchBody(p.requestId);
        const call: RecordedTabCall = {
          id: pending.id,
          requestId: pending.requestId,
          timestamp: pending.wallTimeIso,
          method: pending.method,
          url: pending.url,
          resourceType: pending.resourceType,
          status: pending.status,
          statusText: pending.statusText,
          durationMs,
          ttfbMs: pending.ttfbMs,
          sizeBytes: p.encodedDataLength ?? responseBody.length,
          requestHeaders: pending.requestHeaders,
          requestBody: pending.requestBody,
          responseHeaders: pending.responseHeaders,
          responseBody,
        };
        recordedCalls = [call, ...recordedCalls].slice(0, 500);
        persistRecordedCall(call);
      } else if (msg.method === 'Network.loadingFailed') {
        const p = msg.params as {
          requestId: string;
          timestamp?: number;
          errorText?: string;
        };
        const pending = pendingMap.get(p.requestId);
        if (!pending) return;
        pendingMap.delete(p.requestId);
        const endMs = (p.timestamp ?? Date.now() / 1000) * 1000;
        const call: RecordedTabCall = {
          id: pending.id,
          requestId: pending.requestId,
          timestamp: pending.wallTimeIso,
          method: pending.method,
          url: pending.url,
          resourceType: pending.resourceType,
          status: 0,
          statusText: 'FAILED',
          durationMs: Math.max(0, Math.round(endMs - pending.startTimeMs)),
          ttfbMs: 0,
          sizeBytes: 0,
          requestHeaders: pending.requestHeaders,
          requestBody: pending.requestBody,
          responseHeaders: {},
          responseBody: '',
          error: p.errorText || 'Network request failed',
        };
        recordedCalls = [call, ...recordedCalls].slice(0, 500);
        persistRecordedCall(call);
      } else if (msg.method === 'Network.webSocketCreated') {
        const p = msg.params as { requestId: string; url: string };
        wsUrlMap.set(p.requestId, p.url);
      } else if (
        msg.method === 'Network.webSocketFrameSent' ||
        msg.method === 'Network.webSocketFrameReceived'
      ) {
        const p = msg.params as {
          requestId: string;
          response?: { payloadData?: string };
        };
        recordedWsFrames = [
          {
            id: randomUUID(),
            requestId: p.requestId,
            url: wsUrlMap.get(p.requestId) ?? '',
            direction: (msg.method === 'Network.webSocketFrameSent' ? 'sent' : 'received') as
              | 'sent'
              | 'received',
            timestamp: new Date().toISOString(),
            payload: p.response?.payloadData ?? '',
          },
          ...recordedWsFrames,
        ].slice(0, 300);
      }
    } catch {
      // ignore malformed CDP message
    }
  });

  ws.on('close', () => {
    if (activeWs === ws) {
      activeWs = null;
      recordingState.recording = false;
    }
  });

  sendCdp('Network.enable', {});
  return {
    ok: true,
    targetTitle: target.title,
    targetUrl: target.url,
  };
}

export function clearRecordedCalls(): { ok: boolean } {
  recordedCalls = [];
  recordedWsFrames = [];
  void toolHistoryRepository.clearByTool('browser-recorder');
  return { ok: true };
}

export function getRecorderStatus() {
  ensureRecorderHydrated();
  const durations = recordedCalls.map((c) => c.durationMs).sort((a, b) => a - b);
  const avgMs =
    durations.length > 0
      ? Math.round(durations.reduce((s, d) => s + d, 0) / durations.length)
      : 0;
  const p95Ms =
    durations.length > 0
      ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))]
      : 0;
  const errors = recordedCalls.filter((c) => c.status === 0 || c.status >= 400).length;
  const slowCount = recordedCalls.filter((c) => c.durationMs >= 500).length;
  const seenKeys = new Set<string>();
  let duplicateCount = 0;
  for (const c of recordedCalls) {
    const k = `${c.method} ${c.url}`;
    if (seenKeys.has(k)) duplicateCount++;
    else seenKeys.add(k);
  }
  const totalBytes = recordedCalls.reduce((s, c) => s + c.sizeBytes, 0);

  return {
    ...recordingState,
    calls: recordedCalls,
    wsFrames: recordedWsFrames,
    stats: {
      total: recordedCalls.length,
      errors,
      slowCount,
      duplicateCount,
      avgMs,
      p95Ms,
      totalBytes,
    },
  };
}

export async function saveRecordedAsCollection(opts: {
  folderPath: string;
  collectionName: string;
  callIds?: string[];
}): Promise<{ collection: Collection }> {
  const selected = opts.callIds?.length
    ? recordedCalls.filter((c) => opts.callIds!.includes(c.id))
    : recordedCalls;

  if (selected.length === 0) {
    throw new Error('No recorded calls to save');
  }

  // Deduplicate by method + URL while preserving chronological order and collecting examples
  const uniqueMap = new Map<string, HttpRequestItem>();
  for (const c of [...selected].reverse()) {
    const dedupeKey = `${c.method} ${c.url}`;
    const example = {
      id: randomUUID(),
      name: `Recorded (${c.status || 'ERR'} • ${c.durationMs}ms)`,
      status: c.status,
      statusText: c.statusText,
      headers: c.responseHeaders,
      body: c.responseBody,
      createdAt: c.timestamp,
    };

    const existing = uniqueMap.get(dedupeKey);
    if (existing) {
      const prevExamples = existing.examples ?? [];
      if (prevExamples.length < 5) {
        existing.examples = [...prevExamples, example];
      }
      continue;
    }

    let pathname = c.url;
    try {
      const u = new URL(c.url);
      pathname = u.pathname + u.search;
    } catch {
      // keep raw
    }

    const headers = Object.entries(c.requestHeaders)
      .filter(([k]) => !k.startsWith(':') && k.toLowerCase() !== 'cookie')
      .map(([key, value]) => ({
        id: randomUUID(),
        key,
        value,
        enabled: true,
      }));

    const isJson =
      c.requestBody.trim().startsWith('{') || c.requestBody.trim().startsWith('[');

    uniqueMap.set(dedupeKey, {
      id: randomUUID(),
      kind: 'http',
      name: `${c.method} ${pathname}`.slice(0, 80),
      method: c.method,
      url: c.url,
      params: [],
      pathParams: [],
      headers,
      auth: { type: 'inherit' },
      body: c.requestBody
        ? { mode: isJson ? 'json' : 'raw', raw: c.requestBody }
        : { mode: 'none' },
      examples: [example],
    });
  }
  const requests: HttpRequestItem[] = Array.from(uniqueMap.values());

  const defaultName = `${(recordingState.targetTitle || 'Recorded Tab').trim()} Collection`;
  const collection: Collection = {
    id: randomUUID(),
    name: opts.collectionName.trim() || defaultName,
    description: `Recorded from browser tab: ${recordingState.targetTitle || recordingState.targetUrl}`,
    variables: [],
    folders: [],
    requests,
  };

  await saveCollection(opts.folderPath, collection);
  return { collection };
}

export async function saveRecordedAsFlow(opts: {
  folderPath: string;
  flowName?: string;
}): Promise<{ flow: ApiFlow }> {
  if (recordedCalls.length === 0) {
    throw new Error('No recorded calls to save as Flow');
  }
  const traffic = [...recordedCalls].reverse().map((c) => ({
    id: c.id,
    timestamp: c.timestamp,
    method: c.method,
    url: c.url,
    status: c.status,
    durationMs: c.durationMs,
    requestHeaders: c.requestHeaders,
    requestBody: c.requestBody,
    responseBody: c.responseBody,
  }));
  const name =
    opts.flowName?.trim() ||
    `${(recordingState.targetTitle || 'Recorded Tab').trim()} Flow`;
  const flow = buildAutoWiredFlowFromTraffic(traffic, name);
  const existing = await getFlows(opts.folderPath);
  await saveFlows(opts.folderPath, [...existing, flow]);
  return { flow };
}

export async function syncAuthFromRecorded(opts: {
  folderPath: string;
}): Promise<{ syncedHeaders: string[] }> {
  const authHeaderNames = new Set([
    'authorization',
    'x-api-key',
    'x-csrf-token',
    'x-xsrf-token',
    'cookie',
  ]);
  const extracted = new Map<string, string>();
  for (const c of recordedCalls) {
    for (const [k, v] of Object.entries(c.requestHeaders)) {
      if (authHeaderNames.has(k.toLowerCase()) && v.trim()) {
        if (!extracted.has(k.toLowerCase())) {
          extracted.set(k.toLowerCase(), v);
        }
      }
    }
  }
  if (extracted.size === 0) {
    return { syncedHeaders: [] };
  }
  const proj = await ensureProjectFolder(opts.folderPath);
  const existingHeaders = proj.headers ?? [];
  const nextHeaders = [...existingHeaders];
  const syncedHeaders: string[] = [];

  for (const [kLower, val] of extracted.entries()) {
    const prettyKey =
      kLower === 'authorization'
        ? 'Authorization'
        : kLower === 'cookie'
          ? 'Cookie'
          : kLower;
    const idx = nextHeaders.findIndex((h) => h.key.toLowerCase() === kLower);
    if (idx >= 0) {
      nextHeaders[idx] = { ...nextHeaders[idx], value: val, enabled: true };
    } else {
      nextHeaders.push({
        id: randomUUID(),
        key: prettyKey,
        value: val,
        enabled: true,
        description: 'Synced from Browser Tab Recorder',
      });
    }
    syncedHeaders.push(prettyKey);
  }

  await saveProjectMeta(opts.folderPath, {
    id: proj.id,
    name: proj.name,
    settings: proj.settings,
    variables: proj.variables,
    activeEnvironmentId: proj.activeEnvironmentId,
    headers: nextHeaders,
    auth: proj.auth,
    preRequestScript: proj.preRequestScript,
    postResponseScript: proj.postResponseScript,
  });

  return { syncedHeaders };
}

export function exportRecordedAsHar() {
  const entries = [...recordedCalls].reverse().map((c) => ({
    startedDateTime: c.timestamp,
    time: c.durationMs,
    request: {
      method: c.method,
      url: c.url,
      httpVersion: 'HTTP/1.1',
      headers: Object.entries(c.requestHeaders).map(([name, value]) => ({ name, value })),
      queryString: [],
      cookies: [],
      headersSize: -1,
      bodySize: c.requestBody ? Buffer.byteLength(c.requestBody, 'utf8') : 0,
      ...(c.requestBody
        ? {
          postData: {
            mimeType: 'application/json',
            text: c.requestBody,
          },
        }
        : {}),
    },
    response: {
      status: c.status,
      statusText: c.statusText,
      httpVersion: 'HTTP/1.1',
      headers: Object.entries(c.responseHeaders).map(([name, value]) => ({ name, value })),
      cookies: [],
      content: {
        size: c.sizeBytes,
        mimeType: c.responseHeaders['content-type'] ?? 'application/json',
        text: c.responseBody,
      },
      redirectURL: '',
      headersSize: -1,
      bodySize: c.sizeBytes,
    },
    cache: {},
    timings: {
      send: 0,
      wait: c.ttfbMs,
      receive: Math.max(0, c.durationMs - c.ttfbMs),
    },
  }));

  return {
    log: {
      version: '1.2',
      creator: { name: 'DevForge Workbench', version: '1.0.1' },
      pages: [],
      entries,
    },
  };
}
