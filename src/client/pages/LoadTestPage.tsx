import { Download, Gauge, Play, Square } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type {
  CollectionFolder,
  HttpMethod,
  HttpRequestItem,
  LoadTestResult,
  ProjectData,
} from '../../shared/types';
import { api } from '../api';
import { useToast } from '../components/ToastProvider';
import { useRealtimeEvent } from '../realtime';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function flattenRequests(
  project: ProjectData
): Array<{ label: string; collectionId: string; request: HttpRequestItem }> {
  const out: Array<{ label: string; collectionId: string; request: HttpRequestItem }> = [];
  const walkFolder = (colName: string, colId: string, folder: CollectionFolder) => {
    for (const r of folder.requests) {
      out.push({ label: `${colName} / ${folder.name} / ${r.name}`, collectionId: colId, request: r });
    }
    for (const sub of folder.folders) walkFolder(`${colName} / ${folder.name}`, colId, sub);
  };
  for (const col of project.collections) {
    for (const r of col.requests) {
      out.push({ label: `${col.name} / ${r.name}`, collectionId: col.id, request: r });
    }
    for (const f of col.folders) walkFolder(col.name, col.id, f);
  }
  return out;
}

export function LoadTestPage({ project }: { project: ProjectData }) {
  const [reqFilter, setReqFilter] = useState('');
  const savedRequests = useMemo(() => {
    const all = flattenRequests(project);
    const q = reqFilter.trim().toLowerCase();
    return q ? all.filter((r) => r.label.toLowerCase().includes(q)) : all;
  }, [project, reqFilter]);
  const [selectedIdx, setSelectedIdx] = useState<string>('custom');
  const [method, setMethod] = useState<HttpMethod>('GET');
  const [url, setUrl] = useState('https://httpbin.org/get?id={{$guid}}');
  const [concurrency, setConcurrency] = useState(10);
  const [mode, setMode] = useState<'count' | 'duration'>('count');
  const [totalRequests, setTotalRequests] = useState(100);
  const [durationSeconds, setDurationSeconds] = useState(10);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<LoadTestResult | null>(null);
  const [liveTick, setLiveTick] = useState<{
    completed: number;
    total: number;
    succeeded: number;
    failed: number;
    elapsedMs: number;
    rps: number;
    avgMs: number;
    p95Ms: number;
    statusCounts: Record<string, number>;
  } | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const { notify } = useToast();

  useRealtimeEvent('loadtest', (ev) => {
    if (ev.runId !== activeRunIdRef.current) return;
    if (ev.phase === 'start' || ev.phase === 'tick') {
      setLiveTick({
        completed: ev.completed,
        total: ev.total,
        succeeded: ev.succeeded,
        failed: ev.failed,
        elapsedMs: ev.elapsedMs,
        rps: ev.rps,
        avgMs: ev.avgMs,
        p95Ms: ev.p95Ms,
        statusCounts: ev.statusCounts,
      });
    } else if (ev.phase === 'done' && ev.result) {
      setResult(ev.result);
      setLiveTick(null);
    }
  });

  const chosen =
    selectedIdx !== 'custom' ? savedRequests[Number(selectedIdx)] : undefined;

  const handleRun = async () => {
    const req: HttpRequestItem = chosen
      ? chosen.request
      : {
          id: 'adhoc-lt',
          kind: 'http',
          name: 'Ad-hoc Load Test',
          method,
          url,
          params: [],
          pathParams: [],
          headers: [],
          auth: { type: 'none' },
          body: { mode: 'none' },
        };

    if (!req.url.trim()) return;
    const runId = crypto.randomUUID();
    activeRunIdRef.current = runId;
    setRunning(true);
    setLiveTick(null);
    setResult(null);
    try {
      const res = await api.loadTest({
        request: req,
        collectionId: chosen?.collectionId,
        projectFolderPath: project.folderPath,
        concurrency,
        totalRequests: mode === 'count' ? totalRequests : undefined,
        durationSeconds: mode === 'duration' ? durationSeconds : undefined,
        runId,
      });
      setResult(res.result);
      notify(`Load test finished: ${res.result.rps} req/s`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load test failed', 'error');
    } finally {
      activeRunIdRef.current = null;
      setLiveTick(null);
      setRunning(false);
    }
  };

  const handleStop = async () => {
    if (!activeRunIdRef.current) return;
    await api.stopLoadTest(activeRunIdRef.current);
    notify('Stopping load test...', 'info');
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(u);
  };

  const exportCsv = () => {
    if (!result) return;
    const rows = [
      'Metric,Value',
      `Total Requests,${result.totalRequests}`,
      `Succeeded,${result.succeeded}`,
      `Failed,${result.failed}`,
      `RPS,${result.rps}`,
      `Min(ms),${result.minMs}`,
      `Avg(ms),${result.avgMs}`,
      `p50(ms),${result.p50Ms}`,
      `p95(ms),${result.p95Ms}`,
      `p99(ms),${result.p99Ms}`,
      `Max(ms),${result.maxMs}`,
      `TotalBytes,${result.totalBytes}`,
    ];
    downloadFile('load-test.csv', rows.join('\n'), 'text/csv');
    notify('Exported Load Test CSV', 'success');
  };

  const errorRate =
    result && result.totalRequests > 0
      ? ((result.failed / result.totalRequests) * 100).toFixed(1)
      : '0.0';

  const maxBucket = Math.max(
    1,
    ...(result?.latencyBuckets?.map((b) => b.count) ?? [1])
  );
  const maxTimeline = Math.max(1, ...(result?.latencyTimeline ?? [1]));

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-950 p-6 text-xs">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2">
            <Gauge className="h-5 w-5 text-amber-400" />
            <div>
              <h1 className="text-lg font-bold text-zinc-100">HTTP Load Tester</h1>
              <p className="text-zinc-500">
                Benchmark any saved collection request or custom endpoint with dynamic per-request mock values.
              </p>
            </div>
          </div>
          {result && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <label className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Target Request</span>
              <input
                type="text"
                value={reqFilter}
                onChange={(e) => setReqFilter(e.target.value)}
                placeholder="Filter saved requests..."
                className="w-48 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-200"
              />
            </div>
            <select
              value={selectedIdx}
              onChange={(e) => setSelectedIdx(e.target.value)}
              className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="custom">Custom URL / Ad-hoc Request</option>
              {savedRequests.map((item, idx) => (
                <option key={item.request.id} value={String(idx)}>
                  [{item.request.method}] {item.label}
                </option>
              ))}
            </select>
          </label>

          {selectedIdx === 'custom' && (
            <div className="flex gap-2">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-2 font-mono font-bold text-zinc-100"
              >
                {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Concurrency (1–100)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value) || 1)}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Mode</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'count' | 'duration')}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
              >
                <option value="count">Fixed Request Count</option>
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
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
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
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2">
            {running ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 rounded bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop Load Test
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRun}
                className="inline-flex items-center gap-1.5 rounded bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-500"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Run Load Test
              </button>
            )}
          </div>
        </div>

        {running && liveTick && (
          <div className="flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-amber-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
                Live Load Test Stream
              </div>
              <span className="font-mono text-[11px] text-zinc-400">
                {liveTick.completed}
                {liveTick.total > 0 ? ` / ${liveTick.total}` : ''} requests ·{' '}
                {(liveTick.elapsedMs / 1000).toFixed(1)}s
              </span>
            </div>
            {liveTick.total > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                <div
                  className="h-full bg-amber-500 transition-all duration-150"
                  style={{
                    width: `${Math.min(100, Math.round((liveTick.completed / liveTick.total) * 100))}%`,
                  }}
                />
              </div>
            )}
            <div className="grid grid-cols-5 gap-3">
              <Metric label="Completed" value={String(liveTick.completed)} />
              <Metric label="Live RPS" value={`${liveTick.rps}/s`} accent="text-sky-400" />
              <Metric label="Avg Latency" value={`${liveTick.avgMs} ms`} />
              <Metric label="p95 Latency" value={`${liveTick.p95Ms} ms`} accent="text-amber-400" />
              <Metric
                label="Errors"
                value={String(liveTick.failed)}
                accent={liveTick.failed > 0 ? 'text-rose-400' : 'text-emerald-400'}
              />
            </div>
          </div>
        )}

        {result && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-6 gap-3">
              <Metric label="Total Requests" value={String(result.totalRequests)} />
              <Metric label="Throughput" value={`${result.rps} req/s`} accent="text-indigo-400" />
              <Metric label="Succeeded" value={String(result.succeeded)} accent="text-emerald-400" />
              <Metric
                label="Error Rate"
                value={`${errorRate}%`}
                accent={result.failed > 0 ? 'text-rose-400' : 'text-emerald-400'}
              />
              <Metric label="p95 Latency" value={`${result.p95Ms}ms`} accent="text-amber-400" />
              <Metric label="Data Total" value={formatBytes(result.totalBytes)} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Latency Distribution Histogram */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <h2 className="mb-3 font-semibold text-zinc-200">
                  Response Time Distribution
                </h2>
                <div className="flex flex-col gap-2">
                  {(result.latencyBuckets ?? []).map((b) => {
                    const pct = Math.max(
                      b.count > 0 ? 4 : 0,
                      Math.round((b.count / maxBucket) * 100)
                    );
                    return (
                      <div key={b.label} className="flex items-center gap-2">
                        <span className="w-20 shrink-0 font-mono text-[11px] text-zinc-400">
                          {b.label}
                        </span>
                        <div className="h-4 flex-1 overflow-hidden rounded bg-zinc-900/80">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded bg-indigo-500"
                          />
                        </div>
                        <span className="w-10 shrink-0 text-right font-mono text-zinc-300">
                          {b.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Latency Percentiles Bar Chart */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <h2 className="mb-3 font-semibold text-zinc-200">
                  Latency Percentiles
                </h2>
                <div className="flex flex-col gap-2">
                  {(
                    [
                      ['Min', result.minMs, 'bg-emerald-500'],
                      ['Avg', result.avgMs, 'bg-sky-500'],
                      ['p50', result.p50Ms, 'bg-indigo-500'],
                      ['p95', result.p95Ms, 'bg-amber-500'],
                      ['p99', result.p99Ms, 'bg-rose-500'],
                      ['Max', result.maxMs, 'bg-rose-600'],
                    ] as const
                  ).map(([lbl, ms, color]) => {
                    const pct = Math.max(
                      ms > 0 ? 4 : 0,
                      Math.round((ms / Math.max(1, result.maxMs)) * 100)
                    );
                    return (
                      <div key={lbl} className="flex items-center gap-2">
                        <span className="w-10 shrink-0 font-mono text-[11px] text-zinc-400">
                          {lbl}
                        </span>
                        <div className="h-4 flex-1 overflow-hidden rounded bg-zinc-900/80">
                          <div style={{ width: `${pct}%` }} className={`h-full rounded ${color}`} />
                        </div>
                        <span className="w-16 shrink-0 text-right font-mono text-zinc-200">
                          {ms} ms
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Latency Timeline Sparkline */}
            {result.latencyTimeline && result.latencyTimeline.length > 0 && (
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <h2 className="mb-3 font-semibold text-zinc-200">
                  Latency Over Run (Sampled Requests)
                </h2>
                <div className="flex h-24 items-end gap-1 rounded border border-zinc-800/80 bg-zinc-950/60 p-2">
                  {result.latencyTimeline.map((ms, i) => {
                    const hPct = Math.max(6, Math.round((ms / maxTimeline) * 100));
                    return (
                      <div
                        key={i}
                        style={{ height: `${hPct}%` }}
                        title={`${ms} ms`}
                        className={`flex-1 rounded-t ${
                          ms > result.p95Ms ? 'bg-amber-500' : 'bg-indigo-500'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/30 px-4 py-2.5">
              <span className="text-zinc-400">Status Codes:</span>
              {Object.entries(result.statusCounts).map(([code, cnt]) => (
                <span
                  key={code}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-zinc-200"
                >
                  {code}: {cnt}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  accent = 'text-zinc-100',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-950/70 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</div>
      <div className={`mt-0.5 font-mono text-sm font-semibold ${accent}`}>{value}</div>
    </div>
  );
}
