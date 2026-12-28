import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function ToolHeader({
  icon: Icon,
  iconClassName = 'text-indigo-400',
  title,
  badges,
  actions,
  className = '',
}: {
  icon: LucideIcon;
  iconClassName?: string;
  title: string;
  badges?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white ${className}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Icon className={`h-4 w-4 shrink-0 ${iconClassName}`} />
        <span className="truncate text-sm font-semibold text-zinc-100 [html.light_&]:text-slate-900">
          {title}
        </span>
        {badges}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5 text-xs">{actions}</div>}
    </div>
  );
}
