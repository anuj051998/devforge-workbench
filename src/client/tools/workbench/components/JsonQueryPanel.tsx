import { Braces, Download, Play, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { JsonQueryResult } from '../../../../shared/workbenchTypes';
import { useToast } from '../../../components/ToastProvider';
import { workbenchApi } from '../workbenchApi';

const SAMPLE_JSON = `[
  { "id": 1, "service": "auth-api", "env": "prod", "latencyMs": 42, "status": 200 },
  { "id": 2, "service": "orders-api", "env": "prod", "latencyMs": 310, "status": 500 },
  { "id": 3, "service": "orders-api", "env": "uat", "latencyMs": 95, "status": 200 },
  { "id": 4, "service": "billing-api", "env": "prod", "latencyMs": 180, "status": 200 }
]`;

export function JsonQueryPanel({
  initialJson,
  seedKey,
}: {
  initialJson?: string;
  seedKey?: number;
}) {
  const { notify } = useToast();
  const [jsonText, setJsonText] = useState(initialJson || SAMPLE_JSON);
  const [mode, setMode] = useState<'sql' | 'jsonpath'>('sql');

  useEffect(() => {
    if (initialJson) {
      setJsonText(initialJson);
    }
  }, [initialJson, seedKey]);
  const [queryExpr, setQueryExpr] = useState(
    "SELECT service, COUNT(*) AS calls, ROUND(AVG(latencyMs), 1) AS avg_ms FROM data WHERE env = 'prod' GROUP BY service ORDER BY avg_ms DESC;"
  );
  const [view, setView] = useState<'table' | 'json'>('table');
  const [result, setResult] = useState<JsonQueryResult | null>(null);
  const [running, setRunning] = useState(false);

  const runJsonQuery = async () => {
    setRunning(true);
    try {
      const res = await workbenchApi.queryJson(jsonText, mode, queryExpr);
      setResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'JSON query failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  const exportCsv = () => {
    if (!result || result.columns.length === 0) return;
    const header = result.columns.join(',');
    const rows = result.rows.map((r) =>
      result.columns
        .map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'json-query-result.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Braces className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold text-zinc-100">JSON Query</span>
          <div className="ml-2 flex rounded-md border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setMode('sql');
                setQueryExpr('SELECT * FROM data LIMIT 50;');
              }}
              className={`rounded px-2.5 py-0.5 font-medium ${
                mode === 'sql'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              SQL over JSON
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('jsonpath');
                setQueryExpr('$[*]');
              }}
              className={`rounded px-2.5 py-0.5 font-medium ${
                mode === 'jsonpath'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              JSONPath
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800">
            <Upload className="h-3.5 w-3.5" />
            <span>Load File</span>
            <input
              type="file"
              accept=".json,.txt"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setJsonText(await file.text());
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setView(view === 'table' ? 'json' : 'table')}
            className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            View: {view === 'table' ? 'Table' : 'Raw JSON'}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!result || result.columns.length === 0}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-2">
        <div className="flex flex-col border-r border-zinc-800">
          <div className="bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
            Source JSON Payload (queried as table <code className="text-indigo-300">data</code> in SQL mode)
          </div>
          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            spellCheck={false}
            className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
          />
        </div>

        <div className="flex flex-col overflow-hidden">
          <div className="border-b border-zinc-800 bg-zinc-950 p-3">
            <textarea
              value={queryExpr}
              onChange={(e) => setQueryExpr(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void runJsonQuery();
                }
              }}
              rows={3}
              spellCheck={false}
              placeholder={
                mode === 'sql'
                  ? 'SELECT * FROM data WHERE ...'
                  : '$.items[*].sku'
              }
              className="w-full resize-none rounded border border-zinc-800 bg-zinc-900/60 p-2.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={runJsonQuery}
                disabled={running}
                className="flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {running ? 'Running...' : 'Run JSON Query (Ctrl+Enter)'}
              </button>
              {result && !result.error && (
                <span className="font-mono text-[11px] text-zinc-400">
                  {result.rowCount} row(s) · {result.durationMs}ms
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-auto p-3">
            {result?.error ? (
              <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                {result.error}
              </div>
            ) : !result ? (
              <p className="text-xs text-zinc-500">
                Run a SQL or JSONPath query to inspect results.
              </p>
            ) : view === 'json' ? (
              <pre className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-emerald-300">
                {JSON.stringify(result.rawResult ?? result.rows, null, 2)}
              </pre>
            ) : result.columns.length > 0 ? (
              <div className="overflow-auto rounded-lg border border-zinc-800">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="bg-zinc-900 text-[11px] text-zinc-300">
                    <tr>
                      {result.columns.map((c) => (
                        <th
                          key={c}
                          className="border-b border-r border-zinc-800 px-3 py-2 font-semibold"
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row, i) => (
                      <tr key={i} className="hover:bg-zinc-900/50">
                        {result.columns.map((c) => (
                          <td
                            key={c}
                            className="border-b border-r border-zinc-800/70 px-3 py-1.5 text-zinc-200"
                          >
                            {row[c] === null || row[c] === undefined
                              ? 'NULL'
                              : typeof row[c] === 'object'
                                ? JSON.stringify(row[c])
                                : String(row[c])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">0 rows returned.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
