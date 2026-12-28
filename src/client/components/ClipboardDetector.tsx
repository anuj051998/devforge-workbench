import { Braces, Bug, Clock, FileCode2, KeyRound, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkbenchTabId } from '../../shared/workbenchTypes';
import { detectClipboardPayload, type DetectedClipboardItem } from './clipboardDetectorUtils';

export function ClipboardDetector({
  onOpenTool,
}: {
  onOpenTool: (tab: WorkbenchTabId, value: string) => void;
}) {
  const [detected, setDetected] = useState<DetectedClipboardItem | null>(null);
  const dismissedRef = useRef<string>('');
  const lastCheckRef = useRef<number>(0);

  const checkClipboard = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (now - lastCheckRef.current < 1500) return;
    lastCheckRef.current = now;

    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({
          name: 'clipboard-read' as PermissionName,
        });
        if (perm.state === 'denied') return;
      }
      const text = await navigator.clipboard.readText();
      if (!text || text === dismissedRef.current) {
        if (!text) setDetected(null);
        return;
      }
      const match = detectClipboardPayload(text);
      setDetected(match);
    } catch {
      // Clipboard read requires focus or permission; fail silently
    }
  }, []);

  useEffect(() => {
    void checkClipboard();
    const onFocus = () => {
      void checkClipboard();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [checkClipboard]);

  if (!detected) return null;

  return (
    <div
      role="region"
      aria-label="Clipboard suggestion"
      className="fixed bottom-4 right-4 z-40 flex max-w-sm items-center gap-2.5 rounded-xl border border-zinc-700/80 bg-zinc-900/95 px-3 py-2 text-xs text-zinc-100 shadow-2xl backdrop-blur-md"
    >
      {detected.kind === 'svg' && detected.svgDataUri ? (
        <img
          src={detected.svgDataUri}
          alt="Clipboard SVG preview"
          className="h-7 w-7 shrink-0 rounded-md border border-zinc-700 bg-zinc-950 object-contain p-0.5"
        />
      ) : detected.kind === 'jwt' ? (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-400">
          <KeyRound className="h-4 w-4" />
        </div>
      ) : detected.kind === 'color' && detected.colorHex ? (
        <div
          className="h-7 w-7 shrink-0 rounded-md border border-zinc-600"
          style={{ backgroundColor: detected.colorHex }}
        />
      ) : detected.kind === 'timestamp' ? (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sky-500/15 text-sky-400">
          <Clock className="h-4 w-4" />
        </div>
      ) : detected.kind === 'stack' ? (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-rose-500/15 text-rose-400">
          <Bug className="h-4 w-4" />
        </div>
      ) : detected.kind === 'curl' ? (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-500/15 text-indigo-400">
          <FileCode2 className="h-4 w-4" />
        </div>
      ) : (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-400">
          <Braces className="h-4 w-4" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 font-medium text-zinc-100">
          <Sparkles className="h-3 w-3 shrink-0 text-indigo-400" />
          <span className="truncate">{detected.label}</span>
        </div>
        <div className="truncate font-mono text-[10px] text-zinc-400">
          {detected.previewText ??
            `${detected.value.slice(0, 48)}${detected.value.length > 48 ? '...' : ''}`}
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          dismissedRef.current = detected.value;
          const item = detected;
          setDetected(null);
          onOpenTool(item.tab, item.value);
        }}
        className="shrink-0 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-indigo-500"
      >
        {detected.actionLabel}
      </button>

      <button
        type="button"
        aria-label="Dismiss clipboard suggestion"
        onClick={() => {
          dismissedRef.current = detected.value;
          setDetected(null);
        }}
        className="shrink-0 rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
