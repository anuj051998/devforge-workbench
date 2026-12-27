import { ChevronLeft, ChevronRight } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface ResizableSplitProps {
  left: React.ReactNode;
  right: React.ReactNode;
  defaultRatio?: number;
  minLeftPct?: number;
  maxLeftPct?: number;
  storageKey?: string;
  className?: string;
  leftClassName?: string;
  rightClassName?: string;
  hideLeft?: boolean;
  hideRight?: boolean;
  onToggleLeft?: () => void;
}

function clamp(val: number, min: number, max: number) {
  return Math.min(max, Math.max(min, val));
}

export function ResizableSplit({
  left,
  right,
  defaultRatio = 50,
  minLeftPct = 18,
  maxLeftPct = 82,
  storageKey,
  className = 'flex-1 overflow-hidden',
  leftClassName = '',
  rightClassName = '',
  hideLeft = false,
  hideRight = false,
  onToggleLeft,
}: ResizableSplitProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<number>(() => {
    if (storageKey) {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw !== null) {
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) return clamp(parsed, minLeftPct, maxLeftPct);
        }
      } catch {
        // ignore storage errors
      }
    }
    return clamp(defaultRatio, minLeftPct, maxLeftPct);
  });
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, String(Math.round(ratio * 10) / 10));
    } catch {
      // ignore storage errors
    }
  }, [ratio, storageKey]);

  const startDrag = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    [],
  );

  useEffect(() => {
    if (!dragging) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = ((e.clientX - rect.left) / rect.width) * 100;
      setRatio(clamp(next, minLeftPct, maxLeftPct));
    };

    const onUp = () => {
      setDragging(false);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, minLeftPct, maxLeftPct]);

  const showBoth = !hideLeft && !hideRight;

  return (
    <div ref={containerRef} className={`flex min-h-0 min-w-0 ${className}`}>
      {!hideLeft && (
        <div
          style={showBoth ? { width: `${ratio}%` } : { width: '100%' }}
          className={`flex min-h-0 min-w-0 shrink-0 flex-col overflow-hidden ${leftClassName}`}
        >
          {left}
        </div>
      )}

      {hideLeft && onToggleLeft && (
        <div className="relative flex w-1.5 shrink-0 items-center justify-center border-r border-zinc-800 bg-zinc-900/50 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
          <button
            type="button"
            onClick={onToggleLeft}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="absolute left-0 z-30 flex h-9 w-4 items-center justify-center rounded-r border border-l-0 border-zinc-700 bg-zinc-900 text-zinc-400 shadow hover:bg-indigo-600 hover:text-white [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-600 [html.light_&]:hover:bg-indigo-600 [html.light_&]:hover:text-white"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showBoth && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panels"
          aria-valuenow={Math.round(ratio)}
          aria-valuemin={minLeftPct}
          aria-valuemax={maxLeftPct}
          tabIndex={0}
          onMouseDown={startDrag}
          onDoubleClick={() => setRatio(clamp(defaultRatio, minLeftPct, maxLeftPct))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setRatio((r) => clamp(r - 2, minLeftPct, maxLeftPct));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setRatio((r) => clamp(r + 2, minLeftPct, maxLeftPct));
            }
          }}
          title="Drag to resize panels (double-click to reset)"
          className={`group relative flex w-1.5 shrink-0 cursor-col-resize items-center justify-center transition-colors focus:outline-none ${
            dragging ? 'bg-indigo-500' : 'bg-zinc-800/80 hover:bg-indigo-500/70 [html.light_&]:bg-slate-200'
          }`}
        >
          {onToggleLeft ? (
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={onToggleLeft}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="z-30 flex h-9 w-4 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-zinc-400 shadow hover:bg-indigo-600 hover:text-white [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-600 [html.light_&]:hover:bg-indigo-600 [html.light_&]:hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          ) : (
            <div
              className={`h-8 w-0.5 rounded-full transition-colors ${
                dragging ? 'bg-white' : 'bg-zinc-600 group-hover:bg-white/90'
              }`}
            />
          )}
        </div>
      )}

      {!hideRight && (
        <div className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${rightClassName}`}>
          {right}
        </div>
      )}
    </div>
  );
}
