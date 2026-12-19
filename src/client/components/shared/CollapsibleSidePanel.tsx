import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { type ReactNode, useState } from 'react';

export function CollapsibleSidePanel({
  title,
  widthClass = 'w-64',
  className = '',
  defaultCollapsed = false,
  children,
}: {
  title: string;
  widthClass?: string;
  className?: string;
  defaultCollapsed?: boolean;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  if (collapsed) {
    return (
      <aside className="flex h-full w-9 shrink-0 flex-col items-center border-r border-zinc-800 bg-zinc-950 py-2.5">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title={`Expand ${title}`}
          aria-label={`Expand ${title}`}
          className="rounded p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
        <span
          className="mt-4 select-none text-[10px] font-semibold uppercase tracking-widest text-zinc-500"
          style={{ writingMode: 'vertical-rl' }}
        >
          {title}
        </span>
      </aside>
    );
  }

  return (
    <aside
      className={`flex h-full ${widthClass} shrink-0 flex-col overflow-hidden border-r border-zinc-800 bg-zinc-950`}
    >
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-2.5 py-1.5">
        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          {title}
        </span>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title={`Collapse ${title}`}
          aria-label={`Collapse ${title}`}
          className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${className}`}>
        {children}
      </div>
    </aside>
  );
}
