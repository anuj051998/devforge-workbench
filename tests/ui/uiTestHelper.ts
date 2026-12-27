import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import type React from 'react';
import type { Root } from 'react-dom/client';

const _require = createRequire(import.meta.url);

export interface MockFetchCall {
  url: string;
  method: string;
  body?: unknown;
}

export function setupDomEnvironment() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://127.0.0.1:4399/',
    pretendToBeVisual: true,
  });

  const win = dom.window as unknown as Window & typeof globalThis;

  Object.defineProperty(globalThis, 'window', { configurable: true, value: win });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: win.document });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: win.navigator });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: win.location });
  (globalThis as unknown as { HTMLElement: unknown }).HTMLElement = win.HTMLElement;
  (globalThis as unknown as { HTMLInputElement: unknown }).HTMLInputElement = win.HTMLInputElement;
  (globalThis as unknown as { HTMLTextAreaElement: unknown }).HTMLTextAreaElement = win.HTMLTextAreaElement;
  (globalThis as unknown as { HTMLSelectElement: unknown }).HTMLSelectElement = win.HTMLSelectElement;
  (globalThis as unknown as { HTMLFormElement: unknown }).HTMLFormElement = win.HTMLFormElement;
  (globalThis as unknown as { HTMLButtonElement: unknown }).HTMLButtonElement = win.HTMLButtonElement;
  (globalThis as unknown as { HTMLDivElement: unknown }).HTMLDivElement = win.HTMLDivElement;
  (globalThis as unknown as { HTMLSpanElement: unknown }).HTMLSpanElement = win.HTMLSpanElement;
  (globalThis as unknown as { SVGElement: unknown }).SVGElement = win.SVGElement;
  (globalThis as unknown as { DocumentFragment: unknown }).DocumentFragment = win.DocumentFragment;
  if (!win.DOMRect) {
    (win as unknown as { DOMRect: unknown }).DOMRect = class DOMRect {
      constructor(public x = 0, public y = 0, public width = 0, public height = 0) { }
      get top() { return this.y; }
      get left() { return this.x; }
      get right() { return this.x + this.width; }
      get bottom() { return this.y + this.height; }
    };
  }
  (globalThis as unknown as { DOMRect: unknown }).DOMRect = (win as unknown as { DOMRect: unknown }).DOMRect;
  (globalThis as unknown as { getComputedStyle: unknown }).getComputedStyle = win.getComputedStyle.bind(win);
  (globalThis as unknown as { Element: unknown }).Element = win.Element;
  (globalThis as unknown as { EventTarget: unknown }).EventTarget = (win as unknown as { EventTarget: unknown }).EventTarget;
  (globalThis as unknown as { Node: unknown }).Node = win.Node;
  (globalThis as unknown as { NodeFilter: unknown }).NodeFilter = win.NodeFilter;
  (globalThis as unknown as { Event: unknown }).Event = win.Event;
  (globalThis as unknown as { CustomEvent: unknown }).CustomEvent = win.CustomEvent;
  (globalThis as unknown as { KeyboardEvent: unknown }).KeyboardEvent = win.KeyboardEvent;
  (globalThis as unknown as { MouseEvent: unknown }).MouseEvent = win.MouseEvent;
  if (!win.PointerEvent) {
    (win as unknown as { PointerEvent: unknown }).PointerEvent = win.MouseEvent;
  }
  (globalThis as unknown as { PointerEvent: unknown }).PointerEvent =
    (win as unknown as { PointerEvent: unknown }).PointerEvent ?? win.MouseEvent;
  if (!win.HTMLElement.prototype.hasPointerCapture) {
    win.HTMLElement.prototype.hasPointerCapture = () => false;
    win.HTMLElement.prototype.setPointerCapture = () => { };
    win.HTMLElement.prototype.releasePointerCapture = () => { };
  }
  if (!win.HTMLElement.prototype.scrollIntoView) {
    win.HTMLElement.prototype.scrollIntoView = () => { };
  }
  (globalThis as unknown as { localStorage: unknown }).localStorage = win.localStorage;
  (globalThis as unknown as { sessionStorage: unknown }).sessionStorage = win.sessionStorage;
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

  win.HTMLCanvasElement.prototype.getContext = function () {
    return {
      canvas: this,
      fillRect() { },
      clearRect() { },
      getImageData: () => ({ data: [] }),
      putImageData() { },
      createImageData: () => [],
      setTransform() { },
      resetTransform() { },
      fillText() { },
      strokeText() { },
      quadraticCurveTo() { },
      bezierCurveTo() { },
      setLineDash() { },
      getLineDash: () => [],
      drawImage() { },
      save() { },
      restore() { },
      beginPath() { },
      moveTo() { },
      lineTo() { },
      closePath() { },
      stroke() { },
      translate() { },
      scale() { },
      rotate() { },
      arc() { },
      fill() { },
      measureText: () => ({ width: 0 }),
      transform() { },
      rect() { },
      clip() { },
      createLinearGradient: () => ({ addColorStop() { } }),
    };
  } as unknown as typeof win.HTMLCanvasElement.prototype.getContext;

  if (!win.matchMedia) {
    win.matchMedia = (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => { },
      removeListener: () => { },
      addEventListener: () => { },
      removeEventListener: () => { },
      dispatchEvent: () => false,
    })) as unknown as typeof win.matchMedia;
  }

  class NoopObserver {
    observe() { }
    unobserve() { }
    disconnect() { }
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = NoopObserver;
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = NoopObserver;
  (globalThis as unknown as { MutationObserver: unknown }).MutationObserver = win.MutationObserver;
  win.ResizeObserver = NoopObserver as unknown as typeof win.ResizeObserver;

  const copiedTexts: string[] = [];
  Object.defineProperty(win.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copiedTexts.push(text);
      },
      readText: async () => copiedTexts[copiedTexts.length - 1] ?? '',
    },
  });

  class MockWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    readyState = MockWebSocket.OPEN;
    onopen: ((ev: unknown) => void) | null = null;
    onmessage: ((ev: unknown) => void) | null = null;
    onclose: ((ev: unknown) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;
    constructor(_url: string) {
      queueMicrotask(() => {
        this.onopen?.({});
      });
    }
    send() { }
    close() {
      this.readyState = MockWebSocket.CLOSED;
      this.onclose?.({});
    }
  }
  (globalThis as unknown as { WebSocket: unknown }).WebSocket = MockWebSocket;
  win.WebSocket = MockWebSocket as unknown as typeof win.WebSocket;

  if (!win.crypto?.randomUUID) {
    let counter = 1;
    Object.defineProperty(win, 'crypto', {
      configurable: true,
      value: {
        randomUUID: () => `00000000-0000-4000-8000-${String(counter++).padStart(12, '0')}`,
      },
    });
  }

  if (!win.requestAnimationFrame) {
    win.requestAnimationFrame = ((cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 0)) as unknown as typeof win.requestAnimationFrame;
    win.cancelAnimationFrame = ((id: number) =>
      clearTimeout(id)) as unknown as typeof win.cancelAnimationFrame;
  }
  (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame =
    win.requestAnimationFrame;
  (globalThis as unknown as { cancelAnimationFrame: unknown }).cancelAnimationFrame =
    win.cancelAnimationFrame;

  const activeIntervals = new Set<ReturnType<typeof setInterval>>();
  const activeTimeouts = new Set<ReturnType<typeof setTimeout>>();
  const origSetInterval = globalThis.setInterval;
  const origClearInterval = globalThis.clearInterval;
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;
  globalThis.setInterval = ((fn: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    const id = origSetInterval(fn, ms, ...args);
    activeIntervals.add(id);
    return id;
  }) as typeof setInterval;
  globalThis.clearInterval = ((id: ReturnType<typeof setInterval>) => {
    activeIntervals.delete(id);
    return origClearInterval(id);
  }) as typeof clearInterval;
  globalThis.setTimeout = ((fn: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    const id = origSetTimeout((...a: unknown[]) => {
      activeTimeouts.delete(id);
      fn(...a);
    }, ms, ...args);
    activeTimeouts.add(id);
    return id;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
    activeTimeouts.delete(id);
    return origClearTimeout(id);
  }) as typeof clearTimeout;
  win.setInterval = globalThis.setInterval as unknown as typeof win.setInterval;
  win.clearInterval = globalThis.clearInterval as unknown as typeof win.clearInterval;
  win.setTimeout = globalThis.setTimeout as unknown as typeof win.setTimeout;
  win.clearTimeout = globalThis.clearTimeout as unknown as typeof win.clearTimeout;

  const clearAllTestIntervals = () => {
    for (const id of activeIntervals) origClearInterval(id);
    activeIntervals.clear();
    for (const id of activeTimeouts) origClearTimeout(id);
    activeTimeouts.clear();
  };

  return { dom, win, copiedTexts, clearAllTestIntervals };
}

