import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { McpServerProfile } from '../../../src/shared/types.js';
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
    [Symbol.iterator]: function* () { },
  })) as unknown as typeof env.win.Range.prototype.getClientRects;
  env.win.Range.prototype.getBoundingClientRect = (() =>
    new env.win.DOMRect(0, 0, 0, 0)) as unknown as typeof env.win.Range.prototype.getBoundingClientRect;
}

export const h = createTestHarness(env);

const { ToastProvider } = await import('../../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import(
  '../../../src/client/components/ContextMenuProvider.js'
);
export const { McpPage } = await import('../../../src/client/tools/mcp/McpPage.js');
export const { api } = await import('../../../src/client/api.js');
export const { realtimeClient } = await import('../../../src/client/realtime.js');

export const mount = h.createMount(ToastProvider, ContextMenuProvider);
export { apiJson, flushPromises, getFreePort };

export interface McpE2eContext {
  srv: TempE2eServer;
}

export async function startMcpE2e(prefix = 'devforge-e2e-mcp-'): Promise<McpE2eContext> {
  const srv = await startTempE2eServer(prefix);
  return { srv };
}

export async function stopMcpE2e(ctx: McpE2eContext): Promise<void> {
  try {
    await apiJson(`${ctx.srv.baseUrl}/api/mcp/dummy/stop`, {
      method: 'POST',
      body: '{}',
    });
  } catch {
    // ignore if already stopped
  }
  realtimeClient.destroy();
  env.clearAllTestIntervals();
  await ctx.srv.stop();
}

export async function waitForText(
  needle: string,
  timeoutMs = 5000
): Promise<string> {
  const { act } = await import('react');
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const text = h.getContainer().textContent ?? '';
    if (text.includes(needle)) return text;
    await act(async () => {
      await flushPromises(2);
    });
  }
  return h.getContainer().textContent ?? '';
}

export async function waitForSelector(
  selector: string,
  timeoutMs = 5000
): Promise<Element | null> {
  const { act } = await import('react');
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = h.getContainer().querySelector(selector);
    if (el) return el;
    await act(async () => {
      await flushPromises(2);
    });
  }
  return h.getContainer().querySelector(selector);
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

export async function mountMcpPage(folderPath: string) {
  const React = await import('react');
  await mount(React.createElement(McpPage, { folderPath }));
  await flushPromises(8);
}

export async function startDummyOnFreePort(baseUrl: string): Promise<{
  running: boolean;
  port: number;
  url: string;
}> {
  const port = await getFreePort();
  const res = await apiJson<{ running: boolean; port: number; url: string }>(
    `${baseUrl}/api/mcp/dummy/start`,
    {
      method: 'POST',
      body: JSON.stringify({ port }),
    }
  );
  assert.equal(res.status, 200);
  assert.equal(res.data.running, true);
  return res.data;
}

export async function startAndConnectDemo(
  srv: TempE2eServer,
  port?: number
): Promise<{ port: number; url: string }> {
  const targetPort = port ?? (await getFreePort());
  const dummyRes = await apiJson<{ running: boolean; port: number; url: string }>(
    `${srv.baseUrl}/api/mcp/dummy/start`,
    {
      method: 'POST',
      body: JSON.stringify({ port: targetPort }),
    }
  );
  assert.equal(dummyRes.status, 200);

  const profile: McpServerProfile = {
    id: crypto.randomUUID(),
    name: 'DevForgeWorkbench Dummy MCP',
    transport: 'http',
    url: dummyRes.data.url,
    headers: [],
  };
  await apiJson(`${srv.baseUrl}/api/mcp/profiles`, {
    method: 'PUT',
    body: JSON.stringify({ folderPath: srv.workspaceDir, profiles: [profile] }),
  });

  await mountMcpPage(srv.workspaceDir);
  await h.clickButton('Connect');
  await flushPromises(12);
  assert.ok(
    h.getContainer().textContent?.includes('Connected: DevForgeWorkbench Dummy MCP'),
    'Expected Dummy MCP to connect'
  );
  return { port: dummyRes.data.port, url: dummyRes.data.url };
}

export async function setSelectValue(select: HTMLSelectElement, value: string) {
  const { act } = await import('react');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      env.win.HTMLSelectElement.prototype,
      'value'
    )?.set;
    setter?.call(select, value);
    select.dispatchEvent(new env.win.Event('change', { bubbles: true }));
    await flushPromises(4);
  });
}

export async function createUnreachablePort(): Promise<number> {
  const srv = createServer();
  const port = await new Promise<number>((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      resolve((srv.address() as { port: number }).port);
    });
  });
  await new Promise<void>((resolve) => srv.close(() => resolve()));
  return port;
}
