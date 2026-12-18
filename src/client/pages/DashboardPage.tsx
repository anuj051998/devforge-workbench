import { BarChart3, Download, Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CollectionBenchmarkResult, ProjectData } from '../../shared/types';
import { api } from '../api';
import { methodColor } from '../components/Sidebar';
import { useToast } from '../components/ToastProvider';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DashboardPage({ project }: { project: ProjectData }) {
  const [collectionId, setCollectionId] = useState(project.collections[0]?.id ?? '');
  const [iterations, setIterations] = useState(3);
  const [concurrency, setConcurrency] = useState(2);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CollectionBenchmarkResult | null>(null);
  const { notify } = useToast();

  const sortedEndpoints = useMemo(() => {
    if (!result) return [];
    return [...result.endpoints].sort((a, b) => b.avgMs - a.avgMs);
  }, [result]);

  const maxEndpointMs = useMemo(() => {
    return Math.max(1, ...sortedEndpoints.map((e) => e.avgMs));
  }, [sortedEndpoints]);

  const handleRun = async () => {
    if (!collectionId) return;
    setRunning(true);
    try {
      const res = await api.runBenchmark({
        folderPath: project.folderPath,
        collectionId,
        iterations,
        concurrency,
      });
      setResult(res.result);
      notify(
        `Benchmark finished: ${res.result.successRate}% success (${res.result.rps} req/s)`,
        res.result.failed > 0 ? 'error' : 'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Benchmark failed', 'error');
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
    if (!result) return;
    const header = 'Method,Endpoint,URL,Calls,Success,Fail,Min(ms),Avg(ms),p95(ms),Max(ms),AvgBytes\n';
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
          e.avgBytes,
        ].join(',')
      )
      .join('\n');
    downloadFile('api-benchmark.csv', header + rows, 'text/csv');
    notify('Exported CSV report', 'success');
  };

  const exportMarkdown = () => {
    if (!result) return;
    const lines = [
      `# API Performance Report — ${result.collectionName}`,
      '',
      `- **Total Requests:** ${result.totalRequests} (${result.successRate}% success)`,
      `- **Throughput:** ${result.rps} req/s`,
      `- **Latency:** Avg ${result.avgMs}ms | p50 ${result.p50Ms}ms | p95 ${result.p95Ms}ms | p99 ${result.p99Ms}ms`,
      `- **Tests:** ${result.passedTests}/${result.totalTests} passed`,
      '',
      '| Method | Endpoint | Calls | Avg (ms) | p95 (ms) | Max (ms) | Success |',
      '|---|---|---:|---:|---:|---:|---:|',
      ...sortedEndpoints.map(
        (e) =>
          `| ${e.method} | ${e.name} | ${e.count} | ${e.avgMs} | ${e.p95Ms} | ${e.maxMs} | ${e.successCount}/${e.count} |`
      ),
    ];
    downloadFile('api-benchmark.md', lines.join('\n'), 'text/markdown');
    notify('Exported Markdown report', 'success');
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-950 p-6 text-xs">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-indigo-400" />
            <div>
              <h1 className="text-lg font-bold text-zinc-100">
                API Performance & Statistics Dashboard
              </h1>
              <p className="text-zinc-500">
                Run an entire collection and analyze latency percentiles, throughput, and endpoint reliability.
              </p>
            </div>
          </div>

          {result && (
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

        {/* Benchmark Controls */}
        <div className="grid grid-cols-4 items-end gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <label className="col-span-2 flex flex-col gap-1">
            <span className="text-zinc-400">Collection</span>
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
            >
              {project.collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-zinc-400">Iterations (1–50)</span>
            <input
              type="number"
              min={1}
              max={50}
              value={iterations}
              onChange={(e) => setIterations(Number(e.target.value) || 1)}
              className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
            />
          </label>

          <div className="flex items-end gap-2">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-zinc-400">Concurrency</span>
              <input
                type="number"
                min={1}
                max={20}
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value) || 1)}
                className="w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </label>
            <button
              type="button"
              disabled={running || !collectionId}
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {running ? 'Running...' : 'Run Benchmark'}
            </button>
          </div>
        </div>

        {result && (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-6 gap-3">
              <KpiCard label="Total Calls" value={String(result.totalRequests)} />
              <KpiCard
                label="Success Rate"
                value={`${result.successRate}%`}
                accent={result.successRate >= 95 ? 'text-emerald-400' : 'text-amber-400'}
              />
              <KpiCard label="Throughput" value={`${result.rps} req/s`} accent="text-indigo-400" />
              <KpiCard label="Avg Latency" value={`${result.avgMs} ms`} />
              <KpiCard label="p95 Latency" value={`${result.p95Ms} ms`} accent="text-amber-400" />
              <KpiCard label="Data Total" value={formatBytes(result.totalBytes)} />
            </div>

            {/* Status Code Distribution */}
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 px-4 py-3">
              <span className="font-semibold text-zinc-300">Status Distribution:</span>
              {Object.entries(result.statusCounts).map(([code, count]) => (
                <span
                  key={code}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-zinc-200"
                >
                  {code}: <strong>{count}</strong>
                </span>
              ))}
              {result.totalTests > 0 && (
                <span className="ml-auto font-mono text-zinc-300">
                  Assertions:{' '}
                  <span className="text-emerald-400">{result.passedTests} passed</span> /{' '}
                  <span className={result.failedTests > 0 ? 'text-rose-400' : 'text-zinc-400'}>
                    {result.failedTests} failed
                  </span>
                </span>
              )}
            </div>

            {/* Per-API Latency Bar Chart */}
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
                      : ep.avgMs > result.p95Ms
                        ? 'bg-amber-500'
                        : 'bg-indigo-500';
                  return (
                    <div key={ep.requestId} className="flex items-center gap-3">
                      <span className={`w-12 shrink-0 font-mono font-bold ${methodColor(ep.method)}`}>
                        {ep.method}
                      </span>
                      <span className="w-44 shrink-0 truncate text-zinc-200" title={ep.url}>
                        {ep.name}
                      </span>
                      <div className="flex-1 overflow-hidden rounded bg-zinc-900/80 h-4">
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

            {/* Detailed Endpoint Table */}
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
                    <th className="px-3 py-2 text-right font-medium">Avg Size</th>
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
                      <td className="px-3 py-2 text-right font-mono text-zinc-400">
                        {formatBytes(ep.avgBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
