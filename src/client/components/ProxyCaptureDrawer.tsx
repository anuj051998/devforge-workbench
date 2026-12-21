import { Play, Radio, Save, Square, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Collection, HttpMethod } from '../../shared/types';
import { api } from '../api';
import { useRealtimeEvent, useRealtimeLiveLease } from '../realtime';
import { HttpMethodBadge } from './shared/HttpMethod';
import { StatusBadge } from './shared/StatusBadge';
import { useToast } from './ToastProvider';

interface ProxyEntrySummary {
  id: string;
  timestamp: string;
  method: HttpMethod;
  url: string;
  status: number;
  durationMs: number;
}

export function ProxyCaptureDrawer({
  folderPath,
  collections,
  onSavedCollection,
  onClose,
}: {
  folderPath: string;
  collections: Collection[];
  onSavedCollection: (col: Collection) => void;
  onClose: () => void;
}) {
  const [running, setRunning] = useState(false);
  const [port, setPort] = useState(8888);
  const [entries, setEntries] = useState<ProxyEntrySummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [targetColId, setTargetColId] = useState(collections[0]?.id ?? '');
  const { notify } = useToast();

  useEffect(() => {
    void api.getProxyStatus().then((s) => {
      setRunning(s.running);
      setPort(s.port);
      setEntries(s.entries);
    });
  }, []);

  useRealtimeLiveLease(running);

  useRealtimeEvent('proxy', (ev) => {
    setEntries((prev) => [ev.entry, ...prev.slice(0, 199)]);
  });

  return (
    <div
      className="fixed inset-y-0 left-16 right-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Radio
              className={`h-4 w-4 ${running ? 'text-emerald-400 animate-pulse' : 'text-zinc-500'}`}
            />
            <span className="text-sm font-semibold text-zinc-100">
              HTTP Proxy Traffic Capture
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/40 px-5 py-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-zinc-400">Proxy Port:</span>
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(Number(e.target.value) || 8888)}
              disabled={running}
              className="w-20 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-zinc-100 disabled:opacity-50"
            />
            {running ? (
              <button
                type="button"
                onClick={async () => {
                  const s = await api.stopProxy();
                  setRunning(s.running);
                  notify('Proxy capture stopped', 'info');
                }}
                className="inline-flex items-center gap-1 rounded bg-rose-600 px-3 py-1 font-medium text-white hover:bg-rose-500"
              >
                <Square className="h-3 w-3 fill-current" /> Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const s = await api.startProxy(port);
                    setRunning(s.running);
                    notify(`Proxy listening on ${s.url}`, 'success');
                  } catch (e) {
                    notify((e as Error).message, false ? 'error' : 'error');
                  }
                }}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-500"
              >
                <Play className="h-3 w-3 fill-current" /> Start Proxy
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={async () => {
              await api.clearProxy();
              setEntries([]);
              setSelectedIds(new Set());
            }}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-300 hover:bg-zinc-800"
          >
            <Trash2 className="h-3 w-3" /> Clear
          </button>
        </div>

        {selectedIds.size > 0 && collections.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-indigo-500/10 px-5 py-2 text-xs">
            <span className="text-indigo-200">{selectedIds.size} selected</span>
            <div className="flex items-center gap-2">
              <select
                value={targetColId}
                onChange={(e) => setTargetColId(e.target.value)}
                className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-200"
              >
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.saveProxyEntries(
                    folderPath,
                    targetColId,
                    Array.from(selectedIds)
                  );
                  onSavedCollection(res.collection);
                  setSelectedIds(new Set());
                  notify(`Saved ${res.added} captured request(s)`, 'success');
                }}
                className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-500"
              >
                <Save className="h-3 w-3" /> Save to Collection
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60 p-3 text-xs">
          {entries.length === 0 ? (
            <div className="p-8 text-center text-zinc-500">
              Start the proxy and configure your browser/app HTTP proxy to{' '}
              <code className="text-zinc-300">http://127.0.0.1:{port}</code> to capture live requests.
            </div>
          ) : (
            entries.map((e) => (
              <label
                key={e.id}
                className="flex cursor-pointer items-center gap-2.5 px-2 py-2 hover:bg-zinc-900/50"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(e.id)}
                  onChange={() =>
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(e.id)) next.delete(e.id);
                      else next.add(e.id);
                      return next;
                    })
                  }
                  className="accent-indigo-500"
                />
                <HttpMethodBadge method={e.method} className="w-12 shrink-0" />
                <span className="min-w-0 flex-1 truncate font-mono text-zinc-200">
                  {e.url}
                </span>
                <StatusBadge status={e.status} />
                <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                  {e.durationMs}ms
                </span>
              </label>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
