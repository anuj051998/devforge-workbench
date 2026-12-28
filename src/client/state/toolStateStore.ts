import { useCallback, useSyncExternalStore } from 'react';

const stateMap = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();
const globalListeners = new Set<() => void>();

function notifyKey(fullKey: string): void {
  const subs = listeners.get(fullKey);
  if (subs) {
    for (const cb of subs) cb();
  }
  for (const cb of globalListeners) cb();
}

export function subscribeAllToolState(cb: () => void): () => void {
  globalListeners.add(cb);
  return () => {
    globalListeners.delete(cb);
  };
}

export function exportAllToolState(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of stateMap.entries()) {
    out[k] = v;
  }
  return out;
}

export function hydrateAllToolState(snapshot: Record<string, unknown>): void {
  for (const [fullKey, val] of Object.entries(snapshot)) {
    stateMap.set(fullKey, val);
    notifyKey(fullKey);
  }
}

function subscribeKey(fullKey: string, cb: () => void): () => void {
  let set = listeners.get(fullKey);
  if (!set) {
    set = new Set();
    listeners.set(fullKey, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
    if (set?.size === 0) listeners.delete(fullKey);
  };
}

export function getToolState<T>(toolId: string, field: string, fallback: T): T {
  const fullKey = `${toolId}::${field}`;
  return stateMap.has(fullKey) ? (stateMap.get(fullKey) as T) : fallback;
}

export function setToolState<T>(
  toolId: string,
  field: string,
  updater: T | ((prev: T) => T),
  fallback?: T
): void {
  const fullKey = `${toolId}::${field}`;
  const prev = stateMap.has(fullKey) ? (stateMap.get(fullKey) as T) : (fallback as T);
  const next =
    typeof updater === 'function'
      ? (updater as (p: T) => T)(prev)
      : updater;
  stateMap.set(fullKey, next);
  notifyKey(fullKey);
}

/**
 * Drop-in replacement for useState that persists state across tool & page navigation
 * and continues receiving updates from background tasks while unmounted.
 */
export function usePersistedToolState<T>(
  toolId: string,
  field: string,
  initialValue: T
): [T, (next: T | ((prev: T) => T)) => void] {
  const fullKey = `${toolId}::${field}`;

  const value = useSyncExternalStore(
    useCallback((cb) => subscribeKey(fullKey, cb), [fullKey]),
    () => (stateMap.has(fullKey) ? (stateMap.get(fullKey) as T) : initialValue),
    () => initialValue
  );

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      setToolState(toolId, field, next, initialValue);
    },
    [toolId, field, initialValue]
  );

  return [value, setValue];
}

export function getToolStateSnapshot(toolId: string): Record<string, unknown> {
  const prefix = `${toolId}::`;
  const snapshot: Record<string, unknown> = {};
  for (const [k, v] of stateMap.entries()) {
    if (k.startsWith(prefix)) {
      snapshot[k.slice(prefix.length)] = v;
    }
  }
  return snapshot;
}

export function applyToolStateSnapshot(
  toolId: string,
  snapshot: Record<string, unknown>
): void {
  for (const [field, val] of Object.entries(snapshot)) {
    setToolState(toolId, field, val);
  }
}

export function encodeToolStateToBase64(snapshot: Record<string, unknown>): string {
  const json = JSON.stringify(snapshot);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeToolStateFromBase64(
  encoded: string
): Record<string, unknown> | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const bin = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function buildShareableToolUrl(route: string, toolId: string): string {
  const base = `${window.location.origin}${window.location.pathname}#/${route}`;
  const snapshot = getToolStateSnapshot(toolId);
  if (Object.keys(snapshot).length === 0) return base;
  const encoded = encodeToolStateToBase64(snapshot);
  return `${base}?data=${encoded}`;
}

export function hydrateToolStateFromHash(): {
  toolId: string;
  hydrated: boolean;
} | null {
  const rawHash = window.location.hash.replace(/^#\/?/, '');
  const qIdx = rawHash.indexOf('?');
  if (qIdx < 0) return null;
  const routePart = rawHash.slice(0, qIdx).toLowerCase();
  const query = new URLSearchParams(rawHash.slice(qIdx + 1));
  const dataParam = query.get('data');
  if (!dataParam) return null;

  const toolId = routePart.startsWith('tools/')
    ? routePart.slice('tools/'.length)
    : routePart;
  const decoded = decodeToolStateFromBase64(dataParam);
  if (!decoded) return null;

  applyToolStateSnapshot(toolId, decoded);
  return { toolId, hydrated: true };
}
