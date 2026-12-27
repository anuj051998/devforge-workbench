import { AlertTriangle, ArrowUpRight, HelpCircle, Wrench } from 'lucide-react';
import { useState } from 'react';
import { ALL_KNOWN_ERRORS, diagnoseError } from '../../utils/errorTroubleshooter';

export function ErrorGuideCallout({ error }: { error: string }) {
  const diagnosis = diagnoseError(error);
  const [showAllCatalog, setShowAllCatalog] = useState(false);

  return (
    <div className="border-b border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs [html.light_&]:bg-rose-50">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2 font-mono text-rose-300 [html.light_&]:text-rose-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-all">{error}</span>
        </div>
        <button
          type="button"
          onClick={() => setShowAllCatalog((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1 rounded border border-rose-500/30 bg-zinc-900/60 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 [html.light_&]:bg-white [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100"
        >
          <HelpCircle className="h-3 w-3" />
          {showAllCatalog ? 'Hide Error Guide' : 'All Common Errors'}
        </button>
      </div>

      {diagnosis && (
        <div className="mt-2 rounded-lg border border-amber-500/30 bg-zinc-950/70 p-2.5 text-zinc-200 [html.light_&]:border-amber-300 [html.light_&]:bg-white [html.light_&]:text-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300 [html.light_&]:text-amber-700">
              <Wrench className="h-3.5 w-3.5" />
              <span>Suggested Fix: {diagnosis.title}</span>
            </div>
            {diagnosis.actionHash && diagnosis.actionLabel && (
              <button
                type="button"
                onClick={() => {
                  window.location.hash = diagnosis.actionHash!;
                }}
                className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                {diagnosis.actionLabel}
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] text-zinc-400 [html.light_&]:text-slate-600">
            {diagnosis.reason}
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-zinc-300 [html.light_&]:text-slate-700">
            {diagnosis.fixes.map((fix, i) => (
              <li key={i}>{fix}</li>
            ))}
          </ul>
        </div>
      )}

      {showAllCatalog && (
        <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/90 p-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Common Network, TLS &amp; Certificate Errors
          </div>
          {ALL_KNOWN_ERRORS.map((item) => (
            <div
              key={item.id}
              className="rounded border border-zinc-800/80 bg-zinc-900/50 p-2 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50"
            >
              <div className="text-[11px] font-semibold text-zinc-200 [html.light_&]:text-slate-900">
                {item.title}
              </div>
              <div className="text-[10px] text-zinc-400 [html.light_&]:text-slate-600">
                {item.fixes[0]}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
