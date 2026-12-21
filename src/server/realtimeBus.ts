import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { RealtimeChannel, RealtimeEvent } from '../shared/types.js';

let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;
const subscribers = new Set<(event: RealtimeEvent) => void>();

const MAX_EVENT_BUFFER = 200;
let latestSeq = 0;
const eventBuffer: Array<{ seq: number; event: RealtimeEvent }> = [];

export function isRealtimeBusActive(): boolean {
  return wss !== null;
}

export function getLatestRealtimeSeq(): number {
  return latestSeq;
}

export function pollRealtimeEvents(
  since = 0,
  channels?: Set<RealtimeChannel>
): {
  seq: number;
  events: RealtimeEvent[];
  liveActive: boolean;
  clientCount: number;
} {
  const filtered = eventBuffer
    .filter((entry) => entry.seq > since && (!channels || channels.has(entry.event.channel)))
    .map((entry) => entry.event);
  return {
    seq: latestSeq,
    events: filtered,
    liveActive: wss !== null,
    clientCount: wss?.clients.size ?? 0,
  };
}

export function initRealtimeBus(server: HttpServer): WebSocketServer {
  if (wss) return wss;

  wss = new WebSocketServer({ server, path: '/ws/realtime' });

  wss.on('connection', (socket) => {
    (socket as WebSocket & { isAlive?: boolean }).isAlive = true;
    socket.on('pong', () => {
      (socket as WebSocket & { isAlive?: boolean }).isAlive = true;
    });
    socket.send(
      JSON.stringify({
        type: 'connected',
        timestamp: new Date().toISOString(),
        clients: wss?.clients.size ?? 1,
      })
    );
  });

  heartbeatTimer = setInterval(() => {
    if (!wss) return;
    for (const client of wss.clients) {
      const tracked = client as WebSocket & { isAlive?: boolean };
      if (tracked.isAlive === false) {
        client.terminate();
        continue;
      }
      tracked.isAlive = false;
      client.ping();
    }
  }, 25000);
  heartbeatTimer.unref?.();

  return wss;
}

export function closeRealtimeBus(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (wss) {
    wss.close();
    wss = null;
  }
}

export function emitRealtime(event: RealtimeEvent): void {
  latestSeq += 1;
  eventBuffer.push({ seq: latestSeq, event });
  if (eventBuffer.length > MAX_EVENT_BUFFER) {
    eventBuffer.splice(0, eventBuffer.length - MAX_EVENT_BUFFER);
  }
  for (const fn of subscribers) {
    try {
      fn(event);
    } catch {
      // ignore subscriber errors
    }
  }
  if (!wss || wss.clients.size === 0) return;
  const payload = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

export function subscribeRealtime(
  listener: (event: RealtimeEvent) => void
): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export function getRealtimeClientCount(): number {
  return wss?.clients.size ?? 0;
}