export async function flushPromises(ticks = 5) {
  const { act } = await import('react');
  await act(async () => {
    for (let i = 0; i < ticks; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
  });
}

export const sampleProject = {
  folderPath: 'C:/tmp/devforge-test',
  name: 'Test Workspace',
  variables: [{ id: 'v1', key: 'baseUrl', value: 'https://httpbin.org', enabled: true }],
  environments: [
    {
      id: 'env-1',
      name: 'Dev',
      variables: [{ id: 'ev1', key: 'token', value: 'abc', enabled: true }],
    },
  ],
  activeEnvironmentId: 'env-1',
  collections: [
    {
      id: 'col-1',
      name: 'Sample Collection',
      variables: [],
      folders: [],
      requests: [
        {
          id: 'req-1',
          name: 'Get Status',
          method: 'GET' as const,
          url: 'https://httpbin.org/get',
          headers: [],
          params: [],
          body: { mode: 'none' as const },
        },
      ],
    },
  ],
  settings: {
    timeoutMs: 15000,
    followRedirects: true,
    validateSsl: true,
    autoSave: true,
  },
};

export const sampleConfig = {
  recentFolders: [
    { path: sampleProject.folderPath, name: sampleProject.name, lastOpened: new Date().toISOString() },
  ],
  activeFolder: sampleProject.folderPath,
  globalVariables: [],
  settings: {
    theme: 'dark' as const,
    features: { mcp: true, flows: true, mock: true, monitors: true },
  },
};

export function createTestHarness(env: ReturnType<typeof setupDomEnvironment>) {
  const { act } = _require('react') as typeof import('react');
  const { createRoot } = _require('react-dom/client') as typeof import('react-dom/client');
  const React = _require('react') as typeof import('react');
  let container: HTMLElement;
  let root: Root;
  let fetchCalls: MockFetchCall[] = [];
  let builtinMcpRunning = false;
  let mockServerRunning = false;
  let realtimeLive = false;

  const installMockFetch = (
    customHandler?: (url: string, method: string, body: unknown) => Response | Promise<Response> | null
  ) => {
    fetchCalls = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      let body: unknown;
      if (typeof init?.body === 'string') {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = init.body;
        }
      }
      fetchCalls.push({ url, method, body });

      if (customHandler) {
        const customRes = await customHandler(url, method, body);
        if (customRes) return customRes;
      }

      const json = (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });

      if (url.startsWith('/api/bootstrap')) return json({ config: sampleConfig, project: sampleProject, history: [] });
      if (url.startsWith('/api/config')) return json(body ?? sampleConfig);
      if (url.startsWith('/api/projects/watch')) return json({ stamp: 0 });
      if (url.startsWith('/api/console')) return json({ logs: [] });
      if (url.startsWith('/api/realtime/poll')) return json({ seq: 0, events: [], liveActive: realtimeLive, clientCount: 0 });
      if (url.startsWith('/api/realtime/start')) { realtimeLive = true; return json({ liveActive: true, clientCount: 1, latestSeq: 0 }); }
      if (url.startsWith('/api/realtime/stop')) { realtimeLive = false; return json({ liveActive: false, clientCount: 0, latestSeq: 0 }); }
      if (url.startsWith('/api/mcp/builtin/status')) return json({ running: builtinMcpRunning, activeSessions: 0 });
      if (url.startsWith('/api/mcp/builtin/start')) { builtinMcpRunning = true; return json({ running: true, activeSessions: 0 }); }
      if (url.startsWith('/api/mcp/builtin/stop')) { builtinMcpRunning = false; return json({ running: false, activeSessions: 0 }); }
      if (url.startsWith('/api/mcp/dummy/status')) return json({ running: false, port: 4312, url: 'http://127.0.0.1:4312/mcp' });
      if (url.startsWith('/api/mcp/profiles')) return json({ profiles: [] });
      if (url.startsWith('/api/mcp/folder-envs')) return json({ folderEnvs: [] });
      if (url.startsWith('/api/mcp/connect')) {
        return json({
          session: {
            sessionId: 'mcp-sess-1',
            serverName: 'DevForgeWorkbench Built-in MCP',
            serverVersion: '1.0.0',
            tools: [{ name: 'echo', description: 'Echoes input', inputSchema: { type: 'object', properties: { message: { type: 'string' } } } }],
            resources: [],
            prompts: [],
          },
        });
      }
      if (url.startsWith('/api/mcp/call-tool')) return json({ durationMs: 12, result: { echoed: true } });
      if (url.startsWith('/api/mcp/logs')) return json({ logs: [] });
      if (url.startsWith('/api/mcp/disconnect')) return json({ ok: true });
      if (url.startsWith('/api/ws/connect')) return json({ sessionId: 'ws-1', status: 'open', messages: [] });
      if (url.startsWith('/api/ws/send')) return json({ messages: [{ id: 'm1', direction: 'out', data: 'hello', timestamp: new Date().toISOString() }] });
      if (url.startsWith('/api/ws/disconnect')) return json({ ok: true });
      if (url.startsWith('/api/ws/state')) return json({ status: 'open', messages: [] });
      if (url.startsWith('/api/sse/connect')) return json({ sessionId: 'sse-1', status: 'open', events: [] });
      if (url.startsWith('/api/sse/disconnect')) return json({ ok: true });
      if (url.startsWith('/api/sse/state')) return json({ status: 'open', events: [] });
      if (url.startsWith('/api/load-test')) {
        return json({
          result: {
            totalRequests: 10, succeeded: 10, failed: 0, durationMs: 120, rps: 83.3,
            minMs: 5, avgMs: 12, maxMs: 25, p50Ms: 11, p95Ms: 22, p99Ms: 25,
            statusCounts: { '200': 10 }, errors: [], calls: [{ index: 1, status: 200, durationMs: 12, ok: true }],
          },
        });
      }
      if (url.startsWith('/api/fuzz/race')) return json({ total: 5, durationMs: 30, statusCounts: { '200': 5 }, uniqueBodiesCount: 1, multipleSuccesses: true, results: [] });
      if (url.startsWith('/api/fuzz/security')) return json({ probes: [] });
      if (url.startsWith('/api/monitors/runs')) return json({ runs: [] });
      if (url.startsWith('/api/monitors/run')) return json({ record: { id: 'run-1', monitorId: 'mon-1', monitorName: 'Monitor 1', timestamp: new Date().toISOString(), passed: true, durationMs: 42 }, runs: [] });
      if (url.startsWith('/api/monitors')) return json({ monitors: [], runs: [] });
      if (url.startsWith('/api/flows')) return json({ flows: [] });
      if (url.startsWith('/api/mock/status')) return json({ running: mockServerRunning, port: 4311, url: 'http://127.0.0.1:4311', collectionName: 'Sample Collection', routeCount: 1 });
      if (url.startsWith('/api/mock/start')) { mockServerRunning = true; return json({ running: true, port: 4311, url: 'http://127.0.0.1:4311', collectionName: 'Sample Collection', routeCount: 1 }); }
      if (url.startsWith('/api/mock/stop')) { mockServerRunning = false; return json({ running: false, port: 4311, url: '', collectionName: '', routeCount: 0 }); }
      if (url.startsWith('/api/service-bus/status')) return json({ running: false, port: 5672, queues: [], topics: [], totalMessages: 0 });
      if (url.startsWith('/api/service-bus/messages')) return json({ messages: [] });
      if (url.startsWith('/api/workbench/diagrams')) return json({ diagrams: [] });
      if (url.startsWith('/api/workbench/browser-recorder/status')) {
        return json({ recording: false, calls: [], wsFrames: [], stats: { total: 0, errors: 0, avgMs: 0, uniqueEndpoints: 0 }, capturedCount: 0, requests: [] });
      }
      if (url.startsWith('/api/workbench/browser-recorder/tabs')) return json({ ok: true, tabs: [] });
      if (url.startsWith('/api/proxy/status')) return json({ running: false, port: 8888, url: '', entries: [] });
      if (url.startsWith('/api/import')) return json({ collection: sampleProject.collections[0] });
      return json({});
    }) as typeof fetch;
  };

  const resetDom = () => {
    builtinMcpRunning = false;
    mockServerRunning = false;
    realtimeLive = false;
    installMockFetch();
    container = env.win.document.createElement('div');
    env.win.document.body.innerHTML = '';
    env.win.document.body.appendChild(container);
    root = createRoot(container);
  };

  const teardownDom = () => {
    act(() => {
      root?.unmount();
    });
    env.clearAllTestIntervals();
  };

  const getContainer = () => container;
  const getFetchCalls = () => fetchCalls;

  const findButton = (text: string): HTMLButtonElement => {
    const btns = Array.from(container.querySelectorAll('button'));
    const allBtns = btns.length > 0 ? [...btns, ...Array.from(env.win.document.body.querySelectorAll('button'))] : Array.from(env.win.document.body.querySelectorAll('button'));
    const exact = allBtns.find((b) => b.textContent?.trim() === text);
    const found = exact ?? allBtns.find((b) => b.textContent?.includes(text));
    assert.ok(found, `Expected button containing "${text}"`);
    return found;
  };

  const clickButton = async (text: string) => {
    const btn = findButton(text);
    await act(async () => {
      btn.click();
      await flushPromises();
    });
    return btn;
  };

  const setFieldValue = async (
    el: HTMLInputElement | HTMLTextAreaElement,
    value: string
  ) => {
    await act(async () => {
      const proto =
        el instanceof env.win.HTMLTextAreaElement
          ? env.win.HTMLTextAreaElement.prototype
          : env.win.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      setter?.call(el, value);
      el.dispatchEvent(new env.win.Event('input', { bubbles: true }));
      await flushPromises(2);
    });
  };

  return {
    installMockFetch,
    resetDom,
    teardownDom,
    getContainer,
    getFetchCalls,
    findButton,
    clickButton,
    setFieldValue,
    createMount: (ToastProvider: React.ComponentType<{ children: React.ReactNode }>, ContextMenuProvider: React.ComponentType<{ children: React.ReactNode }>) =>
      async (node: React.ReactNode) => {
        await act(async () => {
          root.render(
            React.createElement(
              ToastProvider,
              null,
              React.createElement(ContextMenuProvider, null, node)
            )
          );
          await flushPromises();
        });
      },
  };
}
