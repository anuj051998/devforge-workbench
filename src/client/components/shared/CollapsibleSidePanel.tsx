import { PanelLeftClose, PanelLeftOpen, Pin, PinOff } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

export function CollapsibleSidePanel({
  title,
  widthClass = 'w-64',
  className = '',
  defaultCollapsed = false,
  defaultPinned = false,
  children,
}: {
  title: string;
  widthClass?: string;
  className?: string;
  defaultCollapsed?: boolean;
  defaultPinned?: boolean;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [pinned, setPinned] = useState(defaultPinned);
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (collapsed || pinned) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !asideRef.current) return;
      if (asideRef.current.contains(target)) return;
      if (
        target.closest(
          '[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper]'
        )
      ) {
        return;
      }
      setCollapsed(true);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [collapsed, pinned]);

  if (collapsed) {
    return (
      <aside className="flex h-full w-9 shrink-0 flex-col items-center border-r border-zinc-800 bg-zinc-950 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title={`Expand ${title}`}
          aria-label={`Expand ${title}`}
          className="rounded p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 [html.light_&]:text-slate-600 [html.light_&]:hover:bg-slate-200 [html.light_&]:hover:text-slate-900"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
        <span
          className="mt-4 select-none text-[10px] font-semibold uppercase tracking-widest text-zinc-500 [html.light_&]:text-slate-500"
          style={{ writingMode: 'vertical-rl' }}
        >
          {title}
        </span>
      </aside>
    );
  }

  return (
    <aside
      ref={asideRef}
      className={`flex h-full ${widthClass} shrink-0 flex-col overflow-hidden border-r border-zinc-800 bg-zinc-950 [html.light_&]:border-slate-200 [html.light_&]:bg-white`}
    >
      <div className="flex items-center justify-between gap-1 border-b border-zinc-800/80 px-2.5 py-1.5 [html.light_&]:border-slate-200">
        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500 [html.light_&]:text-slate-600">
          {title}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            title={
              pinned
                ? `Unpin ${title} (auto-collapse when clicking outside)`
                : `Pin ${title} (keep open)`
            }
            aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
            className={`rounded p-0.5 transition ${
              pinned
                ? 'bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600/30 [html.light_&]:bg-indigo-100 [html.light_&]:text-indigo-700'
                : 'text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 [html.light_&]:text-slate-500 [html.light_&]:hover:bg-slate-200 [html.light_&]:hover:text-slate-800'
            }`}
          >
            {pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title={`Collapse ${title}`}
            aria-label={`Collapse ${title}`}
            className="rounded p-0.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200 [html.light_&]:text-slate-500 [html.light_&]:hover:bg-slate-200 [html.light_&]:hover:text-slate-800"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${className}`}>
        {children}
      </div>
    </aside>
  );
}
