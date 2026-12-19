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
            dragging ? 'bg-indigo-500' : 'bg-zinc-800/80 hover:bg-indigo-500/70'
          }`}
        >
          <div
            className={`h-8 w-0.5 rounded-full transition-colors ${
              dragging ? 'bg-white' : 'bg-zinc-600 group-hover:bg-white/90'
            }`}
          />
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
