import {
  Activity,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  History,
  ListChecks,
  Play,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CollectionBenchmarkResult,
  CollectionRunItemResult,
  EndpointBenchmarkStat,
  ProjectData,
} from '../../../shared/types';
import { api } from '../../api';
import { recordToolHistory, type ToolHistoryItem } from '../../api/toolHistoryApi';
import {
  BarMetricChart,
  LatencyLineChart,
  StatusDoughnutChart,
} from '../../components/shared/Charts';
import { ResponseViewer } from '../../components/ResponseViewer';
import { DataTable } from '../../components/shared/DataTable';
import { RunComparisonModal } from '../../components/shared/RunComparisonModal';
import { RunHistorySidebar } from '../../components/shared/RunHistorySidebar';
import { methodColor } from '../../components/Sidebar';
import { exportReportAsPdf } from '../../utils/pdfExport';
import { useToast } from '../../components/ToastProvider';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildLiveStats(
  collectionName: string,
  items: CollectionRunItemResult[],
  elapsedMs: number
): CollectionBenchmarkResult {
  const latencies = items.map((i) => i.durationMs).sort((a, b) => a - b);
  const pct = (arr: number[], p: number) =>
    arr.length === 0
      ? 0
      : arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))];
  const avg = (arr: number[]) =>
    arr.length === 0 ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);

  const statusCounts: Record<string, number> = {};
  let succeeded = 0;
  let failed = 0;
  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;
  let totalBytes = 0;

  const epMap = new Map<
    string,
    {
      name: string;
      method: CollectionRunItemResult['method'];
      url: string;
      latencies: number[];
      bytes: number[];
      successCount: number;
      failCount: number;
      testsPassed: number;
      testsFailed: number;
    }
  >();

  for (const item of items) {
    const ok = item.status >= 200 && item.status < 400;
    if (ok) succeeded++;
    else failed++;

    totalBytes += item.sizeBytes ?? 0;
    const codeKey = item.status > 0 ? String(item.status) : 'ERR';
    statusCounts[codeKey] = (statusCounts[codeKey] ?? 0) + 1;

    for (const t of item.tests) {
      totalTests++;
      if (t.passed) passedTests++;
      else failedTests++;
    }

    let ep = epMap.get(item.requestId);
    if (!ep) {
      ep = {
        name: item.name,
        method: item.method,
        url: item.url,
        latencies: [],
        bytes: [],
        successCount: 0,
        failCount: 0,
        testsPassed: 0,
        testsFailed: 0,
      };
      epMap.set(item.requestId, ep);
    }
    ep.latencies.push(item.durationMs);
    ep.bytes.push(item.sizeBytes ?? 0);
    if (ok) ep.successCount++;
    else ep.failCount++;
    for (const t of item.tests) {
      if (t.passed) ep.testsPassed++;
      else ep.testsFailed++;
    }
  }

  const endpoints: EndpointBenchmarkStat[] = Array.from(epMap.entries()).map(
    ([requestId, ep]) => {
      const sorted = [...ep.latencies].sort((a, b) => a - b);
      return {
        requestId,
        name: ep.name,
        method: ep.method,
        url: ep.url,
        count: ep.latencies.length,
        successCount: ep.successCount,
        failCount: ep.failCount,
        minMs: sorted[0] ?? 0,
        avgMs: avg(sorted),
        p95Ms: pct(sorted, 95),
        maxMs: sorted[sorted.length - 1] ?? 0,
        avgBytes: avg(ep.bytes),
        testsPassed: ep.testsPassed,
        testsFailed: ep.testsFailed,
      };
    }
  );

  const dur = Math.max(1, elapsedMs);
  return {
    collectionName,
    totalRequests: items.length,
    succeeded,
    failed,
    successRate:
      items.length > 0 ? Number(((succeeded / items.length) * 100).toFixed(1)) : 0,
    totalTests,
    passedTests,
    failedTests,
    totalDurationMs: dur,
    rps: Number(((items.length / dur) * 1000).toFixed(2)),
    minMs: latencies[0] ?? 0,
    avgMs: avg(latencies),
    p50Ms: pct(latencies, 50),
    p95Ms: pct(latencies, 95),
    p99Ms: pct(latencies, 99),
    maxMs: latencies[latencies.length - 1] ?? 0,
    totalBytes,
    statusCounts,
    endpoints,
  };
}

interface RunnerHistoryReq {
  folderPath: string;
  collectionId: string;
  folderId?: string;
  iterations: number;
  concurrency: number;
}

interface RunnerHistoryRes {
  stats: CollectionBenchmarkResult;
  items: CollectionRunItemResult[];
}

