import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className = '',
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-800 bg-zinc-900/20 p-6 text-center [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 ${className}`}
    >
      {Icon && <Icon className="h-6 w-6 text-zinc-500 [html.light_&]:text-slate-400" />}
      <div className="text-xs font-medium text-zinc-300 [html.light_&]:text-slate-700">
        {title}
      </div>
      {description && (
        <div className="max-w-sm text-[11px] text-zinc-500 [html.light_&]:text-slate-500">
          {description}
        </div>
      )}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
