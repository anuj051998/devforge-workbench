import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GitCompareArrows,
  Play,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { DataTable } from '../../components/shared/DataTable';
import type {
  Collection,
  CollectionFolder,
  HttpMethod,
  HttpRequestItem,
  ProjectData,
} from '../../../shared/types';
import type {
  ShadowReplayRequestItem,
  ShadowReplayResponse,
  ShadowReplayResultItem,
} from '../../../shared/workbenchTypes';
import { JsonHighlight } from '../../components/JsonHighlight';
import { ResizableSplit } from '../../components/ResizableSplit';
import { ToolHistoryDrawer } from '../../components/shared/ToolHistoryDrawer';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';
import { workbenchApi } from '../workbench/workbenchApi';

function flattenCollectionRequests(col: Collection): HttpRequestItem[] {
  const out: HttpRequestItem[] = [...col.requests];
  const walk = (f: CollectionFolder) => {
    out.push(...f.requests);
    for (const sub of f.folders) walk(sub);
  };
  for (const f of col.folders) walk(f);
  return out;
}

function parseQuickPaths(raw: string): ShadowReplayRequestItem[] {
  return raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const m = line.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i);
      const method = (m ? m[1].toUpperCase() : 'GET') as HttpMethod;
      const urlOrPath = m ? m[2].trim() : line;
      return {
        id: `quick-${idx}`,
        name: `${method} ${urlOrPath}`,
        method,
        urlOrPath,
      };
    });
}

