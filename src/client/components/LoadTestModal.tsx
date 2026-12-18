import { Gauge, Play, X } from 'lucide-react';
import { useState } from 'react';
import type { HttpRequestItem, LoadTestResult } from '../../shared/types';
import { api } from '../api';

export function LoadTestModal({
  request,
  collectionId,
  folderPath,
  onClose,
}: {
  request: HttpRequestItem;
  collectionId?: string;
  folderPath: string;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'count' | 'duration'>('count');
  const [concurrency, setConcurrency] = useState(10);
  const [totalRequests, setTotalRequests] = useState(100);
  const [durationSeconds, setDurationSeconds] = useState(10);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<LoadTestResult | null>(null);
  const [error, setError] = useState('');

  const handleRun = async () => {
    setRunning(true);
    setError('');
    try {
      const res = await api.loadTest({
        request,
        collectionId,
        projectFolderPath: folderPath,
        concurrency,
        totalRequests: mode === 'count' ? totalRequests : undefined,
        durationSeconds: mode === 'duration' ? durationSeconds : undefined,
      });
      setResult(res.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load test failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Load Tester — {request.method} {request.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-4 text-xs">
          <div className="rounded border border-zinc-800 bg-zinc-900/50 px-3 py-2 font-mono text-[11px] text-zinc-300">
            {request.method} {request.url}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Concurrency (VUs)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value) || 1)}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Mode</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'count' | 'duration')}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="count">Fixed Requests</option>
                <option value="duration">Fixed Duration (s)</option>
              </select>
            </label>

            {mode === 'count' ? (
              <label className="flex flex-col gap-1">
                <span className="text-zinc-400">Total Requests (1–10,000)</span>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={totalRequests}
                  onChange={(e) => setTotalRequests(Number(e.target.value) || 1)}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            ) : (
              <label className="flex flex-col gap-1">
                <span className="text-zinc-400">Duration Seconds (1–60)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Number(e.target.value) || 1)}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            )}
          </div>

          <p className="text-[11px] text-zinc-500">
            Tip: Any dynamic mock variables like{' '}
            <code className="text-zinc-300">{'{{$guid}}'}</code> or{' '}
            <code className="text-zinc-300">{'{{$randomEmail}}'}</code> regenerate per
            individual request during the load test.
          </p>

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={running || !request.url.trim()}
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 rounded bg-amber-600 px-4 py-1.5 font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {running ? 'Running Load Test...' : 'Run Load Test'}
            </button>
          </div>

          {result && (
            <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
              <div className="grid grid-cols-4 gap-2">
                <StatCard label="Requests" value={String(result.totalRequests)} />
                <StatCard label="Throughput" value={`${result.rps} req/s`} accent="text-indigo-400" />
                <StatCard label="Succeeded" value={String(result.succeeded)} accent="text-emerald-400" />
                <StatCard
                  label="Failed"
                  value={String(result.failed)}
                  accent={result.failed > 0 ? 'text-rose-400' : 'text-zinc-300'}
                />
              </div>

              <div className="grid grid-cols-6 gap-2">
                <StatCard label="Min" value={`${result.minMs}ms`} />
                <StatCard label="Avg" value={`${result.avgMs}ms`} />
                <StatCard label="p50" value={`${result.p50Ms}ms`} />
                <StatCard label="p95" value={`${result.p95Ms}ms`} accent="text-amber-400" />
                <StatCard label="p99" value={`${result.p99Ms}ms`} accent="text-rose-400" />
                <StatCard label="Max" value={`${result.maxMs}ms`} />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-zinc-400">Status Codes:</span>
                {Object.entries(result.statusCounts).map(([code, count]) => (
                  <span
                    key={code}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-zinc-200"
                  >
                    {code}: {count}
                  </span>
                ))}
              </div>

              {result.sampleErrors.length > 0 && (
                <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2 font-mono text-[11px] text-rose-300">
                  {result.sampleErrors.map((e, i) => (
                    <div key={i}>{e}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  accent = 'text-zinc-100',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-950/70 px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</div>
      <div className={`mt-0.5 font-mono text-sm font-semibold ${accent}`}>{value}</div>
    </div>
  );
}
