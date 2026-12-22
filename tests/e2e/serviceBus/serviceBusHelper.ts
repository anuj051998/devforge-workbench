import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:net';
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
export const { ServiceBusEmulator } = await import(
  '../../../src/client/tools/service-bus-emulator/ServiceBusEmulator.js'
);

export const mount = h.createMount(ToastProvider, ContextMenuProvider);
export { apiJson, flushPromises, getFreePort };

export async function apiDelete<T>(url: string): Promise<{ status: number; data: T }> {
  const res = await realFetch(url, { method: 'DELETE' });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as T;
  return { status: res.status, data };
}

export interface ServiceBusStatus {
  running: boolean;
  port: number;
  connectionString: string;
  entities: Array<{
    name: string;
    kind: 'queue' | 'topic';
    createdAt: string;
    activeCount: number;
    deadLetterCount: number;
  }>;
  totalReceived: number;
  startedAt: string | null;
}

export interface ServiceBusMessageRecord {
  id: string;
  entity: string;
  body: string;
  contentType: string;
  messageId: string;
  correlationId?: string;
  sessionId?: string;
  subject?: string;
  applicationProperties: Record<string, unknown>;
  state: 'active' | 'deadletter';
  deadLetterReason?: string;
  enqueuedAt: string;
  deliveryCount: number;
  source: 'amqp' | 'http' | 'ui';
}

export interface ServiceBusE2eContext {
  srv: TempE2eServer;
}

export async function startServiceBusE2e(
  prefix = 'devforge-e2e-sb-'
): Promise<ServiceBusE2eContext> {
  const srv = await startTempE2eServer(prefix);
  return { srv };
}

export async function stopServiceBusE2e(ctx: ServiceBusE2eContext): Promise<void> {
  try {
    await apiJson(`${ctx.srv.baseUrl}/api/service-bus/stop`, {
      method: 'POST',
      body: '{}',
    });
  } catch {
    // ignore if already stopped
  }
  env.clearAllTestIntervals();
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

export async function mountServiceBus() {
  const React = await import('react');
  await mount(React.createElement(ServiceBusEmulator));
  await flushPromises(8);
}

export async function waitForText(needle: string, timeoutMs = 5000): Promise<string> {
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

export async function selectAppSelectOption(ariaLabel: string, optionLabel: string) {
  const { act } = await import('react');
  const trigger = h
    .getContainer()
    .querySelector(`button[role="combobox"][aria-label="${ariaLabel}"]`) as HTMLButtonElement | null;
  assert.ok(trigger, `Expected AppSelect trigger with aria-label="${ariaLabel}"`);

  await act(async () => {
    trigger.dispatchEvent(
      new env.win.PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        button: 0,
        ctrlKey: false,
      })
    );
    trigger.click();
    await flushPromises(4);
  });

  const options = Array.from(env.win.document.body.querySelectorAll('[role="option"]'));
  const target = options.find((o) => o.textContent?.trim() === optionLabel) as HTMLElement | undefined;
  assert.ok(
    target,
    `Expected option "${optionLabel}" in AppSelect "${ariaLabel}", found: ${options.map((o) => o.textContent?.trim()).join(', ')}`
  );

  await act(async () => {
    target.dispatchEvent(
      new env.win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
    );
    target.click();
    await flushPromises(4);
  });
}

export async function occupyPort(port: number): Promise<Server> {
  const srv = createServer();
  await new Promise<void>((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, '127.0.0.1', () => resolve());
  });
  return srv;
}
