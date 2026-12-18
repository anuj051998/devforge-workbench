import {
  BarChart3,
  CheckCircle2,
  Download,
  ListChecks,
  Play,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CollectionBenchmarkResult,
  CollectionRunResult,
  EndpointBenchmarkStat,
  ProjectData,
} from '../../shared/types';
import { api } from '../api';
import { methodColor } from '../components/Sidebar';
import { useToast } from '../components/ToastProvider';

function buildStatsFromRun(run: CollectionRunResult): CollectionBenchmarkResult {
  const latencies = run.items.map((i) => i.durationMs).sort((a, b) => a - b);
  const pct = (arr: number[], p: number) =>
    arr.length === 0 ? 0 : arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))];
  const avg = (arr: number[]) =>
    arr.length === 0 ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);

  const statusCounts: Record<string, number> = {};
  let succeeded = 0;
  let failed = 0;

  const epMap = new Map<
    string,
    {
      name: string;
      method: CollectionRunResult['items'][number]['method'];
      url: string;
      latencies: number[];
      successCount: number;
      failCount: number;
      testsPassed: number;
      testsFailed: number;
    }
  >();

  for (const item of run.items) {
    const ok = item.status >= 200 && item.status < 400;
    if (ok) succeeded++;
    else failed++;

    const codeKey = item.status > 0 ? String(item.status) : 'ERR';
    statusCounts[codeKey] = (statusCounts[codeKey] ?? 0) + 1;

    let ep = epMap.get(item.requestId);
    if (!ep) {
      ep = {
        name: item.name,
        method: item.method,
        url: item.url,
        latencies: [],
        successCount: 0,
        failCount: 0,
        testsPassed: 0,
        testsFailed: 0,
      };
      epMap.set(item.requestId, ep);
    }
    ep.latencies.push(item.durationMs);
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
        avgBytes: 0,
        testsPassed: ep.testsPassed,
        testsFailed: ep.testsFailed,
      };
    }
  );

  const dur = Math.max(1, run.durationMs);
  return {
    collectionName: run.collectionName,
    totalRequests: run.totalRequests,
    succeeded,
    failed,
    successRate:
      run.totalRequests > 0
        ? Number(((succeeded / run.totalRequests) * 100).toFixed(1))
        : 0,
    totalTests: run.totalTests,
    passedTests: run.passedTests,
    failedTests: run.failedTests,
    totalDurationMs: dur,
    rps: Number(((run.totalRequests / dur) * 1000).toFixed(2)),
    minMs: latencies[0] ?? 0,
    avgMs: avg(latencies),
    p50Ms: pct(latencies, 50),
    p95Ms: pct(latencies, 95),
    p99Ms: pct(latencies, 99),
    maxMs: latencies[latencies.length - 1] ?? 0,
    totalBytes: 0,
    statusCounts,
    endpoints,
  };
}