export function RunnerPage({ project }: { project: ProjectData }) {
  const [collectionId, setCollectionId] = useState(project.collections[0]?.id ?? '');
  const [folderId, setFolderId] = useState('');
  const [iterations, setIterations] = useState(1);
  const [concurrency, setConcurrency] = useState(1);
  const [delayMs, setDelayMs] = useState(0);
  const [showDataRows, setShowDataRows] = useState(false);
  const [dataJson, setDataJson] = useState('');

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0, elapsedMs: 0 });
  const [liveItems, setLiveItems] = useState<CollectionRunItemResult[]>([]);
  const [finalStats, setFinalStats] = useState<CollectionBenchmarkResult | null>(null);

  const [epFilter, setEpFilter] = useState('');
  const [logFilter, setLogFilter] = useState<'all' | 'failed' | 'tests-failed'>('all');
  const [logSearch, setLogSearch] = useState('');
  const [inspectedItem, setInspectedItem] = useState<CollectionRunItemResult | null>(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [compareRuns, setCompareRuns] = useState<{
    baseline: ToolHistoryItem<RunnerHistoryReq, RunnerHistoryRes>;
    target: ToolHistoryItem<RunnerHistoryReq, RunnerHistoryRes>;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const { notify } = useToast();

  const persistRunToDb = (
    s: CollectionBenchmarkResult,
    items: CollectionRunItemResult[]
  ) => {
    const summary = `${s.collectionName} · ${s.successRate}% ok · ${s.avgMs}ms avg · ${s.rps} req/s`;
    void recordToolHistory<RunnerHistoryReq, RunnerHistoryRes>(
      'collection-runner',
      summary,
      {
        folderPath: project.folderPath,
        collectionId,
        folderId: folderId || undefined,
        iterations,
        concurrency,
      },
      { stats: s, items: items.slice(0, 200) }
    )
      .then((saved) => {
        setActiveHistoryId(saved.id);
        setHistoryRefreshKey((k) => k + 1);
      })
      .catch(() => {
        // ignore persistence error
      });
  };

  const selectedCol = project.collections.find((c) => c.id === collectionId);

  useEffect(() => {
    if (!collectionId || !project.collections.some((c) => c.id === collectionId)) {
      setCollectionId(project.collections[0]?.id ?? '');
      setFolderId('');
    }
  }, [project.collections, collectionId]);

  const stats = useMemo(() => {
    if (finalStats && !running) return finalStats;
    if (liveItems.length === 0) return null;
    return buildLiveStats(
      selectedCol?.name ?? 'Collection',
      liveItems,
      progress.elapsedMs
    );
  }, [finalStats, running, liveItems, selectedCol?.name, progress.elapsedMs]);

  const sortedEndpoints = useMemo(() => {
    if (!stats) return [];
    const q = epFilter.trim().toLowerCase();
    return [...stats.endpoints]
      .filter(
        (e) =>
          !q ||
          e.name.toLowerCase().includes(q) ||
          e.url.toLowerCase().includes(q) ||
          e.method.toLowerCase().includes(q)
      )
      .sort((a, b) => b.avgMs - a.avgMs);
  }, [stats, epFilter]);

  const maxEndpointMs = useMemo(
    () => Math.max(1, ...sortedEndpoints.map((e) => e.avgMs)),
    [sortedEndpoints]
  );

  const recentTimeline = useMemo(() => {
    const slice = liveItems.slice(-100);
    const maxMs = Math.max(1, ...slice.map((i) => i.durationMs));
    return { slice, maxMs };
  }, [liveItems]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    const list = liveItems.filter((item) => {
      if (logFilter === 'failed' && item.status >= 200 && item.status < 400) {
        return false;
      }
      if (logFilter === 'tests-failed' && !item.tests.some((t) => !t.passed)) {
        return false;
      }
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.url.toLowerCase().includes(q) &&
        !String(item.status).includes(q)
      ) {
        return false;
      }
      return true;
    });
    // Show newest executions first, capped at 250 rows for zero-lag rendering
    return list.slice(-250).reverse();
  }, [liveItems, logFilter, logSearch]);

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    notify('Stopped collection run', 'info');
  };

  const handleRun = async () => {
    if (!collectionId) return;
    let dataRows: Array<Record<string, string>> | undefined;
    if (dataJson.trim()) {
      try {
        const parsed = JSON.parse(dataJson);
        if (!Array.isArray(parsed)) throw new Error('Data must be a JSON array');
        dataRows = parsed;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Invalid data JSON', 'error');
        return;
      }
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setLiveItems([]);
    setFinalStats(null);
    setProgress({ completed: 0, total: 0, elapsedMs: 0 });

    const bufferedItems: CollectionRunItemResult[] = [];

    try {
      await api.streamRunner(
        {
          folderPath: project.folderPath,
          collectionId,
          folderId: folderId || undefined,
          iterations,
          concurrency,
          delayMs,
          dataRows,
        },
        (ev) => {
          if (ev.type === 'start') {
            setProgress({ completed: 0, total: ev.total, elapsedMs: 0 });
          } else if (ev.type === 'item') {
            bufferedItems.push(ev.item);
            setLiveItems([...bufferedItems]);
            setProgress({
              completed: ev.completed,
              total: ev.total,
              elapsedMs: ev.elapsedMs,
            });
          } else if (ev.type === 'done') {
            if (ev.stats) {
              setFinalStats(ev.stats);
              persistRunToDb(ev.stats, bufferedItems);
              notify(
                `Run complete: ${ev.stats.successRate}% success (${ev.stats.rps} req/s)`,
                ev.stats.failed > 0 ? 'error' : 'success'
              );
            } else if (ev.result) {
              const computed = buildLiveStats(
                ev.result.collectionName,
                ev.result.items,
                ev.result.durationMs
              );
              setFinalStats(computed);
              persistRunToDb(computed, ev.result.items);
              notify(
                `Run complete: ${ev.result.totalRequests} calls (${ev.result.passedTests}/${ev.result.totalTests} tests passed)`,
                ev.result.failedTests > 0 ? 'error' : 'success'
              );
            }
          } else if (ev.type === 'error') {
            notify(ev.error || 'Collection run failed', 'error');
          }
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        notify(err instanceof Error ? err.message : 'Collection run failed', 'error');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setRunning(false);
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    if (!stats) return;
    const header =
      'Method,Endpoint,URL,Calls,Success,Fail,Min(ms),Avg(ms),p95(ms),Max(ms)\n';
    const rows = sortedEndpoints
      .map((e) =>
        [
          e.method,
          `"${e.name.replace(/"/g, '""')}"`,
          `"${e.url.replace(/"/g, '""')}"`,
          e.count,
          e.successCount,
          e.failCount,
          e.minMs,
          e.avgMs,
          e.p95Ms,
          e.maxMs,
        ].join(',')
      )
      .join('\n');
    downloadFile('collection-stats.csv', header + rows, 'text/csv');
    notify('Exported CSV report', 'success');
  };

  const exportMarkdown = () => {
    if (!stats) return;
    const lines = [
      `# Collection Run & Performance Report — ${stats.collectionName}`,
      '',
      `- **Total Calls:** ${stats.totalRequests} (${stats.successRate}% success)`,
      `- **Throughput:** ${stats.rps} req/s`,
      `- **Latency:** Avg ${stats.avgMs}ms | p50 ${stats.p50Ms}ms | p95 ${stats.p95Ms}ms | p99 ${stats.p99Ms}ms`,
      `- **Tests:** ${stats.passedTests}/${stats.totalTests} passed`,
      '',
      '| Method | Endpoint | Calls | Avg (ms) | p95 (ms) | Max (ms) | OK/Fail |',
      '|---|---|---:|---:|---:|---:|---:|',
      ...sortedEndpoints.map(
        (e) =>
          `| ${e.method} | ${e.name} | ${e.count} | ${e.avgMs} | ${e.p95Ms} | ${e.maxMs} | ${e.successCount}/${e.failCount} |`
      ),
    ];
    downloadFile('collection-stats.md', lines.join('\n'), 'text/markdown');
    notify('Exported Markdown report', 'success');
  };

  const pctDone =
    progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-xs">
      <RunHistorySidebar<RunnerHistoryReq, RunnerHistoryRes>
        tool="collection-runner"
        title="Run History"
        widthClass="w-72"
        refreshKey={historyRefreshKey}
        activeId={activeHistoryId}
        filterFn={(item) =>
          !item.request?.folderPath || item.request.folderPath === project.folderPath
        }
        onSelectRun={(item) => {
          if (!item.response?.stats) return;
          setActiveHistoryId(item.id);
          setFinalStats(item.response.stats);
          setLiveItems(item.response.items ?? []);
          setProgress({
            completed: item.response.stats.totalRequests,
            total: item.response.stats.totalRequests,
            elapsedMs: item.response.stats.totalDurationMs,
          });
          notify(`Loaded historical run: ${item.summary}`, 'info');
        }}
        onCompareRuns={(baseline, target) => setCompareRuns({ baseline, target })}
        renderMeta={(item) =>
          item.response?.stats ? (
            <span
              className={
                item.response.stats.successRate >= 95
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }
            >
              {item.response.stats.totalRequests} calls
            </span>
          ) : null
        }
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
      {/* Top Command Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <ListChecks className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-sm font-bold text-zinc-100">
                Collection Runner &amp; Live Performance Dashboard
              </h1>
              {running ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  Live · {progress.completed}
                  {progress.total > 0 ? ` / ${progress.total}` : ''} ({pctDone}%)
                </span>
              ) : stats ? (
                <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400">
                  {stats.totalRequests} calls in {(stats.totalDurationMs / 1000).toFixed(2)}s
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-zinc-500">
              Full-screen real-time execution stream, latency percentiles, status breakdown, and{' '}
              <code className="text-zinc-300">pm.test</code> diagnostics.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {liveItems.length > 0 && !running && (
            <button
              type="button"
              onClick={() => {
                setLiveItems([]);
                setFinalStats(null);
                setProgress({ completed: 0, total: 0, elapsedMs: 0 });
              }}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
          {stats && (
            <>
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={exportMarkdown}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Markdown
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!stats) return;
                  exportReportAsPdf({
                    title: `Collection Performance Report — ${stats.collectionName}`,
                    subtitle: `Total Time: ${stats.totalDurationMs} ms`,
                    containerEl: reportRef.current,
                    metrics: [
                      { label: 'Total Calls', value: String(stats.totalRequests) },
                      { label: 'Success Rate', value: `${stats.totalRequests ? Math.round((stats.succeeded / stats.totalRequests) * 100) : 0}%` },
                      { label: 'Throughput', value: `${stats.rps} req/s` },
                      { label: 'Avg Latency', value: `${stats.avgMs} ms` },
                      { label: 'p95 Latency', value: `${stats.p95Ms} ms` },
                    ],
                    tables: [
                      {
                        title: 'Endpoint Performance Breakdown',
                        headers: ['Method', 'Endpoint', 'Calls', 'OK / Fail', 'Min', 'Avg', 'p95', 'Max'],
                        rows: stats.endpoints.map((ep) => [
                          ep.method,
                          ep.name,
                          String(ep.count),
                          `${ep.successCount} / ${ep.failCount}`,
                          `${ep.minMs} ms`,
                          `${ep.avgMs} ms`,
                          `${ep.p95Ms} ms`,
                          `${ep.maxMs} ms`,
                        ]),
                      },
                    ],
                  });
                }}
                className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Progress Bar */}
      {(running || (progress.total > 0 && progress.completed > 0)) && (
        <div className="h-1 w-full bg-zinc-900">
          <div
            className={`h-full transition-all duration-150 ${running ? 'bg-emerald-500' : 'bg-indigo-500'
              }`}
            style={{ width: `${running ? Math.max(4, pctDone) : 100}%` }}
          />
        </div>
      )}

      {/* Full-Width Runner Controls */}
      <div className="border-b border-zinc-800/80 bg-zinc-900/30 px-5 py-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Collection
            </label>
            <select
              value={collectionId}
              onChange={(e) => {
                setCollectionId(e.target.value);
                setFolderId('');
              }}
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-indigo-500"
            >
              {project.collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Folder
            </label>
            <select
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-indigo-500"
            >
              <option value="">Entire Collection</option>
              {(selectedCol?.folders ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Iterations (1–500)
            </label>
            <input
              type="number"
              min={1}
              max={500}
              value={iterations}
              onChange={(e) =>
                setIterations(Math.max(1, Math.min(500, Number(e.target.value) || 1)))
              }
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Concurrency (1–100)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={concurrency}
              onChange={(e) =>
                setConcurrency(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
              }
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="md:col-span-1">
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Delay (ms)
            </label>
            <input
              type="number"
              min={0}
              max={10000}
              value={delayMs}
              onChange={(e) =>
                setDelayMs(Math.max(0, Math.min(10000, Number(e.target.value) || 0)))
              }
              disabled={concurrency > 1}
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500 disabled:opacity-40"
            />
          </div>

          <div className="flex items-center justify-end gap-2 md:col-span-2">
            <button
              type="button"
              onClick={() => setShowDataRows((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
              title="Toggle Data-Driven JSON rows"
            >
              {showDataRows ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              Data
            </button>
            {running ? (
              <button
                type="button"
                onClick={handleStop}
                className="flex flex-1 items-center justify-center gap-1.5 rounded bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRun}
                disabled={!collectionId}
                className="flex flex-1 items-center justify-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Run
              </button>
            )}
          </div>
        </div>

        {showDataRows && (
          <div className="mt-3 border-t border-zinc-800/80 pt-3">
            <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
              <span>Data-Driven Rows (optional JSON array — overrides iterations &amp; runs sequentially)</span>
              <code className="text-zinc-500">CLI: node DevForgeWorkbench.cjs run &lt;collection.json&gt;</code>
            </div>
            <textarea
              rows={2}
              value={dataJson}
              onChange={(e) => setDataJson(e.target.value)}
              placeholder='[{"userId":"1"},{"userId":"2"}]'
              className="w-full rounded border border-zinc-700 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-200 outline-none focus:border-indigo-500"
            />
          </div>
        )}
      </div>

      {/* Main Full-Screen Dashboard */}
      <div ref={reportRef} className="flex-1 overflow-y-auto p-5">
        {!stats ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-800 bg-zinc-900/20 p-10 text-center">
            <Activity className="h-8 w-8 text-zinc-600" />
            <div className="text-sm font-semibold text-zinc-300">
              Ready to run {selectedCol?.name ?? 'collection'}
            </div>
            <p className="max-w-md text-zinc-500">
              Configure iterations and concurrency above, then click <span className="text-emerald-400">Run</span> to
              stream live executions, latency timelines, percentiles, and endpoint statistics across the full dashboard.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* 8-Card Full-Width KPI Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Total Calls
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-100">
                  {stats.totalRequests}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.succeeded} ok · {stats.failed} err
                </div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Success Rate
                </div>
                <div
                  className={`mt-1 font-mono text-lg font-bold ${stats.successRate >= 95
                      ? 'text-emerald-400'
                      : stats.successRate >= 80
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                >
                  {stats.successRate}%
                </div>
                <div className="text-[10px] text-zinc-500">HTTP 2xx–3xx</div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Throughput
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-sky-400">
                  {stats.rps}
                </div>
                <div className="text-[10px] text-zinc-500">req / sec</div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Avg Latency
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-zinc-100">
                  {stats.avgMs} ms
                </div>
                <div className="text-[10px] text-zinc-500">min {stats.minMs} ms</div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  p50 / p95
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-amber-400">
                  {stats.p95Ms} ms
                </div>
                <div className="text-[10px] text-zinc-500">p50 {stats.p50Ms} ms</div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  p99 / Max
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-rose-300">
                  {stats.maxMs} ms
                </div>
                <div className="text-[10px] text-zinc-500">p99 {stats.p99Ms} ms</div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Data Received
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-violet-300">
                  {formatBytes(stats.totalBytes)}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {(stats.totalDurationMs / 1000).toFixed(2)}s elapsed
                </div>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Tests Passed
                </div>
                <div
                  className={`mt-1 font-mono text-lg font-bold ${stats.totalTests === 0
                      ? 'text-zinc-500'
                      : stats.failedTests === 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                >
                  {stats.totalTests > 0
                    ? `${stats.passedTests}/${stats.totalTests}`
                    : '—'}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {stats.failedTests > 0 ? `${stats.failedTests} failed` : 'pm.test'}
                </div>
              </div>
            </div>

            {/* 2-Column Full-Screen Analytics & Live Stream */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Left 7 cols: Live Latency Chart + Endpoint Breakdown */}
              <div className="flex flex-col gap-4 xl:col-span-7">
                {/* Real-Time Latency Timeline */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold text-zinc-200">
                      <BarChart3 className="h-4 w-4 text-indigo-400" />
                      Real-Time Latency Timeline
                      <span className="text-[11px] font-normal text-zinc-500">
                        (last {recentTimeline.slice.length} calls)
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-zinc-400">
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-xs bg-emerald-500" /> 2xx–3xx
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-xs bg-amber-500" /> 4xx
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-xs bg-rose-500" /> 5xx / ERR
                      </span>
                    </div>
                  </div>
                  <div className="flex h-32 items-end gap-0.5 rounded border border-zinc-800/80 bg-zinc-950/80 p-2">
                    {recentTimeline.slice.map((item, idx) => {
                      const hPct = Math.max(
                        6,
                        Math.round((item.durationMs / recentTimeline.maxMs) * 100)
                      );
                      const barColor =
                        item.status >= 200 && item.status < 400
                          ? 'bg-emerald-500/85 hover:bg-emerald-400'
                          : item.status >= 400 && item.status < 500
                            ? 'bg-amber-500/85 hover:bg-amber-400'
                            : 'bg-rose-500/85 hover:bg-rose-400';
                      return (
                        <div
                          key={`${item.requestId}-${item.iteration}-${idx}`}
                          title={`#${idx + 1} ${item.method} ${item.name} — ${item.status || 'ERR'} (${item.durationMs}ms)`}
                          className={`flex-1 rounded-t-xs transition-all ${barColor}`}
                          style={{ height: `${hPct}%` }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Per-Endpoint Latency Bars & Table */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-zinc-200">
                      Endpoint Performance ({sortedEndpoints.length})
                    </div>
                    <input
                      type="text"
                      value={epFilter}
                      onChange={(e) => setEpFilter(e.target.value)}
                      placeholder="Filter endpoints..."
                      className="w-56 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-200 outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Per-Endpoint Avg vs p95 Latency Chart & Call Trend */}
                  {sortedEndpoints.length > 0 && (
                    <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <div className="rounded border border-zinc-800/80 bg-zinc-950/60 p-3">
                        <div className="mb-2 text-[11px] font-semibold text-zinc-300">
                          Per-Endpoint Avg vs p95 Latency
                        </div>
                        <BarMetricChart
                          labels={sortedEndpoints.map((ep) => ep.name)}
                          datasets={[
                            {
                              label: 'Avg (ms)',
                              data: sortedEndpoints.map((ep) => ep.avgMs),
                              backgroundColor: '#6366f1',
                            },
                            {
                              label: 'p95 (ms)',
                              data: sortedEndpoints.map((ep) => ep.p95Ms),
                              backgroundColor: '#f59e0b',
                            },
                          ]}
                          unit="ms"
                          heightClass="h-48"
                        />
                      </div>
                      <div className="rounded border border-zinc-800/80 bg-zinc-950/60 p-3">
                        <div className="mb-2 text-[11px] font-semibold text-zinc-300">
                          Request Latency Over Run
                        </div>
                        <LatencyLineChart
                          labels={liveItems.slice(-80).map((_, i) => `#${i + 1}`)}
                          values={liveItems.slice(-80).map((it) => it.durationMs)}
                          p95Ms={stats.p95Ms}
                          heightClass="h-48"
                        />
                      </div>
                    </div>
                  )}

                  {/* Full Stats DataTable */}
                  <DataTable
                    data={sortedEndpoints}
                    compact
                    defaultPageSize={25}
                    searchPlaceholder="Filter endpoints..."
                    getRowKey={(ep) => ep.requestId}
                    columns={[
                      { id: 'method', header: 'Method', accessor: (ep) => ep.method, cell: (ep) => <span className={`font-mono font-bold ${methodColor(ep.method)}`}>{ep.method}</span> },
                      {
                        id: 'endpoint',
                        header: 'Endpoint',
                        accessor: (ep) => `${ep.name} ${ep.url}`,
                        cell: (ep) => (
                          <div className="max-w-xs">
                            <div className="truncate font-medium text-zinc-200 [html.light_&]:text-slate-900">{ep.name}</div>
                            <div className="truncate font-mono text-[10px] text-zinc-500">{ep.url}</div>
                          </div>
                        ),
                      },
                      { id: 'calls', header: 'Calls', align: 'right', accessor: (ep) => ep.count, cell: (ep) => <span className="font-mono">{ep.count}</span> },
                      {
                        id: 'okFail',
                        header: 'OK / Fail',
                        align: 'right',
                        accessor: (ep) => ep.failCount,
                        cell: (ep) => (
                          <span className="font-mono">
                            <span className="text-emerald-400">{ep.successCount}</span>
                            <span className="text-zinc-600"> / </span>
                            <span className={ep.failCount > 0 ? 'text-rose-400' : 'text-zinc-500'}>{ep.failCount}</span>
                          </span>
                        ),
                      },
                      { id: 'min', header: 'Min', align: 'right', accessor: (ep) => ep.minMs, cell: (ep) => <span className="font-mono text-zinc-400">{ep.minMs}ms</span> },
                      { id: 'avg', header: 'Avg', align: 'right', accessor: (ep) => ep.avgMs, cell: (ep) => <span className="font-mono">{ep.avgMs}ms</span> },
                      { id: 'p95', header: 'p95', align: 'right', accessor: (ep) => ep.p95Ms, cell: (ep) => <span className="font-mono text-amber-400">{ep.p95Ms}ms</span> },
                      { id: 'max', header: 'Max', align: 'right', accessor: (ep) => ep.maxMs, cell: (ep) => <span className="font-mono text-zinc-400">{ep.maxMs}ms</span> },
                      { id: 'avgBytes', header: 'Avg Size', align: 'right', accessor: (ep) => ep.avgBytes, cell: (ep) => <span className="font-mono text-zinc-400">{formatBytes(ep.avgBytes)}</span> },
                    ]}
                  />
                </div>
              </div>

              {/* Right 5 cols: Status Distribution + Real-Time Execution Feed */}
              <div className="flex flex-col gap-4 xl:col-span-5">
                {/* Status Distribution */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="font-semibold text-zinc-200">
                      Status Code Distribution
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      Total: {stats.totalRequests}
                    </span>
                  </div>
                  <div className="mb-3">
                    <StatusDoughnutChart
                      statusCounts={stats.statusCounts}
                      heightClass="h-40"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(stats.statusCounts).map(([code, count]) => (
                      <span
                        key={code}
                        className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-300"
                      >
                        <span
                          className={
                            code.startsWith('2')
                              ? 'text-emerald-400'
                              : code.startsWith('4')
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {code}
                        </span>
                        : {count}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Real-Time Execution Feed */}
                <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/30">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
                    <div className="flex items-center gap-2 font-semibold text-zinc-200">
                      <span>Real-Time Executions</span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                        {liveItems.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          ['all', 'All'],
                          ['failed', 'Errors'],
                          ['tests-failed', 'Test Fails'],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setLogFilter(k)}
                          className={`rounded px-2 py-1 text-[10px] font-medium ${logFilter === k
                              ? 'bg-indigo-600 text-white'
                              : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                            }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="border-b border-zinc-800/80 px-4 py-2">
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Filter execution log by name, URL, or status..."
                      className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-200 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="max-h-[460px] flex-1 overflow-y-auto divide-y divide-zinc-800/60">
                    {filteredLogs.length === 0 ? (
                      <div className="p-6 text-center text-zinc-500">
                        No matching executions.
                      </div>
                    ) : (
                      filteredLogs.map((item, idx) => {
                        const ok = item.status >= 200 && item.status < 400;
                        return (
                          <button
                            type="button"
                            key={`${item.requestId}-${item.iteration}-${idx}`}
                            onClick={() => setInspectedItem(item)}
                            className="flex w-full flex-col gap-1 px-4 py-2.5 text-left hover:bg-zinc-900/60"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                                  #{item.iteration}
                                </span>
                                <span
                                  className={`font-mono text-[10px] font-bold ${methodColor(
                                    item.method
                                  )}`}
                                >
                                  {item.method}
                                </span>
                                <span className="truncate font-medium text-zinc-200">
                                  {item.name}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
                                <span
                                  className={`rounded px-1.5 py-0.5 font-semibold ${ok
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-rose-500/15 text-rose-400'
                                    }`}
                                >
                                  {item.status || 'ERR'}
                                </span>
                                <span className="text-zinc-300">{item.durationMs}ms</span>
                                {item.sizeBytes !== undefined && (
                                  <span className="text-zinc-500">
                                    {formatBytes(item.sizeBytes)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="truncate font-mono text-[10px] text-zinc-500">
                              {item.url}
                            </div>
                            {item.error && (
                              <div className="font-mono text-[10px] text-rose-400">
                                {item.error}
                              </div>
                            )}
                            {item.tests.length > 0 && (
                              <div className="mt-0.5 flex flex-wrap gap-1.5">
                                {item.tests.map((t, ti) => (
                                  <span
                                    key={ti}
                                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${t.passed
                                        ? 'bg-emerald-500/10 text-emerald-300'
                                        : 'bg-rose-500/10 text-rose-300'
                                      }`}
                                  >
                                    {t.passed ? (
                                      <CheckCircle2 className="h-3 w-3" />
                                    ) : (
                                      <XCircle className="h-3 w-3" />
                                    )}
                                    {t.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {inspectedItem && (
        <div
          className="fixed inset-y-0 left-16 right-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setInspectedItem(null)}
        >
          <div
            className="flex h-full w-full max-w-lg flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`font-mono text-xs font-bold ${methodColor(
                    inspectedItem.method
                  )}`}
                >
                  {inspectedItem.method}
                </span>
                <span className="truncate text-sm font-semibold text-zinc-100">
                  {inspectedItem.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectedItem(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5 text-xs">
              <div className="grid grid-cols-4 gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono">
                <div>
                  <div className="text-[10px] text-zinc-500">Iteration</div>
                  <div className="mt-0.5 text-zinc-200">#{inspectedItem.iteration}</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Status</div>
                  <div
                    className={`mt-0.5 font-semibold ${inspectedItem.status >= 200 && inspectedItem.status < 400
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                      }`}
                  >
                    {inspectedItem.status || 'ERR'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Duration</div>
                  <div className="mt-0.5 text-zinc-200">{inspectedItem.durationMs} ms</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Size</div>
                  <div className="mt-0.5 text-zinc-200">
                    {inspectedItem.sizeBytes !== undefined
                      ? formatBytes(inspectedItem.sizeBytes)
                      : '—'}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                  <span>Resolved URL</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(inspectedItem.url);
                      notify('Copied URL', 'success');
                    }}
                    className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2 py-0.5 text-zinc-300 hover:bg-zinc-800"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                </div>
                <div className="break-all rounded border border-zinc-800 bg-zinc-900/50 p-2.5 font-mono text-[11px] text-zinc-200">
                  {inspectedItem.url}
                </div>
              </div>

              {inspectedItem.error && (
                <div>
                  <div className="mb-1 text-[11px] font-medium text-rose-400">Error</div>
                  <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2.5 font-mono text-[11px] text-rose-300">
                    {inspectedItem.error}
                  </div>
                </div>
              )}

              <div className="flex min-h-[340px] flex-1 flex-col overflow-hidden rounded border border-zinc-800">
                <ResponseViewer
                  isSending={false}
                  response={
                    inspectedItem.response ?? {
                      ok: inspectedItem.status >= 200 && inspectedItem.status < 400,
                      status: inspectedItem.status,
                      statusText: inspectedItem.status >= 200 && inspectedItem.status < 400 ? 'OK' : 'Error',
                      durationMs: inspectedItem.durationMs,
                      sizeBytes: inspectedItem.sizeBytes ?? 0,
                      headers: {},
                      requestHeaders: {},
                      cookies: [],
                      body: '',
                      contentType: 'text/plain',
                      resolvedUrl: inspectedItem.url,
                      testResults: inspectedItem.tests,
                      error: inspectedItem.error,
                    }
                  }
                />
              </div>
            </div>
          </div>
        </div>
      )}
      </div>

      {compareRuns && (
        <RunComparisonModal
          open={Boolean(compareRuns)}
          onClose={() => setCompareRuns(null)}
          title="Collection Run Comparison"
          baseline={compareRuns.baseline}
          target={compareRuns.target}
          metrics={(() => {
            const b = compareRuns.baseline.response.stats;
            const t = compareRuns.target.response.stats;
            return [
              { label: 'Total Calls', baseVal: b.totalRequests, targetVal: t.totalRequests, higherIsBetter: true },
              { label: 'Success Rate', baseVal: b.successRate, targetVal: t.successRate, unit: '%', decimals: 1, higherIsBetter: true },
              { label: 'Throughput', baseVal: b.rps, targetVal: t.rps, unit: '/s', decimals: 2, higherIsBetter: true },
              { label: 'Avg Latency', baseVal: b.avgMs, targetVal: t.avgMs, unit: 'ms', higherIsBetter: false },
              { label: 'p95 Latency', baseVal: b.p95Ms, targetVal: t.p95Ms, unit: 'ms', higherIsBetter: false },
              { label: 'p99 Latency', baseVal: b.p99Ms, targetVal: t.p99Ms, unit: 'ms', higherIsBetter: false },
              { label: 'Tests Passed', baseVal: b.passedTests, targetVal: t.passedTests, higherIsBetter: true },
              { label: 'Total Duration', baseVal: b.totalDurationMs, targetVal: t.totalDurationMs, unit: 'ms', higherIsBetter: false },
            ];
          })()}
        >
          {(() => {
            const bEps = compareRuns.baseline.response.stats.endpoints;
            const tEps = compareRuns.target.response.stats.endpoints;
            const tMap = new Map(tEps.map((e) => [e.requestId, e]));
            const rows = bEps
              .map((be) => {
                const te = tMap.get(be.requestId);
                return { be, te };
              })
              .filter((r) => Boolean(r.te));
            if (rows.length === 0) return null;
            return (
              <div className="rounded-lg border border-zinc-800 [html.light_&]:border-slate-200">
                <div className="border-b border-zinc-800 bg-zinc-900/60 px-3 py-2 text-[11px] font-semibold [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50">
                  Endpoint-by-Endpoint Latency Diff
                </div>
                <div className="divide-y divide-zinc-800/70 [html.light_&]:divide-slate-200">
                  {rows.map(({ be, te }) => {
                    if (!te) return null;
                    const dAvg = te.avgMs - be.avgMs;
                    const dP95 = te.p95Ms - be.p95Ms;
                    return (
                      <div key={be.requestId} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <span className="mr-2 font-mono text-[10px] text-indigo-400">{be.method}</span>
                          <span className="truncate font-medium">{be.name}</span>
                        </div>
                        <div className="flex items-center gap-4 font-mono text-[11px]">
                          <span>
                            Avg: {be.avgMs}ms → {te.avgMs}ms{' '}
                            <span className={dAvg <= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                              ({dAvg > 0 ? `+${dAvg}` : dAvg}ms)
                            </span>
                          </span>
                          <span>
                            p95: {be.p95Ms}ms → {te.p95Ms}ms{' '}
                            <span className={dP95 <= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                              ({dP95 > 0 ? `+${dP95}` : dP95}ms)
                            </span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </RunComparisonModal>
      )}
    </div>
  );
}
