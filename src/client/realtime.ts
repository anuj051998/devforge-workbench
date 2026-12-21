import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, RealtimeEvent } from '../shared/types';

export type RealtimeStatus = 'polling' | 'connecting' | 'connected' | 'reconnecting';

type Listener = (event: RealtimeEvent) => void;
type StatusListener = (status: RealtimeStatus, eventCount: number) => void;

const POLL_INTERVAL_MS = 6000;

class RealtimeClient {
  private ws: WebSocket | null = null;
  private status: RealtimeStatus = 'polling';
  private eventCount = 0;
  private liveEnabled = false;
  private liveLeaseCount = 0;
  private lastSeq = 0;
  private pollTimer: number | null = null;
  private pollInFlight = false;
  private reconnectDelay = 500;
  private reconnectTimer: number | null = null;
  private visibilityBound = false;
  private listeners = new Map<RealtimeChannel | '*', Set<Listener>>();
  private statusListeners = new Set<StatusListener>();

  private dispatchEvent(parsed: RealtimeEvent): void {
    this.eventCount += 1;
    this.notifyStatus();

    const channelSet = this.listeners.get(parsed.channel);
    if (channelSet) {
      for (const fn of channelSet) fn(parsed);
    }
    const anySet = this.listeners.get('*');
    if (anySet) {
      for (const fn of anySet) fn(parsed);
    }
  }

  private ensureVisibilityListener(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (this.liveEnabled) return;
      if (document.visibilityState === 'hidden') {
        this.stopPolling();
      } else if (document.visibilityState === 'visible') {
        if (this.listeners.size > 0) {
          this.startPolling();
        }
        void this.pollOnce();
      }
    });
  }

  private startPolling(): void {
    if (typeof window === 'undefined' || this.liveEnabled) return;
    this.ensureVisibilityListener();
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.pollTimer !== null) return;
    this.setStatus('polling');
    this.pollTimer = window.setInterval(() => {
      void this.pollOnce();
    }, POLL_INTERVAL_MS);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async pollOnce(): Promise<void> {
    if (this.liveEnabled || this.pollInFlight) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (this.listeners.size === 0) return;

    this.pollInFlight = true;
    try {
      const channels = this.listeners.has('*')
        ? ''
        : Array.from(this.listeners.keys()).join(',');
      const qs = new URLSearchParams({ since: String(this.lastSeq) });
      if (channels) qs.set('channels', channels);
      const res = await fetch(`/api/realtime/poll?${qs.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        seq: number;
        events: RealtimeEvent[];
      };
      if (typeof data.seq === 'number' && data.seq > this.lastSeq) {
        this.lastSeq = data.seq;
      }
      if (Array.isArray(data.events)) {
        for (const ev of data.events) {
          if (ev && ev.channel) this.dispatchEvent(ev);
        }
      }
    } catch {
      // ignore transient poll errors
    } finally {
      this.pollInFlight = false;
    }
  }

  async enableLiveSocket(): Promise<void> {
    if (typeof window === 'undefined') return;
    this.liveEnabled = true;
    this.stopPolling();
    try {
      await fetch('/api/realtime/start', { method: 'POST' });
    } catch {
      // proceed to attempt ws connection
    }
    this.connectSocket();
  }

  async disableLiveSocket(): Promise<void> {
    this.liveEnabled = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onclose = null;
      old.close();
    }
    try {
      await fetch('/api/realtime/stop', { method: 'POST' });
    } catch {
      // ignore
    }
    this.startPolling();
  }

  acquireLiveLease(): () => void {
    this.liveLeaseCount += 1;
    if (this.liveLeaseCount === 1 && !this.liveEnabled) {
      void this.enableLiveSocket();
    }
    return () => {
      this.liveLeaseCount = Math.max(0, this.liveLeaseCount - 1);
      if (this.liveLeaseCount === 0 && this.liveEnabled) {
        void this.disableLiveSocket();
      }
    };
  }

  connect(): void {
    if (this.liveEnabled) {
      this.connectSocket();
    } else {
      this.startPolling();
    }
  }

  private connectSocket(): void {
    if (typeof window === 'undefined' || !this.liveEnabled) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/realtime`;
    this.setStatus(this.eventCount > 0 ? 'reconnecting' : 'connecting');

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectDelay = 500;
        this.setStatus('connected');
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as RealtimeEvent & {
            type?: string;
          };
          if (!parsed.channel) return;
          this.dispatchEvent(parsed);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.liveEnabled) {
          this.setStatus('polling');
          return;
        }
        this.setStatus('reconnecting');
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.liveEnabled || this.reconnectTimer !== null) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(8000, Math.round(this.reconnectDelay * 1.6));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connectSocket();
    }, delay);
  }

  private setStatus(status: RealtimeStatus): void {
    this.status = status;
    this.notifyStatus();
  }

  private notifyStatus(): void {
    for (const fn of this.statusListeners) {
      fn(this.status, this.eventCount);
    }
  }

  subscribe<C extends RealtimeChannel | '*'>(
    channel: C,
    handler: (
      event: C extends '*' ? RealtimeEvent : Extract<RealtimeEvent, { channel: C }>
    ) => void
  ): () => void {
    this.connect();
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
    }
    const wrapped = handler as Listener;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
      if (set?.size === 0) {
        this.listeners.delete(channel);
      }
    };
  }

  subscribeStatus(fn: StatusListener): () => void {
    this.statusListeners.add(fn);
    fn(this.status, this.eventCount);
    return () => {
      this.statusListeners.delete(fn);
    };
  }

  isLiveEnabled(): boolean {
    return this.liveEnabled;
  }

  destroy(): void {
    this.stopPolling();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onclose = null;
      old.close();
    }
    this.listeners.clear();
    this.statusListeners.clear();
  }
}

export const realtimeClient = new RealtimeClient();

export function useRealtimeStatus(): {
  status: RealtimeStatus;
  eventCount: number;
} {
  const [state, setState] = useState<{
    status: RealtimeStatus;
    eventCount: number;
  }>({
    status: 'polling',
    eventCount: 0,
  });

  useEffect(() => {
    return realtimeClient.subscribeStatus((status, eventCount) => {
      setState({ status, eventCount });
    });
  }, []);

  return state;
}

export function useRealtimeLiveLease(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    return realtimeClient.acquireLiveLease();
  }, [active]);
}

export function useRealtimeEvent<C extends RealtimeChannel | '*'>(
  channel: C,
  handler: (
    event: C extends '*' ? RealtimeEvent : Extract<RealtimeEvent, { channel: C }>
  ) => void
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    return realtimeClient.subscribe(channel, (ev) => {
      handlerRef.current(ev);
    });
  }, [channel]);
}
