import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import type { KeyValuePair, WsMessage } from '../shared/types.js';
import { emitRealtime } from './realtimeBus.js';
import { interpolateString } from './variables.js';

interface ActiveWsSession {
  sessionId: string;
  ws: WebSocket;
  messages: WsMessage[];
  status: 'connecting' | 'open' | 'closed' | 'error';
}

const wsSessions = new Map<string, ActiveWsSession>();

function addMsg(
  session: ActiveWsSession,
  direction: WsMessage['direction'],
  data: string,
  phase: 'open' | 'message' | 'close' | 'error' = 'message'
) {
  const message: WsMessage = {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    direction,
    data,
  };
  session.messages.push(message);
  if (session.messages.length > 500) {
    session.messages.splice(0, session.messages.length - 500);
  }
  emitRealtime({
    channel: 'ws',
    timestamp: message.timestamp,
    sessionId: session.sessionId,
    phase,
    message,
  });
}

export async function connectWs(
  rawUrl: string,
  headers: KeyValuePair[],
  vars: Record<string, string>
): Promise<{ sessionId: string; status: string; messages: WsMessage[] }> {
  const url = interpolateString(rawUrl.trim(), vars);
  const hdrs: Record<string, string> = {};
  for (const h of headers) {
    if (h.enabled && h.key.trim()) {
      hdrs[interpolateString(h.key.trim(), vars)] = interpolateString(h.value, vars);
    }
  }

  const sessionId = randomUUID();
  const ws = new WebSocket(url, { headers: hdrs });
  const session: ActiveWsSession = {
    sessionId,
    ws,
    messages: [],
    status: 'connecting',
  };
  wsSessions.set(sessionId, session);

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      if (session.status === 'connecting') {
        addMsg(session, 'system', `Connection still pending (${url})`);
        resolve({ sessionId, status: session.status, messages: session.messages });
      }
    }, 3000);

    ws.on('open', () => {
      clearTimeout(timeout);
      session.status = 'open';
      addMsg(session, 'system', `Connected to ${url}`, 'open');
      resolve({ sessionId, status: session.status, messages: session.messages });
    });

    ws.on('message', (data) => {
      addMsg(session, 'received', data.toString('utf8'), 'message');
    });

    ws.on('close', (code, reason) => {
      clearTimeout(timeout);
      session.status = 'closed';
      addMsg(
        session,
        'system',
        `Closed (${code}${reason ? `: ${reason.toString()}` : ''})`,
        'close'
      );
      resolve({ sessionId, status: session.status, messages: session.messages });
    });

    ws.on('error', (err) => {
      clearTimeout(timeout);
      session.status = 'error';
      addMsg(session, 'system', `Error: ${err.message}`, 'error');
      resolve({ sessionId, status: session.status, messages: session.messages });
    });
  });
}

export function sendWsMessage(
  sessionId: string,
  data: string,
  vars: Record<string, string>
): WsMessage[] {
  const session = wsSessions.get(sessionId);
  if (!session) throw new Error('WebSocket session not found');
  if (session.ws.readyState !== WebSocket.OPEN) {
    throw new Error('WebSocket is not open');
  }
  const payload = interpolateString(data, vars);
  session.ws.send(payload);
  addMsg(session, 'sent', payload);
  return session.messages;
}

export function getWsState(sessionId: string): {
  status: string;
  messages: WsMessage[];
} {
  const session = wsSessions.get(sessionId);
  if (!session) return { status: 'closed', messages: [] };
  return { status: session.status, messages: session.messages };
}

export function disconnectWs(sessionId: string): void {
  const session = wsSessions.get(sessionId);
  if (!session) return;
  try {
    session.ws.close();
  } catch {
    // ignore
  }
  wsSessions.delete(sessionId);
}
