import { ArrowDownRight, ArrowRight, ArrowUpRight, GitCompare, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ToolHistoryItem } from '../../api/toolHistoryApi';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './ui';

export interface ComparisonMetric {
  label: string;
  baseVal: number;
  targetVal: number;
  unit?: string;
  higherIsBetter?: boolean;
  decimals?: number;
}

export interface RunComparisonModalProps<TReq = unknown, TRes = unknown> {
  open: boolean;
  onClose: () => void;
  title?: string;
  baseline: ToolHistoryItem<TReq, TRes> | null;
  target: ToolHistoryItem<TReq, TRes> | null;
  metrics: ComparisonMetric[];
  children?: ReactNode;
}

function formatNum(val: number, decimals = 0): string {
  if (!Number.isFinite(val)) return '0';
  return decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
}

export function RunComparisonModal<TReq = unknown, TRes = unknown>({
  open,
  onClose,
  title = 'Compare Historical Runs',
  baseline,
  target,
  metrics,
  children,
}: RunComparisonModalProps<TReq, TRes>) {
  if (!baseline || !target) return null;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="flex max-h-[85vh] max-w-4xl flex-col overflow-hidden bg-zinc-950 text-zinc-100 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-900">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <GitCompare className="h-4 w-4 text-indigo-400" />
            {title}
          </DialogTitle>
        </DialogHeader>

        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50">
            <div className="flex items-center justify-between">
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-300 [html.light_&]:bg-slate-200 [html.light_&]:text-slate-700">
                RUN A (BASELINE)
              </span>
              <span className="font-mono text-[10px] text-zinc-500">
                {new Date(baseline.createdAt).toLocaleString()}
              </span>
            </div>
            <div className="mt-1.5 truncate font-semibold">{baseline.summary}</div>
          </div>

          <div className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 p-3 text-xs [html.light_&]:border-indigo-300 [html.light_&]:bg-indigo-50">
            <div className="flex items-center justify-between">
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-300 [html.light_&]:bg-indigo-100 [html.light_&]:text-indigo-700">
                RUN B (TARGET)
              </span>
              <span className="font-mono text-[10px] text-zinc-400 [html.light_&]:text-slate-500">
                {new Date(target.createdAt).toLocaleString()}
              </span>
            </div>
            <div className="mt-1.5 truncate font-semibold">{target.summary}</div>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {metrics.map((m) => {
              const decimals = m.decimals ?? 0;
              const delta = Number((m.targetVal - m.baseVal).toFixed(decimals));
              const pct =
                m.baseVal !== 0
                  ? Number((((m.targetVal - m.baseVal) / Math.abs(m.baseVal)) * 100).toFixed(1))
                  : 0;
              const improved =
                delta === 0
                  ? null
                  : m.higherIsBetter
                    ? delta > 0
                    : delta < 0;
              const badgeColor =
                improved === null
                  ? 'text-zinc-400 bg-zinc-800/70 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600'
                  : improved
                    ? 'text-emerald-400 bg-emerald-500/15 [html.light_&]:bg-emerald-50 [html.light_&]:text-emerald-700'
                    : 'text-rose-400 bg-rose-500/15 [html.light_&]:bg-rose-50 [html.light_&]:text-rose-700';

              return (
                <div
                  key={m.label}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50/70"
                >
                  <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    {m.label}
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5 font-mono">
                    <span className="text-zinc-400 [html.light_&]:text-slate-500">
                      {formatNum(m.baseVal, decimals)}
                      {m.unit ?? ''}
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-zinc-600" />
                    <span className="text-sm font-bold text-zinc-100 [html.light_&]:text-slate-900">
                      {formatNum(m.targetVal, decimals)}
                      {m.unit ?? ''}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${badgeColor}`}
                    >
                      {delta > 0 ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : delta < 0 ? (
                        <ArrowDownRight className="h-3 w-3" />
                      ) : (
                        <Minus className="h-3 w-3" />
                      )}
                      {delta > 0 ? `+${formatNum(delta, decimals)}` : formatNum(delta, decimals)}
                      {m.unit ?? ''}
                    </span>
                    {m.baseVal !== 0 && delta !== 0 && (
                      <span className="font-mono text-[10px] text-zinc-500">
                        ({pct > 0 ? `+${pct}` : pct}%)
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
