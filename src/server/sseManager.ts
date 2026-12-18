import { randomUUID } from 'node:crypto';
import { fetch as undiciFetch } from 'undici';
import type { KeyValuePair, SseEventItem } from '../shared/types.js';
import { emitRealtime } from './realtimeBus.js';
import { interpolateString } from './variables.js';

interface ActiveSseSession {
  sessionId: string;
  controller: AbortController;
  status: 'connecting' | 'open' | 'closed' | 'error';
  events: SseEventItem[];
  error?: string;
}

const sseSessions = new Map<string, ActiveSseSession>();

function pushEvent(
  session: ActiveSseSession,
  event: string,
  data: string,
  eventId?: string,
  phase: 'open' | 'event' | 'close' | 'error' = 'event'
) {
  const item: SseEventItem = {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    event,
    eventId,
    data,
  };
  session.events.push(item);
  if (session.events.length > 500) {
    session.events.splice(0, session.events.length - 500);
  }
  emitRealtime({
    channel: 'sse',
    timestamp: item.timestamp,
    sessionId: session.sessionId,
    phase,
    event: item,
  });
}

export async function connectSse(
  rawUrl: string,
  headers: KeyValuePair[],
  vars: Record<string, string>
): Promise<{ sessionId: string; status: string; events: SseEventItem[] }> {
  const url = interpolateString(rawUrl.trim(), vars);
  const hdrs: Record<string, string> = {
    Accept: 'text/event-stream',
    'Cache-Control': 'no-cache',
  };
  for (const h of headers) {
    if (h.enabled && h.key.trim()) {
      hdrs[interpolateString(h.key.trim(), vars)] = interpolateString(h.value, vars);
    }
  }

  const sessionId = randomUUID();
  const controller = new AbortController();
  const session: ActiveSseSession = {
    sessionId,
    controller,
    status: 'connecting',
    events: [],
  };
  sseSessions.set(sessionId, session);

  try {
    const res = await undiciFetch(url, {
      method: 'GET',
      headers: hdrs,
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      session.status = 'error';
      pushEvent(session, 'system', `HTTP ${res.status} ${res.statusText}`, undefined, 'error');
      return { sessionId, status: session.status, events: session.events };
    }

    session.status = 'open';
    pushEvent(session, 'system', `Connected to SSE stream (${url})`, undefined, 'open');

    // Read stream in background
    void (async () => {
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';
      let currentId: string | undefined;
      let dataLines: string[] = [];

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (line === '') {
              if (dataLines.length > 0) {
                pushEvent(session, currentEvent, dataLines.join('\n'), currentId);
              }
              currentEvent = 'message';
              currentId = undefined;
              dataLines = [];
            } else if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim() || 'message';
            } else if (line.startsWith('id:')) {
              currentId = line.slice(3).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart());
            }
          }
        }
        if (session.status === 'open') {
          session.status = 'closed';
          pushEvent(session, 'system', 'Stream ended');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          session.status = 'error';
          pushEvent(
            session,
            'system',
            `Stream error: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    })();

    return { sessionId, status: session.status, events: session.events };
  } catch (err) {
    session.status = 'error';
    pushEvent(
      session,
      'system',
      `Connection failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return { sessionId, status: session.status, events: session.events };
  }
}

export function getSseState(sessionId: string): {
  status: string;
  events: SseEventItem[];
} {
  const s = sseSessions.get(sessionId);
  if (!s) return { status: 'closed', events: [] };
  return { status: s.status, events: s.events };
}

export function disconnectSse(sessionId: string): void {
  const s = sseSessions.get(sessionId);
  if (!s) return;
  s.status = 'closed';
  s.controller.abort();
  sseSessions.delete(sessionId);
}
