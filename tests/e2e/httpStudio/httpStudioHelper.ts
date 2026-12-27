import assert from 'node:assert/strict';
import http from 'node:http';
import type {
  Collection,
  ExecuteResponsePayload,
  HttpRequestItem,
} from '../../../src/shared/types.js';
import { createTestHarness, flushPromises, setupDomEnvironment } from '../../ui/uiTestHelper.js';
import {
  apiJson,
  getFreePort,
  startTempE2eServer,
  type TempE2eServer,
} from '../e2eServerHelper.js';

const realFetch = globalThis.fetch.bind(globalThis);
export const env = setupDomEnvironment();
(globalThis as unknown as { Window: unknown }).Window = (
  env.win as unknown as { Window: unknown }
).Window;
if (env.win.Range && !env.win.Range.prototype.getClientRects) {
  env.win.Range.prototype.getClientRects = (() => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  })) as unknown as typeof env.win.Range.prototype.getClientRects;
  env.win.Range.prototype.getBoundingClientRect = (() =>
    new env.win.DOMRect(0, 0, 0, 0)) as unknown as typeof env.win.Range.prototype.getBoundingClientRect;
}

export const h = createTestHarness(env);

const { ToastProvider } = await import('../../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import(
  '../../../src/client/components/ContextMenuProvider.js'
);
export const { RequestEditor } = await import('../../../src/client/components/RequestEditor.js');
export const { ResponseViewer } = await import('../../../src/client/components/ResponseViewer.js');
export const { CollectionEditor } = await import(
  '../../../src/client/components/CollectionEditor.js'
);
export const { FolderEditor } = await import('../../../src/client/components/FolderEditor.js');
export const { api } = await import('../../../src/client/api.js');
export const { realtimeClient } = await import('../../../src/client/realtime.js');

export const mount = h.createMount(ToastProvider, ContextMenuProvider);
export { apiJson, flushPromises, getFreePort };

export async function apiDelete<T = unknown>(url: string): Promise<{ status: number; data: T }> {
  const res = await realFetch(url, { method: 'DELETE' });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as T;
  return { status: res.status, data };
}

export interface HttpStudioE2eContext {
  srv: TempE2eServer;
  targetServer: http.Server;
  targetBaseUrl: string;
}

export async function startHttpStudioE2e(
  prefix = 'devforge-e2e-http-'
): Promise<HttpStudioE2eContext> {
  const srv = await startTempE2eServer(prefix);

  const targetServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (reqUrl.pathname === '/set-cookie') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': 'sid=e2e-cookie-123; Path=/',
      });
      res.end(JSON.stringify({ cookieSet: true }));
      return;
    }

    if (reqUrl.pathname === '/status/404') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not Found', path: reqUrl.pathname }));
      return;
    }

    if (reqUrl.pathname === '/status/500') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal Server Error' }));
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        Allow: 'GET, POST, OPTIONS',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      });
      res.end();
      return;
    }

    if (req.method === 'HEAD') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'X-Head-Check': 'ok',
      });
      res.end();
      return;
    }

    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let parsedBody: unknown = null;
      const ct = String(req.headers['content-type'] ?? '');
      if (rawBody) {
        if (ct.includes('application/json')) {
          try {
            parsedBody = JSON.parse(rawBody);
          } catch {
            parsedBody = rawBody;
          }
        } else if (ct.includes('application/x-www-form-urlencoded')) {
          parsedBody = Object.fromEntries(new URLSearchParams(rawBody).entries());
        } else {
          parsedBody = rawBody;
        }
      }

      const query = Object.fromEntries(reqUrl.searchParams.entries());
      const cookieHeader = String(req.headers.cookie ?? '');
      const cookies: Record<string, string> = {};
      if (cookieHeader) {
        for (const pair of cookieHeader.split(';')) {
          const idx = pair.indexOf('=');
          if (idx > 0) {
            cookies[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
          }
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          method: req.method,
          url: req.url,
          pathname: reqUrl.pathname,
          query,
          headers: req.headers,
          rawBody,
          parsedBody,
          cookies,
        })
      );
    });
  });

  const targetPort = await getFreePort();
  await new Promise<void>((resolve) => targetServer.listen(targetPort, '127.0.0.1', resolve));
  const targetBaseUrl = `http://127.0.0.1:${targetPort}`;

  return { srv, targetServer, targetBaseUrl };
}

export async function stopHttpStudioE2e(ctx: HttpStudioE2eContext): Promise<void> {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
  ctx.targetServer.closeAllConnections?.();
  await new Promise<void>((resolve) => ctx.targetServer.close(() => resolve()));
  await ctx.srv.stop();
}

export function installLiveFetch(baseUrl: string) {
  const forwardingFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.startsWith('/api/')) {
      return realFetch(`${baseUrl}${url}`, init);
    }
    return realFetch(input, init);
  }) as typeof fetch;
  globalThis.fetch = forwardingFetch;
  env.win.fetch = forwardingFetch;
}

export function makeRequest(
  targetBaseUrl: string,
  overrides: Partial<HttpRequestItem> = {}
): HttpRequestItem {
  return {
    id: crypto.randomUUID(),
    name: 'E2E Request',
    method: 'GET',
    url: `${targetBaseUrl}/echo`,
    headers: [],
    params: [],
    pathParams: [],
    auth: { type: 'none' },
    body: { mode: 'none' },
    ...overrides,
  };
}

export function makeCollection(overrides: Partial<Collection> = {}): Collection {
  return {
    id: crypto.randomUUID(),
    name: 'E2E Collection',
    description: 'HTTP Studio E2E Collection',
    variables: [],
    environments: [],
    activeEnvironmentId: null,
    headers: [],
    auth: { type: 'none' },
    folders: [],
    requests: [],
    ...overrides,
  };
}

export async function execLive(
  ctx: HttpStudioE2eContext,
  request: HttpRequestItem,
  collectionId?: string
): Promise<ExecuteResponsePayload> {
  const res = await apiJson<{ response: ExecuteResponsePayload }>(`${ctx.srv.baseUrl}/api/execute`, {
    method: 'POST',
    body: JSON.stringify({
      projectFolderPath: ctx.srv.workspaceDir,
      collectionId,
      request,
    }),
  });
  assert.equal(res.status, 200);
  return res.data.response;
}

export async function selectAppOption(ariaLabel: string, optionLabel: string) {
  const trigger = env.win.document.body.querySelector(
    `button[aria-label="${ariaLabel}"]`
  ) as HTMLButtonElement | null;
  assert.ok(trigger, `Expected AppSelect trigger with aria-label="${ariaLabel}"`);
  await (await import('react')).act(async () => {
    trigger.dispatchEvent(new env.win.PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    trigger.click();
    await flushPromises(4);
  });
  const options = Array.from(env.win.document.body.querySelectorAll('[role="option"]'));
  const target = options.find((el) => el.textContent?.trim() === optionLabel);
  assert.ok(target, `Expected option "${optionLabel}" in AppSelect "${ariaLabel}"`);
  await (await import('react')).act(async () => {
    (target as HTMLElement).click();
    await flushPromises(4);
  });
}

export async function addDraftRow() {
  const addBtn = h
    .getContainer()
    .querySelector('button[title="Add / Save row"]') as HTMLButtonElement | null;
  assert.ok(addBtn, 'Expected EditableTable "Add / Save row" button');
  await (await import('react')).act(async () => {
    addBtn.click();
    await flushPromises(3);
  });
}