export function RunnerPage({ project }: { project: ProjectData }) {
  const [collectionId, setCollectionId] = useState(project.collections[0]?.id ?? '');
  const [folderId, setFolderId] = useState('');
  const [iterations, setIterations] = useState(1);
  const [concurrency, setConcurrency] = useState(1);
  const [delayMs, setDelayMs] = useState(0);
  const [dataJson, setDataJson] = useState('');
  const [running, setRunning] = useState(false);

  const [runResult, setRunResult] = useState<CollectionRunResult | null>(null);
  const [stats, setStats] = useState<CollectionBenchmarkResult | null>(null);
  const [viewTab, setViewTab] = useState<'charts' | 'log'>('charts');
  const [epFilter, setEpFilter] = useState('');
  const { notify } = useToast();

  const selectedCol = project.collections.find((c) => c.id === collectionId);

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

    setRunning(true);
    try {
      if (concurrency > 1 && !folderId && !dataRows) {
        const bench = await api.runBenchmark({
          folderPath: project.folderPath,
          collectionId,
          iterations,
          concurrency,
        });
        setStats(bench.result);
        setRunResult(null);
        setViewTab('charts');
        notify(
          `Benchmark complete: ${bench.result.successRate}% success (${bench.result.rps} req/s)`,
          bench.result.failed > 0 ? 'error' : 'success'
        );
      } else {
        const res = await api.runCollection({
          folderPath: project.folderPath,
          collectionId,
          folderId: folderId || undefined,
          iterations,
          delayMs,
          dataRows,
        });
        setRunResult(res.result);
        setStats(buildStatsFromRun(res.result));
        notify(
          `Run complete: ${res.result.passedTests}/${res.result.totalTests} tests passed`,
          res.result.failedTests > 0 ? 'error' : 'success'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Collection run failed', 'error');
    } finally {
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

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-950 p-6 text-xs">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2.5">
            <ListChecks className="h-5 w-5 text-emerald-400" />
            <div>
              <h1 className="text-lg font-bold text-zinc-100">
                Collection Runner &amp; Performance Dashboard
              </h1>
              <p className="text-zinc-500">
                Run any collection or folder and inspect API latency charts, percentiles, status distribution, and{' '}
                <code className="text-zinc-300">pm.test</code> results.
              </p>
            </div>
          </div>

          {stats && (
            <div className="flex items-center gap-2">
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
            </div>
          )}
        </div>

        {/* Run Configuration */}
        <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <div className="grid grid-cols-4 gap-3">
            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-zinc-400">Collection</span>
              <select
                value={collectionId}
                onChange={(e) => {
                  setCollectionId(e.target.value);
                  setFolderId('');
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              >
                {project.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-zinc-400">Folder (optional)</span>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              >
                <option value="">Entire Collection</option>
                {(selectedCol?.folders ?? []).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Iterations (1–50)</span>
              <input
                type="number"
                min={1}
                max={50}
                value={iterations}
                onChange={(e) => setIterations(Number(e.target.value) || 1)}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-mono text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Concurrency (1–20)</span>
              <input
                type="number"
                min={1}
                max={20}
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value) || 1)}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-mono text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Delay (ms, sequential)</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={delayMs}
                onChange={(e) => setDelayMs(Number(e.target.value) || 0)}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-mono text-zinc-100"
              />
            </label>
          </div>

          <details className="rounded border border-zinc-800/80 bg-zinc-950/50 p-2.5">
            <summary className="cursor-pointer font-medium text-zinc-400">
              Data-Driven Rows (optional JSON array)
            </summary>
            <textarea
              rows={3}
              value={dataJson}
              onChange={(e) => setDataJson(e.target.value)}
              placeholder='[{"userId":"1"},{"userId":"2"}]'
              className="mt-2 w-full rounded border border-zinc-800 bg-zinc-900 p-2 font-mono text-zinc-100"
            />
          </details>

          <div className="flex items-center justify-between pt-1">
            <span className="font-mono text-[11px] text-zinc-500">
              CLI: node localpost.cjs run &lt;collection.json&gt;
            </span>
            <button
              type="button"
              disabled={running || !collectionId}
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {running ? 'Running...' : 'Run Collection'}
            </button>
          </div>
        </div>

        {/* Unified Stats, Charts & Run Log */}
        {stats && (
          <>
            <div className="grid grid-cols-6 gap-3">
              <KpiCard label="Total Calls" value={String(stats.totalRequests)} />
              <KpiCard
                label="Success Rate"
                value={`${stats.successRate}%`}
                accent={stats.successRate >= 95 ? 'text-emerald-400' : 'text-amber-400'}
              />
              <KpiCard label="Throughput" value={`${stats.rps} req/s`} accent="text-indigo-400" />
              <KpiCard label="Avg Latency" value={`${stats.avgMs} ms`} />
              <KpiCard label="p95 Latency" value={`${stats.p95Ms} ms`} accent="text-amber-400" />
              <KpiCard
                label="Tests Passed"
                value={
                  stats.totalTests > 0
                    ? `${stats.passedTests}/${stats.totalTests}`
                    : '—'
                }
                accent={stats.failedTests > 0 ? 'text-rose-400' : 'text-emerald-400'}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 px-4 py-2.5">
              <span className="font-semibold text-zinc-300">Status Distribution:</span>
              {Object.entries(stats.statusCounts).map(([code, count]) => (
                <span
                  key={code}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-0.5 font-mono text-zinc-200"
                >
                  {code}: <strong>{count}</strong>
                </span>
              ))}
              <span className="ml-auto font-mono text-zinc-400">
                Total Time: {stats.totalDurationMs} ms
              </span>
            </div>

            {/* View Toggle: Charts & Stats vs Execution Log */}
            <div className="flex items-center justify-between border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewTab('charts')}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 font-medium ${
                    viewTab === 'charts'
                      ? 'border-indigo-500 text-zinc-100'
                      : 'border-transparent text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  Charts &amp; Endpoint Stats ({sortedEndpoints.length})
                </button>
                {runResult && (
                  <button
                    type="button"
                    onClick={() => setViewTab('log')}
                    className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 font-medium ${
                      viewTab === 'log'
                        ? 'border-indigo-500 text-zinc-100'
                        : 'border-transparent text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    Step-by-Step Log ({runResult.items.length})
                  </button>
                )}
              </div>
              <input
                type="text"
                value={epFilter}
                onChange={(e) => setEpFilter(e.target.value)}
                placeholder="Filter endpoints..."
                className="mb-1 w-44 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200"
              />
            </div>

            {viewTab === 'charts' ? (
              <div className="flex flex-col gap-4">
                {/* Per-Endpoint Latency Bar Chart */}
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <h2 className="mb-3 font-semibold text-zinc-200">
                    Per-Endpoint Average Latency (slowest → fastest)
                  </h2>
                  <div className="flex flex-col gap-2.5">
                    {sortedEndpoints.map((ep) => {
                      const pct = Math.max(4, Math.round((ep.avgMs / maxEndpointMs) * 100));
                      const barColor =
                        ep.failCount > 0
                          ? 'bg-rose-500'
                          : ep.avgMs > stats.p95Ms
                            ? 'bg-amber-500'
                            : 'bg-indigo-500';
                      return (
                        <div key={ep.requestId} className="flex items-center gap-3">
                          <span
                            className={`w-12 shrink-0 font-mono font-bold ${methodColor(ep.method)}`}
                          >
                            {ep.method}
                          </span>
                          <span className="w-44 shrink-0 truncate text-zinc-200" title={ep.url}>
                            {ep.name}
                          </span>
                          <div className="h-4 flex-1 overflow-hidden rounded bg-zinc-900/80">
                            <div
                              style={{ width: `${pct}%` }}
                              className={`h-full rounded ${barColor} transition-all`}
                            />
                          </div>
                          <span className="w-20 shrink-0 text-right font-mono text-zinc-300">
                            {ep.avgMs} ms
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Endpoint Table */}
                <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/30">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 bg-zinc-900/80 text-left text-zinc-400">
                        <th className="px-3 py-2 font-medium">Method</th>
                        <th className="px-3 py-2 font-medium">Endpoint</th>
                        <th className="px-3 py-2 text-right font-medium">Calls</th>
                        <th className="px-3 py-2 text-right font-medium">OK / Fail</th>
                        <th className="px-3 py-2 text-right font-medium">Min</th>
                        <th className="px-3 py-2 text-right font-medium">Avg</th>
                        <th className="px-3 py-2 text-right font-medium">p95</th>
                        <th className="px-3 py-2 text-right font-medium">Max</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedEndpoints.map((ep) => (
                        <tr
                          key={ep.requestId}
                          className="border-b border-zinc-800/70 last:border-b-0 hover:bg-zinc-900/40"
                        >
                          <td className={`px-3 py-2 font-mono font-bold ${methodColor(ep.method)}`}>
                            {ep.method}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-zinc-200">{ep.name}</div>
                            <div className="max-w-xs truncate font-mono text-[10px] text-zinc-500">
                              {ep.url}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-300">{ep.count}</td>
                          <td className="px-3 py-2 text-right font-mono">
                            <span className="text-emerald-400">{ep.successCount}</span> /{' '}
                            <span className={ep.failCount > 0 ? 'text-rose-400' : 'text-zinc-500'}>
                              {ep.failCount}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-400">{ep.minMs}ms</td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-200">{ep.avgMs}ms</td>
                          <td className="px-3 py-2 text-right font-mono text-amber-400">{ep.p95Ms}ms</td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-400">{ep.maxMs}ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              runResult && (
                <div className="flex flex-col gap-1.5">
                  {runResult.items.map((item, idx) => (
                    <div
                      key={`${item.requestId}-${idx}`}
                      className="rounded border border-zinc-800/80 bg-zinc-950/60 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-zinc-500">
                            #{item.iteration}
                          </span>
                          <span className={`font-mono font-bold ${methodColor(item.method)}`}>
                            {item.method}
                          </span>
                          <span className="font-medium text-zinc-200">{item.name}</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <span
                            className={
                              item.status >= 200 && item.status < 400
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }
                          >
                            {item.status || 'ERR'}
                          </span>
                          <span className="text-zinc-500">{item.durationMs}ms</span>
                        </div>
                      </div>
                      {item.tests.length > 0 && (
                        <div className="mt-1.5 flex flex-col gap-1 pl-5">
                          {item.tests.map((t, ti) => (
                            <div
                              key={ti}
                              className={`flex items-center gap-1.5 text-[11px] ${
                                t.passed ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {t.passed ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              <span>{t.name}</span>
                              {t.error && <span className="text-rose-300">— {t.error}</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  accent = 'text-zinc-100',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</div>
      <div className={`mt-1 font-mono text-base font-bold ${accent}`}>{value}</div>
    </div>
  );
}
