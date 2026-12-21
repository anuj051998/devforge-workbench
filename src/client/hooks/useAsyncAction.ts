import { useCallback, useState } from 'react';

/**
 * Wraps async UI actions with consistent `loading` and `error` state management.
 */
export function useAsyncAction() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const clearError = useCallback(() => setError(''), []);

  const run = useCallback(async <T,>(fn: () => Promise<T>, fallbackError = 'Action failed'): Promise<T | undefined> => {
    setLoading(true);
    setError('');
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError);
      return undefined;
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, error, setError, clearError, run };
}
