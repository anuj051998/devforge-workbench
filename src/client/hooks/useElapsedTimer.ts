import { useEffect, useState } from 'react';

/**
 * Tracks live elapsed milliseconds while `active` is true.
 */
export function useElapsedTimer(active: boolean, intervalMs = 100) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsedMs(0);
      return;
    }
    const start = Date.now();
    setElapsedMs(0);
    const id = setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs]);

  return {
    elapsedMs,
    formattedSeconds: `${(elapsedMs / 1000).toFixed(1)}s`,
  };
}