export function ShadowReplayPanel({
  project,
  onOpenDeepDiff,
}: {
  project: ProjectData;
  onOpenDeepDiff?: (leftText: string, rightText: string) => void;
}) {
  const { notify } = useToast();
  const [sourceMode, setSourceMode] = useState<'collection' | 'proxy' | 'custom'>(
    project.collections.length > 0 ? 'collection' : 'custom'
  );
  const [collectionId, setCollectionId] = useState<string>(
    project.collections[0]?.id ?? ''
  );
  const [quickPaths, setQuickPaths] = useState<string>(
    'GET /api/health\nGET /api/users\nGET /api/orders'
  );
  const [proxyRequests, setProxyRequests] = useState<ShadowReplayRequestItem[]>([]);

  const [labelA, setLabelA] = usePersistedToolState('shadow-replay', 'labelA', 'Baseline (UAT)');
  const [baseUrlA, setBaseUrlA] = usePersistedToolState('shadow-replay', 'baseUrlA', 'http://127.0.0.1:4311');
  const [authA, setAuthA] = usePersistedToolState('shadow-replay', 'authA', '');

  const [labelB, setLabelB] = usePersistedToolState('shadow-replay', 'labelB', 'Shadow (Local)');
  const [baseUrlB, setBaseUrlB] = usePersistedToolState('shadow-replay', 'baseUrlB', 'http://127.0.0.1:4311');
  const [authB, setAuthB] = usePersistedToolState('shadow-replay', 'authB', '');

  const [ignoreFields, setIgnoreFields] = usePersistedToolState(
    'shadow-replay',
    'ignoreFields',
    'timestamp, createdAt, updatedAt, requestId, traceId'
  );

  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<ShadowReplayResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [verdictFilter, setVerdictFilter] = useState<
    'all' | 'breaking' | 'drift' | 'match'
  >('all');

  const selectedCollection = useMemo(
    () => project.collections.find((c) => c.id === collectionId) ?? null,
    [project.collections, collectionId]
  );

  const activeRequests: ShadowReplayRequestItem[] = useMemo(() => {
    if (sourceMode === 'collection' && selectedCollection) {
      return flattenCollectionRequests(selectedCollection).map((r) => ({
        id: r.id,
        name: r.name,
        method: r.method,
        urlOrPath: r.url,
        headers: Object.fromEntries(
          (r.headers ?? [])
            .filter((h) => h.enabled && h.key.trim())
            .map((h) => [h.key, h.value])
        ),
        body: r.body?.raw,
      }));
    }
    if (sourceMode === 'proxy') return proxyRequests;
    return parseQuickPaths(quickPaths);
  }, [sourceMode, selectedCollection, proxyRequests, quickPaths]);

  const loadFromProxy = async () => {
    try {
      const st = await workbenchApi.getProxyStatus();
      const mapped: ShadowReplayRequestItem[] = st.entries.map((e) => ({
        id: e.id,
        name: `${e.method} ${e.url}`,
        method: e.method,
        urlOrPath: e.url,
        headers: e.requestHeaders,
        body: e.requestBody || undefined,
      }));
      setProxyRequests(mapped);
      notify(`Loaded ${mapped.length} captured proxy requests`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load proxy entries', 'error');
    }
  };

  const applyEnvBaseUrl = (which: 'A' | 'B', envId: string) => {
    const env = selectedCollection?.environments?.find((e) => e.id === envId);
    if (!env) return;
    const baseVar = env.variables.find(
      (v) => v.enabled && /^(baseUrl|base_url|url|host)$/i.test(v.key.trim())
    );
    if (!baseVar?.value) {
      notify(`No baseUrl variable found in ${env.name}`, 'info');
      return;
    }
    if (which === 'A') {
      setBaseUrlA(baseVar.value);
      setLabelA(env.name);
    } else {
      setBaseUrlB(baseVar.value);
      setLabelB(env.name);
    }
  };

  const runReplay = async () => {
    if (!baseUrlA.trim() || !baseUrlB.trim()) {
      notify('Enter both Baseline and Shadow base URLs', 'error');
      return;
    }
    if (activeRequests.length === 0) {
      notify('No requests selected to replay', 'error');
      return;
    }
    setRunning(true);
    try {
      const res = await workbenchApi.runShadowReplay({
        baseUrlA: baseUrlA.trim(),
        baseUrlB: baseUrlB.trim(),
        labelA,
        labelB,
        headersA: authA.trim() ? { Authorization: authA.trim() } : undefined,
        headersB: authB.trim() ? { Authorization: authB.trim() } : undefined,
        ignoreFields: ignoreFields
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        requests: activeRequests,
      });
      setReport(res);
      setSelectedId(res.results[0]?.id ?? null);
      notify(
        `Replayed ${res.summary.total} requests: ${res.summary.matches} match, ${res.summary.breaking} breaking`,
        res.summary.breaking > 0 ? 'error' : 'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Shadow replay failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  const filteredResults = useMemo(() => {
    if (!report) return [];
    if (verdictFilter === 'all') return report.results;
    return report.results.filter((r) => r.verdict === verdictFilter);
  }, [report, verdictFilter]);

  const selectedResult: ShadowReplayResultItem | null = useMemo(
    () =>
      filteredResults.find((r) => r.id === selectedId) ??
      filteredResults[0] ??
      null,
    [filteredResults, selectedId]
  );

  const exportMarkdown = () => {
    if (!report) return;
    const lines = [
      `# Shadow Replay Parity Report`,
      `- **${labelA}**: \`${baseUrlA}\``,
      `- **${labelB}**: \`${baseUrlB}\``,
      `- **Summary**: ${report.summary.matches}/${report.summary.total} match | ${report.summary.drifts} drift | ${report.summary.breaking} breaking | Avg Δ ${report.summary.avgLatencyDeltaMs}ms`,
      '',
      '| Method | Path | Verdict | Status (A vs B) | Latency Δ | Diffs |',
      '|---|---|---|---|---|---|',
      ...report.results.map(
        (r) =>
          `| ${r.method} | \`${r.path}\` | ${r.verdict.toUpperCase()} | ${r.left.status} vs ${r.right.status} | ${r.latencyDeltaMs >= 0 ? `+${r.latencyDeltaMs}` : r.latencyDeltaMs}ms | ${r.diffs.length} |`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shadow-replay-report.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <GitCompareArrows className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-semibold text-zinc-100">
            Shadow Traffic Replay &amp; Parity Diff
          </span>
          <span className="rounded bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400">
            {activeRequests.length} request(s)
          </span>
          <ToolHistoryDrawer tool="shadow-replay" />
        </div>

        <div className="flex items-center gap-2">
          {report && (
            <button
              type="button"
              onClick={exportMarkdown}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" /> Export MD
            </button>
          )}
          <button
            type="button"
            onClick={runReplay}
            disabled={running}
            className="flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {running ? 'Replaying...' : 'Run Shadow Replay'}
          </button>
        </div>
      </div>

      {/* Config Strip */}
      <div className="grid grid-cols-1 gap-3 border-b border-zinc-800 bg-zinc-900/30 px-4 py-3 lg:grid-cols-3">
        {/* Source */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              1. Traffic Source
            </span>
            <div className="flex rounded border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
              {(['collection', 'proxy', 'custom'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSourceMode(m)}
                  className={`rounded px-2 py-0.5 capitalize ${
                    sourceMode === m
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {sourceMode === 'collection' && (
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
            >
              {project.collections.length === 0 ? (
                <option value="">No collections in project</option>
              ) : (
                project.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          )}

          {sourceMode === 'proxy' && (
            <button
              type="button"
              onClick={loadFromProxy}
              className="flex items-center justify-center gap-1.5 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Load Captured Proxy Traffic ({proxyRequests.length})
            </button>
          )}

          {sourceMode === 'custom' && (
            <textarea
              rows={2}
              value={quickPaths}
              onChange={(e) => setQuickPaths(e.target.value)}
              placeholder="GET /api/users"
              spellCheck={false}
              className="resize-none rounded border border-zinc-800 bg-zinc-950 p-1.5 font-mono text-[11px] text-zinc-200 focus:outline-none"
            />
          )}

          <input
            type="text"
            value={ignoreFields}
            onChange={(e) => setIgnoreFields(e.target.value)}
            placeholder="Ignore fields: timestamp, requestId..."
            title="Comma-separated JSON keys to ignore during parity diff"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-400 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        {/* Baseline A */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
              2. Baseline Target (A)
            </span>
            {selectedCollection && (selectedCollection.environments?.length ?? 0) > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyEnvBaseUrl('A', e.target.value);
                }}
                className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-300"
              >
                <option value="">Fill from Env...</option>
                {selectedCollection.environments!.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={labelA}
              onChange={(e) => setLabelA(e.target.value)}
              className="w-28 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
            />
            <input
              type="text"
              value={baseUrlA}
              onChange={(e) => setBaseUrlA(e.target.value)}
              placeholder="https://uat-api.internal"
              className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-200"
            />
          </div>
          <input
            type="text"
            value={authA}
            onChange={(e) => setAuthA(e.target.value)}
            placeholder="Optional Authorization header for A (e.g. Bearer ...)"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-400"
          />
        </div>

        {/* Shadow B */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              3. Shadow Target (B)
            </span>
            {selectedCollection && (selectedCollection.environments?.length ?? 0) > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyEnvBaseUrl('B', e.target.value);
                }}
                className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-300"
              >
                <option value="">Fill from Env...</option>
                {selectedCollection.environments!.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={labelB}
              onChange={(e) => setLabelB(e.target.value)}
              className="w-28 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
            />
            <input
              type="text"
              value={baseUrlB}
              onChange={(e) => setBaseUrlB(e.target.value)}
              placeholder="http://localhost:5000"
              className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-200"
            />
          </div>
          <input
            type="text"
            value={authB}
            onChange={(e) => setAuthB(e.target.value)}
            placeholder="Optional Authorization header for B (e.g. Bearer ...)"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-400"
          />
        </div>
      </div>

      {/* Summary KPI Bar */}
      {report && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-4 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-zinc-400">
              Total: <strong className="text-zinc-100">{report.summary.total}</strong>
            </span>
            <span className="flex items-center gap-1 text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Match: {report.summary.matches}
            </span>
            <span className="flex items-center gap-1 text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" /> Drift: {report.summary.drifts}
            </span>
            <span className="flex items-center gap-1 text-rose-400">
              <XCircle className="h-3.5 w-3.5" /> Breaking: {report.summary.breaking}
            </span>
            <span className="font-mono text-[11px] text-zinc-400">
              Avg Latency Δ:{' '}
              <strong
                className={
                  report.summary.avgLatencyDeltaMs <= 0
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }
              >
                {report.summary.avgLatencyDeltaMs >= 0
                  ? `+${report.summary.avgLatencyDeltaMs}ms`
                  : `${report.summary.avgLatencyDeltaMs}ms`}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-1">
            {(['all', 'breaking', 'drift', 'match'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setVerdictFilter(f)}
                className={`rounded px-2 py-0.5 text-[11px] capitalize ${
                  verdictFilter === f
                    ? 'bg-indigo-600 text-white'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results Split */}
      {!report ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-zinc-500">
          <GitCompareArrows className="h-8 w-8 text-zinc-600" />
          <p className="text-sm font-medium text-zinc-300">
            Replay live or collection traffic against two environments simultaneously
          </p>
          <p className="max-w-lg text-xs text-zinc-500">
            Detect breaking schema changes, missing fields, status mismatches, and latency
            regressions between UAT/Prod and your local dev server before pushing.
          </p>
        </div>
      ) : (
        <ResizableSplit
          storageKey="lp-split-shadow-replay"
          defaultRatio={38}
          left={
            <div className="flex h-full flex-col divide-y divide-zinc-800/70 overflow-auto">
              {filteredResults.map((r) => {
                const active = selectedResult?.id === r.id;
                const badgeCls =
                  r.verdict === 'match'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : r.verdict === 'drift'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-rose-500/15 text-rose-400';
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className={`flex flex-col gap-1 px-3 py-2.5 text-left transition ${
                      active ? 'bg-indigo-500/15' : 'hover:bg-zinc-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-200">
                          {r.method}
                        </span>
                        <span className="truncate font-mono text-xs text-zinc-200">
                          {r.path}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeCls}`}
                      >
                        {r.verdict}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                      <span>
                        Status: {r.left.status} vs {r.right.status}
                      </span>
                      <span>
                        {r.diffs.length} diff(s) · Δ{' '}
                        {r.latencyDeltaMs >= 0
                          ? `+${r.latencyDeltaMs}ms`
                          : `${r.latencyDeltaMs}ms`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          }
          right={
            selectedResult ? (
              <div className="flex h-full flex-col gap-3 overflow-auto p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-semibold text-zinc-100">
                      {selectedResult.method} {selectedResult.path}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {labelA}: {selectedResult.left.status} ({selectedResult.left.durationMs}ms) ·{' '}
                      {labelB}: {selectedResult.right.status} ({selectedResult.right.durationMs}ms)
                    </div>
                  </div>
                  {onOpenDeepDiff && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDeepDiff(
                          selectedResult.left.bodyText || '',
                          selectedResult.right.bodyText || ''
                        )
                      }
                      className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                    >
                      <GitCompareArrows className="h-3.5 w-3.5 text-amber-400" /> Open in Deep Diff
                    </button>
                  )}
                </div>

                {selectedResult.diffs.length > 0 ? (
                  <DataTable
                    data={selectedResult.diffs}
                    compact
                    defaultPageSize={25}
                    searchPlaceholder="Filter diffs..."
                    columns={[
                      { id: 'path', header: 'Path', accessor: (d) => d.path, cell: (d) => <span className="font-mono text-indigo-300 [html.light_&]:text-indigo-700">{d.path}</span> },
                      {
                        id: 'kind',
                        header: 'Kind',
                        accessor: (d) => d.kind,
                        cell: (d) => (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                              d.kind === 'missing_in_shadow' || d.kind === 'type_mismatch'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {d.kind}
                          </span>
                        ),
                      },
                      { id: 'leftVal', header: labelA, accessor: (d) => JSON.stringify(d.leftVal), cell: (d) => <span className="block max-w-xs truncate font-mono">{JSON.stringify(d.leftVal)}</span> },
                      { id: 'rightVal', header: labelB, accessor: (d) => JSON.stringify(d.rightVal), cell: (d) => <span className="block max-w-xs truncate font-mono">{JSON.stringify(d.rightVal)}</span> },
                    ]}
                  />
                ) : (
                  <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    Exact parity: no structural or value differences detected.
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                    <div className="mb-1.5 text-[11px] font-semibold text-sky-400">
                      {labelA} Response
                    </div>
                    <JsonHighlight
                      code={
                        selectedResult.left.error
                          ? selectedResult.left.error
                          : selectedResult.left.bodyText || '(empty)'
                      }
                    />
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                    <div className="mb-1.5 text-[11px] font-semibold text-emerald-400">
                      {labelB} Response
                    </div>
                    <JsonHighlight
                      code={
                        selectedResult.right.error
                          ? selectedResult.right.error
                          : selectedResult.right.bodyText || '(empty)'
                      }
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                Select a request to inspect parity diffs.
              </div>
            )
          }
        />
      )}
    </div>
  );
}
