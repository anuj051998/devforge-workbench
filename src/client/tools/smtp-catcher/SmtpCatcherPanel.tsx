import { Mail, Play, RefreshCw, Search, Send, Square, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';

interface SmtpEmail {
  id: string;
  from: string;
  to: string[];
  subject: string;
  headers: Record<string, string>;
  textBody: string;
  htmlBody: string;
  raw: string;
  sizeBytes: number;
  receivedAt: string;
}

export function SmtpCatcherPanel() {
  const { notify } = useToast();
  const [port, setPort] = useState(1025);
  const [status, setStatus] = useState<{ running: boolean; port: number; startedAt: string | null }>({
    running: false,
    port: 1025,
    startedAt: null,
  });
  const [emails, setEmails] = useState<SmtpEmail[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<'html' | 'text' | 'headers' | 'raw'>('html');
  const [filterText, setFilterText] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [sRes, eRes] = await Promise.all([
        fetch('/api/smtp/status'),
        fetch('/api/smtp/emails'),
      ]);
      if (sRes.ok) setStatus(await sRes.json());
      if (eRes.ok) {
        const data = (await eRes.json()) as { emails?: SmtpEmail[] };
        setEmails(data.emails ?? []);
      }
    } catch {
      // ignore poll errors
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!status.running) return;
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [status.running, refresh]);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return emails;
    return emails.filter(
      (e) =>
        e.subject.toLowerCase().includes(q) ||
        e.from.toLowerCase().includes(q) ||
        e.to.join(',').toLowerCase().includes(q) ||
        e.textBody.toLowerCase().includes(q) ||
        e.htmlBody.toLowerCase().includes(q)
    );
  }, [emails, filterText]);

  const selected = useMemo(
    () => filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId]
  );

  const handleStartStop = async () => {
    try {
      const url = status.running ? '/api/smtp/stop' : '/api/smtp/start';
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        notify(err.error || 'SMTP action failed', 'error');
        return;
      }
      setStatus(await res.json());
      notify(status.running ? 'SMTP Catcher stopped' : `SMTP Catcher listening on 127.0.0.1:${port}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'SMTP error', 'error');
    }
  };

  const handleTestSend = async () => {
    const res = await fetch('/api/smtp/test-send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      notify('Captured test email in SQLite', 'success');
      await refresh();
    }
  };

  const handleClear = async () => {
    await fetch('/api/smtp/emails', { method: 'DELETE' });
    setEmails([]);
    setSelectedId(null);
    notify('Cleared captured emails', 'info');
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            SMTP / Email Catcher
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              status.running
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-zinc-800 text-zinc-400 [html.light_&]:bg-slate-200 [html.light_&]:text-slate-600'
            }`}
          >
            {status.running ? `Listening :${status.port}` : 'Stopped'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-zinc-400 [html.light_&]:text-slate-600">
            <span>Port</span>
            <input
              type="number"
              value={port}
              disabled={status.running}
              onChange={(e) => setPort(Number(e.target.value) || 1025)}
              className="w-20 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 disabled:opacity-50 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
            />
          </label>
          <button
            type="button"
            onClick={() => void handleStartStop()}
            className={`flex items-center gap-1 rounded px-3 py-1.5 text-xs font-medium text-white ${
              status.running
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            {status.running ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {status.running ? 'Stop' : 'Start Server'}
          </button>
          <button
            type="button"
            onClick={() => void handleTestSend()}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <Send className="h-3.5 w-3.5" /> Test Email
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleClear()}
            disabled={emails.length === 0}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-rose-600"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-smtp-catcher"
        left={
          <div className="flex h-full flex-col overflow-hidden">
            <div className="border-b border-zinc-800 p-2 [html.light_&]:border-slate-200">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Search subject, sender, recipient, body..."
                  className="w-full rounded border border-zinc-800 bg-zinc-900 py-1 pl-8 pr-2 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No captured emails yet. Connect your app to <code className="font-mono">127.0.0.1:{port}</code> or click Test Email.
                </div>
              ) : (
                filtered.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => setSelectedId(e.id)}
                    className={`w-full border-b border-zinc-900 px-3 py-2.5 text-left transition-colors [html.light_&]:border-slate-200 ${
                      selected?.id === e.id
                        ? 'bg-indigo-600/15 [html.light_&]:bg-indigo-50'
                        : 'hover:bg-zinc-900/60 [html.light_&]:hover:bg-slate-100'
                    }`}
                  >
                    <div className="truncate text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                      {e.subject}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-zinc-400 [html.light_&]:text-slate-500">
                      <span className="truncate">{e.from} → {e.to.join(', ')}</span>
                      <span className="shrink-0 font-mono text-[10px]">
                        {new Date(e.receivedAt).toLocaleTimeString()}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        }
        right={
          selected ? (
            <div className="flex h-full flex-col overflow-hidden p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2 [html.light_&]:border-slate-200">
                <div>
                  <div className="text-sm font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                    {selected.subject}
                  </div>
                  <div className="text-xs text-zinc-400 [html.light_&]:text-slate-600">
                    From: <span className="font-mono">{selected.from}</span> | To:{' '}
                    <span className="font-mono">{selected.to.join(', ')}</span>
                  </div>
                </div>
                <div className="flex gap-1 text-xs">
                  {(['html', 'text', 'headers', 'raw'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setViewTab(tab)}
                      className={`rounded px-2.5 py-1 uppercase ${
                        viewTab === tab
                          ? 'bg-indigo-600 text-white'
                          : 'bg-zinc-900 text-zinc-400 [html.light_&]:bg-slate-200 [html.light_&]:text-slate-700'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex-1 overflow-auto rounded border border-zinc-800 bg-zinc-900/40 p-3 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
                {viewTab === 'html' ? (
                  selected.htmlBody ? (
                    <iframe
                      title="Email HTML Preview"
                      sandbox=""
                      srcDoc={selected.htmlBody}
                      className="h-full min-h-[300px] w-full rounded bg-white"
                    />
                  ) : (
                    <pre className="whitespace-pre-wrap font-mono text-xs text-zinc-300 [html.light_&]:text-slate-800">
                      {selected.textBody || '(empty)'}
                    </pre>
                  )
                ) : viewTab === 'text' ? (
                  <pre className="whitespace-pre-wrap font-mono text-xs text-zinc-300 [html.light_&]:text-slate-800">
                    {selected.textBody || '(no plain text body)'}
                  </pre>
                ) : viewTab === 'headers' ? (
                  <pre className="font-mono text-xs text-emerald-300 [html.light_&]:text-emerald-800">
                    {JSON.stringify(selected.headers, null, 2)}
                  </pre>
                ) : (
                  <pre className="whitespace-pre-wrap font-mono text-xs text-zinc-300 [html.light_&]:text-slate-800">
                    {selected.raw}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Select an email to inspect its contents
            </div>
          )
        }
      />
    </div>
  );
}
