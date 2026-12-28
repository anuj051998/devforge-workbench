import { Download, Gauge, Play, ShieldAlert, Square, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CollectionFolder,
  HttpMethod,
  HttpRequestItem,
  LoadTestResult,
  ProjectData,
} from '../../../shared/types';
import { api } from '../../api';
import { recordToolHistory, type ToolHistoryItem } from '../../api/toolHistoryApi';
import {
  BarMetricChart,
  LatencyLineChart,
  StatusDoughnutChart,
} from '../../components/shared/Charts';
import { ResizableSplit } from '../../components/ResizableSplit';
import { RichJsonViewer } from '../../components/RichJsonViewer';
import { RunComparisonModal } from '../../components/shared/RunComparisonModal';
import { RunHistorySidebar } from '../../components/shared/RunHistorySidebar';
import { exportReportAsPdf } from '../../utils/pdfExport';
import { useToast } from '../../components/ToastProvider';
import { useRealtimeEvent, useRealtimeLiveLease } from '../../realtime';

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

export function LoadTestPage({
  project,
  seed,
}: {
  project: ProjectData;
  seed?: { request: HttpRequestItem; collectionId?: string; key: number } | null;
}) {
  const [reqFilter, setReqFilter] = useState('');
  const savedRequests = useMemo(() => {
    const all = flattenRequests(project);
    const q = reqFilter.trim().toLowerCase();
    return q ? all.filter((r) => r.label.toLowerCase().includes(q)) : all;
  }, [project, reqFilter]);
  const [seededReq, setSeededReq] = useState<{
    request: HttpRequestItem;
    collectionId?: string;
  } | null>(() => (seed ? { request: seed.request, collectionId: seed.collectionId } : null));
  const [selectedIdx, setSelectedIdx] = useState<string>(seed ? 'seeded' : 'custom');
  const [method, setMethod] = useState<HttpMethod>(seed?.request.method ?? 'GET');
  const [url, setUrl] = useState(
    seed?.request.url ?? 'https://httpbin.org/get?id={{$guid}}'
  );

  useEffect(() => {
    if (!seed) return;
    setSeededReq({ request: seed.request, collectionId: seed.collectionId });
    setSelectedIdx('seeded');
    setMethod(seed.request.method);
    setUrl(seed.request.url);
    setResult(null);
  }, [seed?.key]);
  const [concurrency, setConcurrency] = useState(10);
  const [mode, setMode] = useState<'count' | 'duration'>('count');
  const [totalRequests, setTotalRequests] = useState(100);
  const [durationSeconds, setDurationSeconds] = useState(10);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<LoadTestResult | null>(null);
  const [selectedCallIdx, setSelectedCallIdx] = useState<number>(0);
  const [raceResult, setRaceResult] = useState<{
    total: number;
    durationMs: number;
    statusCounts: Record<string, number>;
    uniqueBodiesCount: number;
    multipleSuccesses: boolean;
    results: Array<{ index: number; status: number; durationMs: number; bodySnippet: string }>;
  } | null>(null);
  const [fuzzProbes, setFuzzProbes] = useState<
    Array<{
      name: string;
      category: string;
      status: number;
      durationMs: number;
      severity: 'ok' | 'warn' | 'critical';
      finding: string;
    }> | null
  >(null);
  const [probing, setProbing] = useState(false);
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
  const lastPersistedRunRef = useRef<string | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const { notify } = useToast();
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [compareRuns, setCompareRuns] = useState<{
    baseline: ToolHistoryItem<{ method: HttpMethod; url: string; concurrency: number }, LoadTestResult>;
    target: ToolHistoryItem<{ method: HttpMethod; url: string; concurrency: number }, LoadTestResult>;
  } | null>(null);

  const persistLoadRun = (
    res: LoadTestResult,
    reqMeta: { method: HttpMethod; url: string; concurrency: number },
    runKey?: string
  ) => {
    if (runKey && lastPersistedRunRef.current === runKey) return;
    if (runKey) lastPersistedRunRef.current = runKey;
    const summary = `${reqMeta.method} ${reqMeta.url} · ${res.rps} req/s · p95 ${res.p95Ms}ms`;
    void recordToolHistory('load-test', summary, reqMeta, res)
      .then((saved) => {
        setActiveHistoryId(saved.id);
        setHistoryRefreshKey((k) => k + 1);
      })
      .catch(() => {
        // ignore persistence error
      });
  };

  useRealtimeLiveLease(running);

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
      persistLoadRun(ev.result, { method, url, concurrency }, ev.runId);
    }
  });

  const chosen =
    selectedIdx === 'seeded' && seededReq
      ? seededReq
      : selectedIdx !== 'custom' && selectedIdx !== 'seeded'
        ? savedRequests[Number(selectedIdx)]
        : undefined;

  const handleRun = async () => {
    const req: HttpRequestItem = chosen
      ? { ...chosen.request, method, url }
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
      persistLoadRun(res.result, { method: req.method, url: req.url, concurrency }, runId);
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
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-xs">
      <RunHistorySidebar<{ method: HttpMethod; url: string; concurrency: number }, LoadTestResult>
        tool="load-test"
        title="Load Test History"
        widthClass="w-72"
        refreshKey={historyRefreshKey}
        activeId={activeHistoryId}
        onSelectRun={(item) => {
          if (!item.response) return;
          setActiveHistoryId(item.id);
          setResult(item.response);
          if (item.request?.method) setMethod(item.request.method);
          if (item.request?.url) setUrl(item.request.url);
          if (item.request?.concurrency) setConcurrency(item.request.concurrency);
          notify(`Loaded run: ${item.summary}`, 'info');
        }}
        onCompareRuns={(baseline, target) => setCompareRuns({ baseline, target })}
        renderMeta={(item) =>
          item.response ? (
            <span className={item.response.failed === 0 ? 'text-emerald-400' : 'text-amber-400'}>
              {item.response.totalRequests} reqs
            </span>
          ) : null
        }
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
        <div className="flex w-full flex-col gap-5">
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
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportAsPdf({
                    title: 'HTTP Load Test Report',
                    subtitle: `${method} ${url}`,
                    containerEl: reportRef.current,
                    metrics: [
                      { label: 'Total Requests', value: String(result.totalRequests) },
                      { label: 'Throughput', value: `${result.rps} req/s` },
                      { label: 'Succeeded', value: String(result.succeeded) },
                      { label: 'Error Rate', value: `${errorRate}%` },
                      { label: 'p95 Latency', value: `${result.p95Ms} ms` },
                      { label: 'Data Total', value: formatBytes(result.totalBytes) },
                    ],
                    tables: [
                      {
                        title: 'Latency Percentiles',
                        headers: ['Min', 'Avg', 'p50', 'p95', 'p99', 'Max'],
                        rows: [
                          [
                            `${result.minMs} ms`,
                            `${result.avgMs} ms`,
                            `${result.p50Ms} ms`,
                            `${result.p95Ms} ms`,
                            `${result.p99Ms} ms`,
                            `${result.maxMs} ms`,
                          ],
                        ],
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </button>
            </div>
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
              onChange={(e) => {
                const v = e.target.value;
                setSelectedIdx(v);
                if (v === 'seeded' && seededReq) {
                  setMethod(seededReq.request.method);
                  setUrl(seededReq.request.url);
                } else if (v !== 'custom') {
                  const picked = savedRequests[Number(v)];
                  if (picked) {
                    setMethod(picked.request.method);
                    setUrl(picked.request.url);
                  }
                }
              }}
              className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
            >
              {seededReq && (
                <option value="seeded">
                  [HTTP Tab] [{seededReq.request.method}] {seededReq.request.name || seededReq.request.url}
                </option>
              )}
              <option value="custom">Custom URL / Ad-hoc Request</option>
              {savedRequests.map((item, idx) => (
                <option key={item.request.id} value={String(idx)}>
                  [{item.request.method}] {item.label}
                </option>
              ))}
            </select>
          </label>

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

          {chosen && (
            <div className="flex flex-wrap items-center gap-2 rounded border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-[11px] text-indigo-200">
              <span className="font-semibold">Loaded Request Config:</span>
              <span>Headers: {chosen.request.headers.filter((h) => h.enabled).length}</span>
              <span>•</span>
              <span>Params: {chosen.request.params.filter((p) => p.enabled).length}</span>
              <span>•</span>
              <span>Auth: {chosen.request.auth.type}</span>
              <span>•</span>
              <span>Body: {chosen.request.body.mode}</span>
              {(chosen.request.preRequestScript || chosen.request.postResponseScript) && (
                <>
                  <span>•</span>
                  <span>Scripts enabled</span>
                </>
              )}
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

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={running || probing}
              onClick={async () => {
                const req: HttpRequestItem = chosen
                  ? { ...chosen.request, method, url }
                  : {
                      id: 'adhoc-race',
                      kind: 'http',
                      name: 'Race Probe',
                      method,
                      url,
                      params: [],
                      pathParams: [],
                      headers: [],
                      auth: { type: 'none' },
                      body: { mode: 'none' },
                    };
                if (!req.url.trim()) return;
                setProbing(true);
                try {
                  const res = await api.runRaceBarrier({
                    projectFolderPath: project.folderPath,
                    collectionId: chosen?.collectionId,
                    request: req,
                    concurrency: Math.min(50, Math.max(2, concurrency)),
                  });
                  setRaceResult(res);
                  notify(`Race barrier finished (${res.total} simultaneous calls)`, 'info');
                } catch (err) {
                  notify((err as Error).message, 'error');
                } finally {
                  setProbing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded border border-sky-500/40 bg-sky-500/10 px-3 py-2 font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
              title="Fire N requests at the exact same millisecond to test race conditions / idempotency"
            >
              <Zap className="h-3.5 w-3.5" />
              Race Barrier ({Math.min(50, Math.max(2, concurrency))}x)
            </button>

            <button
              type="button"
              disabled={running || probing}
              onClick={async () => {
                const req: HttpRequestItem = chosen
                  ? { ...chosen.request, method, url }
                  : {
                      id: 'adhoc-fuzz',
                      kind: 'http',
                      name: 'Security Fuzz',
                      method,
                      url,
                      params: [],
                      pathParams: [],
                      headers: [],
                      auth: { type: 'none' },
                      body: { mode: 'none' },
                    };
                if (!req.url.trim()) return;
                setProbing(true);
                try {
                  const res = await api.runSecurityFuzz({
                    projectFolderPath: project.folderPath,
                    collectionId: chosen?.collectionId,
                    request: req,
                  });
                  setFuzzProbes(res.probes);
                  notify(`Completed ${res.probes.length} security/boundary probes`, 'info');
                } catch (err) {
                  notify((err as Error).message, 'error');
                } finally {
                  setProbing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
              title="Test stripped auth, malformed JSON, null fields, SQLi & boundary values"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Security Fuzz
            </button>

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
          <div ref={reportRef} className="flex flex-col gap-4">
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

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Latency Distribution Histogram */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <h2 className="mb-3 font-semibold text-zinc-200">
                  Response Time Distribution
                </h2>
                <BarMetricChart
                  labels={(result.latencyBuckets ?? []).map((b) => b.label)}
                  datasets={[
                    {
                      label: 'Requests',
                      data: (result.latencyBuckets ?? []).map((b) => b.count),
                      backgroundColor: '#6366f1',
                    },
                  ]}
                  heightClass="h-52"
                />
              </div>

              {/* Latency Percentiles Chart */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <h2 className="mb-3 font-semibold text-zinc-200">
                  Latency Percentiles
                </h2>
                <BarMetricChart
                  labels={['Min', 'Avg', 'p50', 'p95', 'p99', 'Max']}
                  datasets={[
                    {
                      label: 'Latency (ms)',
                      data: [
                        result.minMs,
                        result.avgMs,
                        result.p50Ms,
                        result.p95Ms,
                        result.p99Ms,
                        result.maxMs,
                      ],
                      backgroundColor: [
                        '#10b981',
                        '#38bdf8',
                        '#6366f1',
                        '#f59e0b',
                        '#f43f5e',
                        '#e11d48',
                      ],
                    },
                  ]}
                  unit="ms"
                  heightClass="h-52"
                />
              </div>
            </div>

            {/* Latency Line Chart & Status Breakdown */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {result.latencyTimeline && result.latencyTimeline.length > 0 && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4 lg:col-span-2">
                  <h2 className="mb-3 font-semibold text-zinc-200">
                    Latency Over Run (Sampled Requests)
                  </h2>
                  <LatencyLineChart
                    labels={result.latencyTimeline.map((_, i) => `#${i + 1}`)}
                    values={result.latencyTimeline}
                    p95Ms={result.p95Ms}
                    heightClass="h-56"
                  />
                </div>
              )}

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <h2 className="mb-3 font-semibold text-zinc-200">
                  Status Code Breakdown
                </h2>
                <StatusDoughnutChart
                  statusCounts={result.statusCounts}
                  heightClass="h-56"
                />
              </div>
            </div>

            {result.recentCalls && result.recentCalls.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/30">
                <div className="border-b border-zinc-800 px-4 py-2.5 text-xs font-semibold text-zinc-200">
                  Individual Call Outputs (Sampled {result.recentCalls.length} calls)
                </div>
                <ResizableSplit
                  storageKey="lp-split-loadtest-calls"
                  defaultRatio={38}
                  className="h-80"
                  left={
                    <div className="h-full divide-y divide-zinc-800/70 overflow-y-auto">
                      {result.recentCalls.map((c, idx) => {
                        const active = idx === selectedCallIdx;
                        return (
                          <button
                            key={c.index}
                            type="button"
                            onClick={() => setSelectedCallIdx(idx)}
                            className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-[11px] ${
                              active ? 'bg-indigo-500/15 text-zinc-100' : 'text-zinc-300 hover:bg-zinc-900/60'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="text-zinc-500">#{c.index}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  c.ok
                                    ? 'bg-emerald-500/15 text-emerald-400'
                                    : 'bg-rose-500/15 text-rose-400'
                                }`}
                              >
                                {c.status || 'ERR'}
                              </span>
                              <span className="truncate text-zinc-400">
                                {c.error || c.bodyPreview.slice(0, 48) || '(empty)'}
                              </span>
                            </div>
                            <span className="shrink-0 text-zinc-500">{c.durationMs}ms</span>
                          </button>
                        );
                      })}
                    </div>
                  }
                  right={(() => {
                    const call = result.recentCalls[selectedCallIdx] ?? result.recentCalls[0];
                    if (!call) return null;
                    return (
                      <div className="flex h-full flex-col gap-2 overflow-auto p-3">
                        <div className="flex items-center justify-between font-mono text-[11px] text-zinc-400">
                          <span>
                            Call #{call.index} · HTTP {call.status || 'ERR'} · {call.durationMs}ms ·{' '}
                            {formatBytes(call.sizeBytes)}
                          </span>
                        </div>
                        {call.error ? (
                          <div className="rounded border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                            {call.error}
                          </div>
                        ) : (
                          <RichJsonViewer
                            data={call.bodyPreview}
                            maxHeightClass="max-h-60"
                            emptyText="(Empty response body)"
                          />
                        )}
                      </div>
                    );
                  })()}
                />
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

        {raceResult && (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sky-300">
                <Zap className="h-4 w-4" />
                <span>
                  Race-Condition Barrier ({raceResult.total} simultaneous requests in{' '}
                  {raceResult.durationMs} ms)
                </span>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  raceResult.multipleSuccesses
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {raceResult.multipleSuccesses
                  ? `Multiple 2xx (${raceResult.uniqueBodiesCount} unique bodies)`
                  : 'Single/guarded success'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              {Object.entries(raceResult.statusCounts).map(([code, cnt]) => (
                <span
                  key={code}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-zinc-200"
                >
                  HTTP {code}: {cnt}
                </span>
              ))}
            </div>
          </div>
        )}

        {fuzzProbes && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-4">
            <div className="mb-3 flex items-center gap-2 font-semibold text-rose-300">
              <ShieldAlert className="h-4 w-4" />
              <span>Security &amp; Boundary Fuzz Report ({fuzzProbes.length} probes)</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {fuzzProbes.map((p, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 rounded border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                        p.severity === 'critical'
                          ? 'bg-rose-500/20 text-rose-300'
                          : p.severity === 'warn'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {p.severity}
                    </span>
                    <span className="font-medium text-zinc-200">{p.name}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono">
                    <span className="text-zinc-400">{p.finding}</span>
                    <span className="text-zinc-500">{p.durationMs}ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      </div>

      {compareRuns && (
        <RunComparisonModal
          open={Boolean(compareRuns)}
          onClose={() => setCompareRuns(null)}
          title="Load Test Comparison"
          baseline={compareRuns.baseline}
          target={compareRuns.target}
          metrics={(() => {
            const b = compareRuns.baseline.response;
            const t = compareRuns.target.response;
            return [
              { label: 'Total Requests', baseVal: b.totalRequests, targetVal: t.totalRequests, higherIsBetter: true },
              { label: 'Succeeded', baseVal: b.succeeded, targetVal: t.succeeded, higherIsBetter: true },
              { label: 'Failed', baseVal: b.failed, targetVal: t.failed, higherIsBetter: false },
              { label: 'Throughput', baseVal: b.rps, targetVal: t.rps, unit: '/s', decimals: 2, higherIsBetter: true },
              { label: 'Min Latency', baseVal: b.minMs, targetVal: t.minMs, unit: 'ms', higherIsBetter: false },
              { label: 'Avg Latency', baseVal: b.avgMs, targetVal: t.avgMs, unit: 'ms', higherIsBetter: false },
              { label: 'p50 Latency', baseVal: b.p50Ms, targetVal: t.p50Ms, unit: 'ms', higherIsBetter: false },
              { label: 'p95 Latency', baseVal: b.p95Ms, targetVal: t.p95Ms, unit: 'ms', higherIsBetter: false },
              { label: 'p99 Latency', baseVal: b.p99Ms, targetVal: t.p99Ms, unit: 'ms', higherIsBetter: false },
              { label: 'Max Latency', baseVal: b.maxMs, targetVal: t.maxMs, unit: 'ms', higherIsBetter: false },
              { label: 'Duration', baseVal: b.totalDurationMs, targetVal: t.totalDurationMs, unit: 'ms', higherIsBetter: false },
            ];
          })()}
        />
      )}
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
