import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../components/ToastProvider';

/**
 * Reusable clipboard helper with per-key copied state and optional toast notification.
 */
export function useClipboard(resetAfterMs = 1500) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = useCallback(
    async (text: string, options?: { key?: string; toastMessage?: string }) => {
      await navigator.clipboard?.writeText(text);
      const key = options?.key ?? 'default';
      setCopiedKey(key);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedKey(null), resetAfterMs);
      if (options?.toastMessage) {
        notify(options.toastMessage, 'success');
      }
    },
    [notify, resetAfterMs]
  );

  const isCopied = useCallback((key = 'default') => copiedKey === key, [copiedKey]);

  return { copiedKey, copy, isCopied };
}
