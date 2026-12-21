import { JSDOM } from 'jsdom';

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
  (globalThis as unknown as { Element: unknown }).Element = win.Element;

  win.HTMLCanvasElement.prototype.getContext = function () {
    return {
      canvas: this,
      fillRect() {},
      clearRect() {},
      getImageData: () => ({ data: [] }),
      putImageData() {},
      createImageData: () => [],
      setTransform() {},
      resetTransform() {},
      fillText() {},
      strokeText() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      setLineDash() {},
      getLineDash: () => [],
      drawImage() {},
      save() {},
      restore() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      stroke() {},
      translate() {},
      scale() {},
      rotate() {},
      arc() {},
      fill() {},
      measureText: () => ({ width: 0 }),
      transform() {},
      rect() {},
      clip() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    };
  } as unknown as typeof win.HTMLCanvasElement.prototype.getContext;
  (globalThis as unknown as { Node: unknown }).Node = win.Node;
  (globalThis as unknown as { Event: unknown }).Event = win.Event;
  (globalThis as unknown as { CustomEvent: unknown }).CustomEvent = win.CustomEvent;
  (globalThis as unknown as { KeyboardEvent: unknown }).KeyboardEvent = win.KeyboardEvent;
  (globalThis as unknown as { MouseEvent: unknown }).MouseEvent = win.MouseEvent;
  (globalThis as unknown as { localStorage: unknown }).localStorage = win.localStorage;
  (globalThis as unknown as { sessionStorage: unknown }).sessionStorage = win.sessionStorage;
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

  if (!win.matchMedia) {
    win.matchMedia = (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof win.matchMedia;
  }

  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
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
    send() {}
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
  for (let i = 0; i < ticks; i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
}
