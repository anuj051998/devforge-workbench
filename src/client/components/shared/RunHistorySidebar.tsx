import {
  CheckSquare,
  GitCompare,
  History,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  clearToolHistory,
  deleteToolHistoryItem,
  listToolHistory,
  type ToolHistoryItem,
} from '../../api/toolHistoryApi';
import { useToast } from '../ToastProvider';
import { CollapsibleSidePanel } from './CollapsibleSidePanel';
import { LoadingSpinner } from './LoadingSpinner';
import { Button, Input, ScrollArea } from './ui';

export interface RunHistorySidebarProps<TReq = unknown, TRes = unknown> {
  tool: string;
  title?: string;
  widthClass?: string;
  refreshKey?: number | string;
  activeId?: string | null;
  emptyText?: string;
  onSelectRun?: (item: ToolHistoryItem<TReq, TRes>) => void;
  onCompareRuns?: (
    baseline: ToolHistoryItem<TReq, TRes>,
    target: ToolHistoryItem<TReq, TRes>
  ) => void;
  renderMeta?: (item: ToolHistoryItem<TReq, TRes>) => ReactNode;
  filterFn?: (item: ToolHistoryItem<TReq, TRes>) => boolean;
}

export function RunHistorySidebar<TReq = unknown, TRes = unknown>({
  tool,
  title = 'Run History',
  widthClass = 'w-72',
  refreshKey = 0,
  activeId,
  emptyText = 'No persisted runs yet. Runs are saved in SQLite automatically.',
  onSelectRun,
  onCompareRuns,
  renderMeta,
  filterFn,
}: RunHistorySidebarProps<TReq, TRes>) {
  const { notify } = useToast();
  const [items, setItems] = useState<ToolHistoryItem<TReq, TRes>[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [compareMode, setCompareMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listToolHistory<TReq, TRes>(tool, 200);
      setItems(list);
    } catch {
      // ignore offline/initial fetch errors
    } finally {
      setLoading(false);
    }
  }, [tool]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filterFn && !filterFn(item)) return false;
      if (!q) return true;
      return (
        item.summary.toLowerCase().includes(q) ||
        new Date(item.createdAt).toLocaleString().toLowerCase().includes(q)
      );
    });
  }, [items, search, filterFn]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleCompare = () => {
    if (selectedIds.length !== 2 || !onCompareRuns) return;
    const first = items.find((i) => i.id === selectedIds[0]);
    const second = items.find((i) => i.id === selectedIds[1]);
    if (!first || !second) return;
    // Older run is baseline (A), newer run is target (B)
    const [baseline, target] =
      new Date(first.createdAt).getTime() <= new Date(second.createdAt).getTime()
        ? [first, second]
        : [second, first];
    onCompareRuns(baseline, target);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteToolHistoryItem(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      setSelectedIds((prev) => prev.filter((x) => x !== id));
    } catch {
      notify('Failed to delete run', 'error');
    }
  };

  const handleClear = async () => {
    try {
      await clearToolHistory(tool);
      setItems([]);
      setSelectedIds([]);
      setCompareMode(false);
      notify(`Cleared ${title.toLowerCase()}`, 'info');
    } catch {
      notify('Failed to clear history', 'error');
    }
  };

  return (
    <CollapsibleSidePanel title={title} widthClass={widthClass}>
      <div className="space-y-2 border-b border-zinc-800 p-2.5 text-xs [html.light_&]:border-slate-200">
        <div className="flex items-center gap-1.5">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter runs..."
            className="h-7 text-[11px]"
          />
          <button
            type="button"
            onClick={() => void load()}
            className="shrink-0 rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-600 [html.light_&]:hover:bg-slate-100"
            title="Refresh history"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void handleClear()}
            disabled={items.length === 0}
            className="shrink-0 rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 disabled:opacity-40 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-600 [html.light_&]:hover:bg-slate-100"
            title="Clear all history"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {onCompareRuns && (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={compareMode ? 'primary' : 'secondary'}
              className="h-7 flex-1 text-[11px]"
              disabled={visibleItems.length < 2 && !compareMode}
              onClick={() => {
                if (compareMode) {
                  setCompareMode(false);
                  setSelectedIds([]);
                } else {
                  setCompareMode(true);
                  setSelectedIds([]);
                }
              }}
            >
              <GitCompare className="h-3.5 w-3.5" />
              {compareMode ? 'Exit Compare' : 'Compare 2 Runs'}
            </Button>
            {compareMode && (
              <Button
                size="sm"
                variant="primary"
                className="h-7 text-[11px]"
                disabled={selectedIds.length !== 2}
                onClick={handleCompare}
              >
                Compare ({selectedIds.length}/2)
              </Button>
            )}
          </div>
        )}
      </div>

      <ScrollArea className="flex-1 p-2">
        {loading && items.length === 0 ? (
          <LoadingSpinner label="Loading runs..." />
        ) : visibleItems.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-4 text-center text-xs text-zinc-500 [html.light_&]:text-slate-500">
            <History className="h-5 w-5 opacity-40" />
            <span>{emptyText}</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {visibleItems.map((item) => {
              const selIdx = selectedIds.indexOf(item.id);
              const isSelectedForCompare = selIdx !== -1;
              const isActive = activeId === item.id;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (compareMode) {
                      toggleSelect(item.id);
                    } else {
                      onSelectRun?.(item);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (compareMode) toggleSelect(item.id);
                      else onSelectRun?.(item);
                    }
                  }}
                  className={`group flex cursor-pointer items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                    isSelectedForCompare
                      ? 'border-indigo-500/70 bg-indigo-500/15 text-zinc-100 [html.light_&]:border-indigo-500 [html.light_&]:bg-indigo-50 [html.light_&]:text-slate-900'
                      : isActive
                        ? 'border-indigo-500/60 bg-indigo-500/10 text-zinc-100 [html.light_&]:border-indigo-400 [html.light_&]:bg-indigo-50/70 [html.light_&]:text-slate-900'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    {compareMode && (
                      <span className="mt-0.5 shrink-0 text-indigo-400">
                        {isSelectedForCompare ? (
                          <CheckSquare className="h-3.5 w-3.5" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-zinc-500" />
                        )}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {item.summary || item.tool}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-zinc-500 [html.light_&]:text-slate-500">
                        <span>{new Date(item.createdAt).toLocaleString()}</span>
                        {renderMeta?.(item)}
                      </div>
                    </div>
                  </div>
                  {!compareMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDelete(item.id);
                      }}
                      className="rounded p-1 text-zinc-500 opacity-0 transition-opacity hover:bg-zinc-800 hover:text-rose-400 group-hover:opacity-100 [html.light_&]:hover:bg-slate-100"
                      title="Delete run"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </CollapsibleSidePanel>
  );
}
