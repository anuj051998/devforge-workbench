import { History, RefreshCw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  clearToolHistory,
  listToolHistory,
  type ToolHistoryItem,
} from '../../api/toolHistoryApi';
import { useToast } from '../ToastProvider';

export function ToolHistoryDrawer({
  tool,
  onSelect,
}: {
  tool: string;
  onSelect?: (item: ToolHistoryItem) => void;
}) {
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ToolHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listToolHistory(tool, 100);
      setItems(list);
    } catch {
      // ignore fetch error
    } finally {
      setLoading(false);
    }
  }, [tool]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const handleClear = async () => {
    await clearToolHistory(tool);
    setItems([]);
    notify(`Cleared ${tool} history`, 'info');
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-50"
      >
        <History className="h-3.5 w-3.5" /> History
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl [html.light_&]:border-slate-200 [html.light_&]:bg-white">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3 [html.light_&]:border-slate-200">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-indigo-400" />
                <span className="text-sm font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                  Persisted History ({items.length})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void load()}
                  className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 [html.light_&]:hover:bg-slate-100"
                  title="Refresh"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleClear()}
                  disabled={items.length === 0}
                  className="rounded p-1.5 text-rose-400 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:hover:bg-slate-100"
                  title="Clear history"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 [html.light_&]:hover:bg-slate-100"
                  title="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {items.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No persisted runs yet. Runs are saved automatically in SQLite until cleared.
                </div>
              ) : (
                items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect?.(item);
                      setOpen(false);
                    }}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 p-2.5 text-left hover:border-indigo-500/50 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50 [html.light_&]:hover:border-indigo-400"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                        {item.summary || item.tool}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                        {new Date(item.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
