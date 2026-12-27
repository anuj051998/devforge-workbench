import { Plug, Radio, Send, Square, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { KeyValuePair, SseEventItem, WsMessage } from '../../../shared/types';
import { api } from '../../api';
import { JsonHighlight } from '../../components/JsonHighlight';
import { KeyValueEditor } from '../../components/KeyValueEditor';
import { ErrorGuideCallout } from '../../components/shared/ErrorGuideCallout';
import { useToast } from '../../components/ToastProvider';
import { realtimeClient, useRealtimeEvent, useRealtimeLiveLease } from '../../realtime';
import { usePersistedToolState } from '../../state/toolStateStore';

export function WsPage({ folderPath }: { folderPath: string }) {
  const [protocol, setProtocol] = usePersistedToolState<'ws' | 'sse'>('ws', 'protocol', 'ws');

  // WebSocket state
  const [url, setUrl] = usePersistedToolState('ws', 'url', 'wss://echo.websocket.org');
  const [headers, setHeaders] = usePersistedToolState<KeyValuePair[]>('ws', 'headers', []);
  const [sessionId, setSessionId] = usePersistedToolState<string | null>('ws', 'sessionId', null);
  const [status, setStatus] = usePersistedToolState<string>('ws', 'status', 'closed');
  const [messages, setMessages] = usePersistedToolState<WsMessage[]>('ws', 'messages', []);
  const [draft, setDraft] = usePersistedToolState('ws', 'draft', '{\n  "hello": "DevForgeWorkbench",\n  "id": "{{$guid}}"\n}');
  const [error, setError] = useState('');
  const { notify } = useToast();

  // SSE state
  const [sseUrl, setSseUrl] = usePersistedToolState('ws', 'sseUrl', 'https://sse.dev/test');
  const [sseHeaders, setSseHeaders] = usePersistedToolState<KeyValuePair[]>('ws', 'sseHeaders', []);
  const [sseSessionId, setSseSessionId] = usePersistedToolState<string | null>('ws', 'sseSessionId', null);
  const [sseStatus, setSseStatus] = usePersistedToolState<string>('ws', 'sseStatus', 'closed');
  const [sseEvents, setSseEvents] = usePersistedToolState<SseEventItem[]>('ws', 'sseEvents', []);
  const [wsFilter, setWsFilter] = useState('');
  const [wsDir, setWsDir] = useState<'all' | 'sent' | 'received'>('all');
  const [sseFilter, setSseFilter] = useState('');

  useRealtimeEvent('ws', (ev) => {
    if (ev.sessionId !== sessionId) return;
    if (ev.phase === 'open') setStatus('open');
    else if (ev.phase === 'close') setStatus('closed');
    else if (ev.phase === 'error') setStatus('error');
    if (ev.message) {
      setMessages((prev) =>
        prev.some((m) => m.id === ev.message!.id) ? prev : [...prev, ev.message!]
      );
    }
  });

  useRealtimeEvent('sse', (ev) => {
    if (ev.sessionId !== sseSessionId) return;
    if (ev.phase === 'open') setSseStatus('open');
    else if (ev.phase === 'close') setSseStatus('closed');
    else if (ev.phase === 'error') setSseStatus('error');
    if (ev.event) {
      setSseEvents((prev) =>
        prev.some((item) => item.id === ev.event!.id) ? prev : [...prev, ev.event!]
      );
    }
  });

  useRealtimeLiveLease(Boolean(sessionId || sseSessionId));

  useEffect(() => {
    if (!sessionId) return;
    const timer = setInterval(async () => {
      if (realtimeClient.isLiveEnabled()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const res = await api.getWsState(sessionId);
        setStatus(res.status);
        setMessages(res.messages);
      } catch {
        // ignore polling error
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [sessionId]);

  const handleConnect = async () => {
    setError('');
    try {
      const res = await api.connectWs(folderPath, url, headers);
      setSessionId(res.sessionId);
      setStatus(res.status);
      setMessages(res.messages);
      if (res.status === 'open') notify('WebSocket connected', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      setError(msg);
      notify(msg, 'error');
    }
  };

  const handleDisconnect = async () => {
    if (!sessionId) return;
    await api.disconnectWs(sessionId);
    setSessionId(null);
    setStatus('closed');
  };

  const handleSend = async () => {
    if (!sessionId || !draft) return;
    setError('');
    try {
      const res = await api.sendWs(folderPath, sessionId, draft);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Send failed');
    }
  };

  useEffect(() => {
    if (!sseSessionId) return;
    const timer = setInterval(async () => {
      if (realtimeClient.isLiveEnabled()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const res = await api.getSseState(sseSessionId);
        setSseStatus(res.status);
        setSseEvents(res.events);
      } catch {
        // ignore
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [sseSessionId]);

  const handleConnectSse = async () => {
    setError('');
    try {
      const res = await api.connectSse(folderPath, sseUrl, sseHeaders);
      setSseSessionId(res.sessionId);
      setSseStatus(res.status);
      setSseEvents(res.events);
      if (res.status === 'open') notify('SSE stream connected', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SSE failed';
      setError(msg);
      notify(msg, 'error');
    }
  };

  const handleDisconnectSse = async () => {
    if (!sseSessionId) return;
    await api.disconnectSse(sseSessionId);
    setSseSessionId(null);
    setSseStatus('closed');
  };

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-zinc-950 p-4 text-xs">
      <div className="mb-3 flex items-center gap-2 border-b border-zinc-800 pb-2">
        <button
          type="button"
          onClick={() => setProtocol('ws')}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold ${protocol === 'ws'
              ? 'bg-indigo-600 text-white'
              : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
        >
          <Plug className="h-3.5 w-3.5" />
          WebSocket
        </button>
        <button
          type="button"
          onClick={() => setProtocol('sse')}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold ${protocol === 'sse'
              ? 'bg-indigo-600 text-white'
              : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
        >
          <Radio className="h-3.5 w-3.5" />
          Server-Sent Events (SSE)
        </button>
      </div>

      {protocol === 'sse' ? (
        <>
          <div className="mb-3 flex items-center gap-2">
            <span className="rounded bg-emerald-500/15 px-2 py-1 font-mono font-bold text-emerald-400">
              SSE
            </span>
            <input
              type="text"
              value={sseUrl}
              onChange={(e) => setSseUrl(e.target.value)}
              placeholder="https://api.example.com/events"
              className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <span
              className={`rounded border px-2.5 py-1.5 font-mono uppercase ${sseStatus === 'open'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
            >
              {sseStatus}
            </span>
            {sseStatus !== 'open' ? (
              <button
                type="button"
                onClick={handleConnectSse}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                <Radio className="h-3.5 w-3.5" />
                Listen
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDisconnectSse}
                className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop
              </button>
            )}
          </div>

          <details className="mb-3 rounded border border-zinc-800 bg-zinc-900/30 p-2">
            <summary className="cursor-pointer font-medium text-zinc-400">
              SSE Headers ({sseHeaders.length})
            </summary>
            <div className="mt-2">
              <KeyValueEditor items={sseHeaders} onChange={setSseHeaders} />
            </div>
          </details>

          <div className="flex flex-1 flex-col overflow-hidden rounded-md border border-zinc-800 bg-zinc-900/30">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-1.5">
              <span className="font-medium text-zinc-400">
                SSE Events ({sseEvents.length})
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={sseFilter}
                  onChange={(e) => setSseFilter(e.target.value)}
                  placeholder="Filter events..."
                  className="w-36 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-200"
                />
                <button
                  type="button"
                  onClick={() => setSseEvents([])}
                  className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-200"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px]">
              {sseEvents.length === 0 ? (
                <div className="py-8 text-center text-zinc-600">
                  Click Listen to stream Server-Sent Events.
                </div>
              ) : (
                sseEvents
                  .filter(
                    (ev) =>
                      !sseFilter.trim() ||
                      ev.data.toLowerCase().includes(sseFilter.trim().toLowerCase()) ||
                      ev.event.toLowerCase().includes(sseFilter.trim().toLowerCase())
                  )
                  .map((ev) => (
                    <div
                      key={ev.id}
                      className="mb-1.5 rounded border border-zinc-800/70 bg-zinc-950/60 px-2.5 py-1.5"
                    >
                      <div className="mb-0.5 flex items-center gap-2 text-[10px]">
                        <span className="font-bold text-emerald-400">{ev.event}</span>
                        {ev.eventId && <span className="text-zinc-500">id:{ev.eventId}</span>}
                        <span className="text-zinc-600">{ev.timestamp.slice(11, 23)}</span>
                      </div>
                      <WsPayload data={ev.data} />
                    </div>
                  ))
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="mb-3 flex items-center gap-2">
            <span className="rounded bg-violet-500/15 px-2 py-1 font-mono font-bold text-violet-400">
              WS
            </span>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="ws://localhost:8080 or wss://..."
              className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <span
              className={`rounded border px-2.5 py-1.5 font-mono uppercase ${status === 'open'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
            >
              {status}
            </span>
            {status !== 'open' ? (
              <button
                type="button"
                onClick={handleConnect}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                <Plug className="h-3.5 w-3.5" />
                Connect
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Disconnect
              </button>
            )}
          </div>

          {error && (
            <div className="mb-3 overflow-hidden rounded border border-rose-500/40">
              <ErrorGuideCallout error={error} />
            </div>
          )}

          <details className="mb-3 rounded border border-zinc-800 bg-zinc-900/30 p-2">
            <summary className="cursor-pointer font-medium text-zinc-400">
              Handshake Headers ({headers.length})
            </summary>
            <div className="mt-2">
              <KeyValueEditor items={headers} onChange={setHeaders} />
            </div>
          </details>

          <div className="mb-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-zinc-400">
                Message Payload (supports {'{{VARS}}'} & dynamic mocks)
              </span>
              <button
                type="button"
                disabled={status !== 'open'}
                onClick={handleSend}
                className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                <Send className="h-3 w-3" />
                Send Message
              </button>
            </div>
            <textarea
              rows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-900/70 p-2.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-1 flex-col overflow-hidden rounded-md border border-zinc-800 bg-zinc-900/30">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-1.5">
              <span className="font-medium text-zinc-400">
                Message Stream ({messages.length})
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={wsDir}
                  onChange={(e) => setWsDir(e.target.value as 'all' | 'sent' | 'received')}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300"
                >
                  <option value="all">All</option>
                  <option value="sent">Sent</option>
                  <option value="received">Received</option>
                </select>
                <input
                  type="text"
                  value={wsFilter}
                  onChange={(e) => setWsFilter(e.target.value)}
                  placeholder="Filter messages..."
                  className="w-36 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-200"
                />
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-200"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px]">
              {messages.length === 0 ? (
                <div className="py-8 text-center text-zinc-600">
                  Connect to a WebSocket endpoint to see live messages.
                </div>
              ) : (
                messages
                  .filter((m) => {
                    if (wsDir !== 'all' && m.direction !== wsDir) return false;
                    if (!wsFilter.trim()) return true;
                    return m.data.toLowerCase().includes(wsFilter.trim().toLowerCase());
                  })
                  .map((m) => (
                    <div
                      key={m.id}
                      className="mb-1.5 rounded border border-zinc-800/70 bg-zinc-950/60 px-2.5 py-1.5"
                    >
                      <div className="mb-0.5 flex items-center gap-2 text-[10px]">
                        <span
                          className={
                            m.direction === 'sent'
                              ? 'font-bold text-indigo-400'
                              : m.direction === 'received'
                                ? 'font-bold text-emerald-400'
                                : 'text-zinc-500'
                          }
                        >
                          {m.direction.toUpperCase()}
                        </span>
                        <span className="text-zinc-600">{m.timestamp.slice(11, 23)}</span>
                      </div>
                      <WsPayload data={m.data} />
                    </div>
                  ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function WsPayload({ data }: { data: string }) {
  try {
    const parsed = JSON.parse(data);
    return <JsonHighlight code={JSON.stringify(parsed, null, 2)} fontSize={11} />;
  } catch {
    return <pre className="whitespace-pre-wrap break-all text-zinc-200">{data}</pre>;
  }
}
