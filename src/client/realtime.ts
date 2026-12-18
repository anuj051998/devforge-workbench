import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, RealtimeEvent } from '../shared/types';

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting';

type Listener = (event: RealtimeEvent) => void;
type StatusListener = (status: RealtimeStatus, eventCount: number) => void;

class RealtimeClient {
  private ws: WebSocket | null = null;
  private status: RealtimeStatus = 'connecting';
  private eventCount = 0;
  private reconnectDelay = 500;
  private reconnectTimer: number | null = null;
  private listeners = new Map<RealtimeChannel | '*', Set<Listener>>();
  private statusListeners = new Set<StatusListener>();

  connect(): void {
    if (typeof window === 'undefined') return;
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
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.ws = null;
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
    if (this.reconnectTimer !== null) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(8000, Math.round(this.reconnectDelay * 1.6));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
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
    };
  }

  subscribeStatus(fn: StatusListener): () => void {
    this.connect();
    this.statusListeners.add(fn);
    fn(this.status, this.eventCount);
    return () => {
      this.statusListeners.delete(fn);
    };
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
    status: 'connecting',
    eventCount: 0,
  });

  useEffect(() => {
    return realtimeClient.subscribeStatus((status, eventCount) => {
      setState({ status, eventCount });
    });
  }, []);

  return state;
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
