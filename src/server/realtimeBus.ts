import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { RealtimeEvent } from '../shared/types.js';

let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;
const subscribers = new Set<(event: RealtimeEvent) => void>();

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
