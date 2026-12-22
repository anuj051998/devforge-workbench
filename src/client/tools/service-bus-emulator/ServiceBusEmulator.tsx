import {
  AlertTriangle,
  Code2,
  Copy,
  Inbox,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppSelect } from '../../components/shared/ui';
import { useToast } from '../../components/ToastProvider';

interface ServiceBusMessageRecord {
  id: string;
  entity: string;
  body: string;
  contentType: string;
  messageId: string;
  correlationId?: string;
  sessionId?: string;
  subject?: string;
  applicationProperties: Record<string, unknown>;
  state: 'active' | 'deadletter';
  deadLetterReason?: string;
  enqueuedAt: string;
  deliveryCount: number;
  source: 'amqp' | 'http' | 'ui';
}

interface ServiceBusEntitySummary {
  name: string;
  kind: 'queue' | 'topic';
  createdAt: string;
  activeCount: number;
  deadLetterCount: number;
}

interface ServiceBusStatus {
  running: boolean;
  port: number;
  connectionString: string;
  entities: ServiceBusEntitySummary[];
  totalReceived: number;
  startedAt: string | null;
}

function tryPrettyJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function ServiceBusEmulator() {
  const { notify } = useToast();
  const [status, setStatus] = useState<ServiceBusStatus | null>(null);
  const [portInput, setPortInput] = useState('5672');
  const [busy, setBusy] = useState(false);

  const [selectedEntity, setSelectedEntity] = useState<string>('orders-queue');
  const [messages, setMessages] = useState<ServiceBusMessageRecord[]>([]);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<'all' | 'active' | 'deadletter'>('all');
  const [search, setSearch] = useState('');

  const [newEntityName, setNewEntityName] = useState('');
  const [newEntityKind, setNewEntityKind] = useState<'queue' | 'topic'>('queue');

  const [showSendModal, setShowSendModal] = useState(false);
  const [showDotnetModal, setShowDotnetModal] = useState(false);
  const [draftBody, setDraftBody] = useState('{\n  "orderId": "ORD-1042",\n  "amount": 149.99,\n  "currency": "USD"\n}');
  const [draftSubject, setDraftSubject] = useState('OrderCreated');
  const [draftCorrelationId, setDraftCorrelationId] = useState('');
  const [draftPropsJson, setDraftPropsJson] = useState('{\n  "source": "devforge-ui"\n}');

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/service-bus/status');
      if (!res.ok) return;
      const data = (await res.json()) as ServiceBusStatus;
      setStatus(data);
      setPortInput(String(data.port));
    } catch {
      // ignore transient poll errors
    }
  }, []);

  const fetchMessages = useCallback(async (entity: string) => {
    if (!entity) return;
    try {
      const res = await fetch(`/api/service-bus/entities/${encodeURIComponent(entity)}/messages`);
      if (!res.ok) return;
      const data = (await res.json()) as { messages: ServiceBusMessageRecord[] };
      setMessages(data.messages || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // Retry status fetch if backend was still starting up on mount
  useEffect(() => {
    if (status !== null) return;
    const retry = setInterval(() => {
      void fetchStatus();
    }, 2500);
    return () => clearInterval(retry);
  }, [status, fetchStatus]);

  useEffect(() => {
    void fetchMessages(selectedEntity);
  }, [selectedEntity, fetchMessages]);

  // Poll live messages when running (visibility-aware for VDI efficiency)
  useEffect(() => {
    if (!status?.running) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void fetchStatus();
      void fetchMessages(selectedEntity);
    }, 3000);
    return () => clearInterval(timer);
  }, [status?.running, selectedEntity, fetchStatus, fetchMessages]);

  const toggleServer = async () => {
    setBusy(true);
    try {
      if (status?.running) {
        const res = await fetch('/api/service-bus/stop', { method: 'POST' });
        const data = (await res.json()) as ServiceBusStatus;
        setStatus(data);
        notify('Service Bus Emulator stopped', 'info');
      } else {
        const port = Number(portInput) || 5672;
        const res = await fetch('/api/service-bus/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ port }),
        });
        const data = (await res.json()) as ServiceBusStatus & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Failed to start emulator');
        setStatus(data);
        notify(`Service Bus Emulator listening on AMQP 1.0 port ${data.port}`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to toggle emulator', 'error');
    } finally {
      setBusy(false);
    }
  };

  const createEntity = async () => {
    const name = newEntityName.trim();
    if (!name) {
      notify('Enter a queue or topic name first', 'info');
      return;
    }
    try {
      const res = await fetch('/api/service-bus/entities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, kind: newEntityKind }),
      });
      const data = (await res.json()) as { status?: ServiceBusStatus; error?: string };
      if (!res.ok || !data.status) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setStatus(data.status);
      setSelectedEntity(name);
      setNewEntityName('');
      notify(`Created ${newEntityKind} "${name}"`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create queue/topic', 'error');
    }
  };

  const deleteEntity = async (name: string) => {
    const res = await fetch(`/api/service-bus/entities/${encodeURIComponent(name)}`, { method: 'DELETE' });
    if (res.ok) {
      const data = (await res.json()) as { status: ServiceBusStatus };
      setStatus(data.status);
      if (selectedEntity === name) {
        setSelectedEntity(data.status.entities[0]?.name || '');
        setMessages([]);
      }
    }
  };

  const purgeEntity = async () => {
    if (!selectedEntity) return;
    const res = await fetch(`/api/service-bus/entities/${encodeURIComponent(selectedEntity)}/purge`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = (await res.json()) as { status: ServiceBusStatus };
      setStatus(data.status);
      setMessages([]);
      setSelectedMsgId(null);
      notify(`Purged "${selectedEntity}"`, 'info');
    }
  };

  const sendTestMessage = async () => {
    if (!selectedEntity) return;
    let parsedProps: Record<string, unknown> = {};
    try {
      parsedProps = draftPropsJson.trim() ? (JSON.parse(draftPropsJson) as Record<string, unknown>) : {};
    } catch {
      notify('Application Properties must be valid JSON', 'error');
      return;
    }
    const res = await fetch(`/api/service-bus/entities/${encodeURIComponent(selectedEntity)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: draftBody,
        contentType: 'application/json',
        subject: draftSubject || undefined,
        correlationId: draftCorrelationId || undefined,
        applicationProperties: parsedProps,
        source: 'ui',
      }),
    });
    if (res.ok) {
      setShowSendModal(false);
      await fetchStatus();
      await fetchMessages(selectedEntity);
      notify(`Pushed message to "${selectedEntity}"`, 'success');
    }
  };

  const filteredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (stateFilter !== 'all' && m.state !== stateFilter) return false;
      if (!q) return true;
      return (
        m.body.toLowerCase().includes(q) ||
        m.messageId.toLowerCase().includes(q) ||
        (m.subject || '').toLowerCase().includes(q) ||
        (m.correlationId || '').toLowerCase().includes(q)
      );
    });
  }, [messages, stateFilter, search]);

  const selectedMsg = useMemo(
    () => messages.find((m) => m.id === selectedMsgId) ?? filteredMessages[0] ?? null,
    [messages, selectedMsgId, filteredMessages]
  );

  const connStr = status?.connectionString || `Endpoint=sb://127.0.0.1:${portInput};SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=SAS_KEY_VALUE;UseDevelopmentEmulator=true;`;

  const dotnetSnippet = `// NuGet: Azure.Messaging.ServiceBus (v7.18+)
using Azure.Messaging.ServiceBus;

var connectionString = "${connStr}";
await using var client = new ServiceBusClient(connectionString);
ServiceBusSender sender = client.CreateSender("${selectedEntity || 'orders-queue'}");

var message = new ServiceBusMessage("""{"orderId":"ORD-1001","total":99.50}""")
{
    ContentType = "application/json",
    Subject = "OrderCreated",
    CorrelationId = Guid.NewGuid().ToString()
};
message.ApplicationProperties["env"] = "local";

await sender.SendMessageAsync(message);`;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Inbox className="h-4 w-4 text-sky-400" />
          <span className="text-sm font-semibold">Azure Service Bus Local Emulator</span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
              status?.running
                ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border border-zinc-700 bg-zinc-800 text-zinc-400'
            }`}
          >
            {status?.running ? `AMQP 1.0 :${status.port}` : 'STOPPED'}
          </span>

          <div className="flex items-center gap-1.5">
            <label htmlFor="sb-port" className="text-[11px] text-zinc-400">
              Port
            </label>
            <input
              id="sb-port"
              type="number"
              min={1024}
              max={65535}
              disabled={Boolean(status?.running)}
              value={portInput}
              onChange={(e) => setPortInput(e.target.value)}
              className="w-20 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-100 disabled:opacity-60"
            />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={toggleServer}
            className={`flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium text-white transition ${
              status?.running ? 'bg-rose-600 hover:bg-rose-500' : 'bg-sky-600 hover:bg-sky-500'
            }`}
          >
            {status?.running ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {status?.running ? 'Stop Emulator' : 'Start Emulator'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(connStr);
              notify('Copied Azure Service Bus Connection String', 'success');
            }}
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-sky-300 hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Connection String
          </button>
          <button
            type="button"
            onClick={() => setShowDotnetModal(true)}
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-indigo-300 hover:bg-zinc-800"
          >
            <Code2 className="h-3.5 w-3.5" />
            .NET SDK Snippet
          </button>
          <button
            type="button"
            onClick={() => setShowSendModal(true)}
            className="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Send className="h-3.5 w-3.5" />
            Send Message
          </button>
        </div>
      </div>

      {/* Connection String Strip */}
      <div className="flex items-center gap-2 border-b border-zinc-800/80 bg-zinc-900/30 px-4 py-1.5 text-[11px]">
        <span className="shrink-0 font-semibold text-zinc-400">Connection String:</span>
        <code className="truncate font-mono text-sky-300">{connStr}</code>
      </div>

      {/* Main Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Queues & Topics */}
        <div className="flex w-64 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950">
          <div className="border-b border-zinc-800 p-2.5">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Queues & Topics
            </div>
            <div className="flex gap-1">
              <input
                type="text"
                placeholder="New queue/topic..."
                value={newEntityName}
                onChange={(e) => setNewEntityName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createEntity();
                }}
                className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
              <AppSelect
                ariaLabel="Entity Type"
                value={newEntityKind}
                onValueChange={(val) => setNewEntityKind(val as 'queue' | 'topic')}
                options={[
                  { value: 'queue', label: 'Q' },
                  { value: 'topic', label: 'T' },
                ]}
                className="h-7 min-w-[54px] px-2 text-[11px]"
              />
              <button
                type="button"
                onClick={() => void createEntity()}
                className="rounded bg-zinc-800 px-2 py-1 text-zinc-200 hover:bg-zinc-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {(status?.entities ?? []).map((ent) => {
              const active = ent.name === selectedEntity;
              return (
                <div
                  key={ent.name}
                  onClick={() => setSelectedEntity(ent.name)}
                  className={`group flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-2 text-xs transition ${
                    active
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-100'
                      : 'border-zinc-800/70 bg-zinc-900/40 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                        {ent.kind}
                      </span>
                      <span className="truncate font-medium">{ent.name}</span>
                    </div>
                    <div className="mt-1 flex gap-2 font-mono text-[10px] text-zinc-400">
                      <span>{ent.activeCount} active</span>
                      {ent.deadLetterCount > 0 && (
                        <span className="text-amber-400">{ent.deadLetterCount} dlq</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteEntity(ent.name);
                    }}
                    className="hidden text-zinc-500 hover:text-rose-400 group-hover:block"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Middle: Message List */}
        <div className="flex w-80 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
            <input
              type="text"
              placeholder="Filter messages..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
            <button
              type="button"
              onClick={() => void fetchMessages(selectedEntity)}
              title="Refresh"
              className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void purgeEntity()}
              title="Purge Queue"
              className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-rose-300 hover:bg-zinc-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex border-b border-zinc-800 text-[11px]">
            {(['all', 'active', 'deadletter'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStateFilter(tab)}
                className={`flex-1 py-1.5 font-medium capitalize ${
                  stateFilter === tab
                    ? 'border-b-2 border-sky-500 text-sky-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab === 'deadletter' ? 'Dead-Letter' : tab}
              </button>
            ))}
          </div>

          <div className="flex-1 divide-y divide-zinc-800/70 overflow-y-auto">
            {filteredMessages.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No messages in <span className="font-mono text-zinc-300">{selectedEntity}</span>.
                <div className="mt-1">Start the emulator and push via .NET SDK, HTTP, or Send Message.</div>
              </div>
            ) : (
              filteredMessages.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setSelectedMsgId(m.id)}
                  className={`cursor-pointer p-2.5 text-xs transition ${
                    selectedMsg?.id === m.id ? 'bg-sky-500/10' : 'hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-zinc-200">
                      {m.subject || m.messageId.slice(0, 12)}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                        {m.source}
                      </span>
                      {m.state === 'deadletter' && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                          DLQ
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-zinc-400">{m.body}</div>
                  <div className="mt-1 font-mono text-[10px] text-zinc-500">
                    {new Date(m.enqueuedAt).toLocaleTimeString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Message Payload & Metadata Inspector */}
        <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 p-4">
          {selectedMsg ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-zinc-100">
                    {selectedMsg.subject || 'ServiceBusMessage'}
                  </div>
                  <div className="font-mono text-[11px] text-zinc-400">
                    MessageId: {selectedMsg.messageId}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedMsg.state === 'active' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(
                          `/api/service-bus/entities/${encodeURIComponent(selectedEntity)}/messages/${selectedMsg.id}/deadletter`,
                          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
                        );
                        await fetchStatus();
                        await fetchMessages(selectedEntity);
                      }}
                      className="flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-500/25"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Dead-Letter
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(
                          `/api/service-bus/entities/${encodeURIComponent(selectedEntity)}/messages/${selectedMsg.id}/requeue`,
                          { method: 'POST' }
                        );
                        await fetchStatus();
                        await fetchMessages(selectedEntity);
                      }}
                      className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Requeue
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(
                        `/api/service-bus/entities/${encodeURIComponent(selectedEntity)}/messages/${selectedMsg.id}`,
                        { method: 'DELETE' }
                      );
                      await fetchStatus();
                      await fetchMessages(selectedEntity);
                    }}
                    className="rounded border border-rose-500/40 bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mb-3 grid grid-cols-3 gap-2 rounded-md border border-zinc-800 bg-zinc-900/40 p-2.5 text-[11px]">
                <div>
                  <span className="text-zinc-500">Content-Type: </span>
                  <span className="font-mono text-zinc-200">{selectedMsg.contentType}</span>
                </div>
                <div>
                  <span className="text-zinc-500">CorrelationId: </span>
                  <span className="font-mono text-zinc-200">{selectedMsg.correlationId || '—'}</span>
                </div>
                <div>
                  <span className="text-zinc-500">SessionId: </span>
                  <span className="font-mono text-zinc-200">{selectedMsg.sessionId || '—'}</span>
                </div>
                <div>
                  <span className="text-zinc-500">Source: </span>
                  <span className="font-mono uppercase text-zinc-200">{selectedMsg.source}</span>
                </div>
                <div>
                  <span className="text-zinc-500">Enqueued: </span>
                  <span className="font-mono text-zinc-200">
                    {new Date(selectedMsg.enqueuedAt).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Deliveries: </span>
                  <span className="font-mono text-zinc-200">{selectedMsg.deliveryCount}</span>
                </div>
                {selectedMsg.deadLetterReason && (
                  <div className="col-span-3">
                    <span className="text-amber-400">Dead-Letter Reason: </span>
                    <span className="font-mono text-amber-200">{selectedMsg.deadLetterReason}</span>
                  </div>
                )}
              </div>

              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Payload Body
              </div>
              <pre className="flex-1 overflow-auto rounded-md border border-zinc-800 bg-zinc-900/60 p-3 font-mono text-xs text-emerald-300">
                {selectedMsg.body ? (
                  tryPrettyJson(selectedMsg.body)
                ) : (
                  <span className="italic text-zinc-500">(empty body)</span>
                )}
              </pre>

              <div className="mb-1.5 mt-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Application Properties
              </div>
              <pre className="max-h-32 overflow-auto rounded-md border border-zinc-800 bg-zinc-900/60 p-2.5 font-mono text-xs text-sky-300">
                {JSON.stringify(selectedMsg.applicationProperties, null, 2)}
              </pre>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
              Select a message to inspect its payload and properties.
            </div>
          )}
        </div>
      </div>

      {/* Send Test Message Modal */}
      {showSendModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-lg border border-zinc-800 bg-zinc-950 p-4 shadow-2xl">
            <div className="mb-3 text-sm font-semibold text-zinc-100">
              Send Message to <span className="font-mono text-sky-400">{selectedEntity}</span>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Subject</label>
                  <input
                    type="text"
                    value={draftSubject}
                    onChange={(e) => setDraftSubject(e.target.value)}
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">CorrelationId</label>
                  <input
                    type="text"
                    value={draftCorrelationId}
                    onChange={(e) => setDraftCorrelationId(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-100"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Body (JSON / Text)</label>
                <textarea
                  rows={5}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-zinc-900 p-2 font-mono text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Application Properties (JSON)</label>
                <textarea
                  rows={3}
                  value={draftPropsJson}
                  onChange={(e) => setDraftPropsJson(e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-zinc-900 p-2 font-mono text-zinc-100"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSendModal(false)}
                className="rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void sendTestMessage()}
                className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                Push Message
              </button>
            </div>
          </div>
        </div>
      )}

      {/* .NET SDK Code Snippet Modal */}
      {showDotnetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl rounded-lg border border-zinc-800 bg-zinc-950 p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-semibold text-zinc-100">.NET Azure.Messaging.ServiceBus Example</div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(dotnetSnippet);
                  notify('Copied .NET snippet', 'success');
                }}
                className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-sky-300 hover:bg-zinc-800"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy C#
              </button>
            </div>
            <pre className="overflow-auto rounded border border-zinc-800 bg-zinc-900 p-3 font-mono text-xs text-sky-200">
              {dotnetSnippet}
            </pre>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => setShowDotnetModal(false)}
                className="rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
