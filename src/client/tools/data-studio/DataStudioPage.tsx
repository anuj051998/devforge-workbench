import {
  ArrowLeft,
  Database,
  Download,
  Play,
  RefreshCw,
  Search,
  Shield,
  Table2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { DbQueryResult, DbTableInfo } from '../../../shared/dbStudioTypes';
import { useToast } from '../../components/ToastProvider';
import { dataStudioApi } from './dataStudioApi';

type DataStudioTab = 'query' | 'import';

function maskValue(colName: string, val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/email/i.test(colName)) {
    return str.replace(/^([^@]{1,2})[^@]*(@.*)$/, '$1***$2');
  }
  if (/phone|mobile|ssn|token|secret|password/i.test(colName)) {
    return '***REDACTED***';
  }
  return str;
}

export function DataStudioPage({
  onBackToDashboard,
  onOpenCommandPalette,
}: {
  onBackToDashboard: () => void;
  onOpenCommandPalette: () => void;
}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<DataStudioTab>('query');
  const [dbPath, setDbPath] = useState(':memory:');
  const [tables, setTables] = useState<DbTableInfo[]>([]);
  const [sql, setSql] = useState('SELECT * FROM sample_orders ORDER BY amount DESC;');
  const [result, setResult] = useState<DbQueryResult | null>(null);
  const [running, setRunning] = useState(false);
  const [anonymize, setAnonymize] = useState(false);

  // Import state
  const [importName, setImportName] = useState('uploaded_csv');
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importContent, setImportContent] = useState(
    'id,name,email,role\n1,Alice,alice@acme.com,admin\n2,Bob,bob@acme.com,dev'
  );

  const refreshTables = useCallback(async () => {
    try {
      const res = await dataStudioApi.listTables(dbPath);
      setTables(res.tables);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load tables', 'error');
    }
  }, [dbPath, notify]);

  const handleRun = useCallback(async () => {
    setRunning(true);
    try {
      const res = await dataStudioApi.runQuery(sql, dbPath);
      setResult(res);
      if (!res.error && /^\s*(CREATE|DROP|ALTER|INSERT|UPDATE|DELETE)/i.test(sql)) {
        await refreshTables();
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Query failed', 'error');
    } finally {
      setRunning(false);
    }
  }, [sql, dbPath, refreshTables, notify]);

  useEffect(() => {
    void refreshTables();
    void handleRun();
  }, []);

  const handleImport = async () => {
    try {
      const res = await dataStudioApi.importDataset(importName, importFormat, importContent);
      notify(`Imported ${res.rowCount} rows into "${res.tableName}"`, 'success');
      setDbPath(':memory:');
      setSql(`SELECT * FROM "${res.tableName}" LIMIT 100;`);
      setTab('query');
      await refreshTables();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed', 'error');
    }
  };

  const exportCsv = () => {
    if (!result || result.columns.length === 0) return;
    const header = result.columns.join(',');
    const lines = result.rows.map((row) =>
      result.columns
        .map((c) => {
          const raw = anonymize ? maskValue(c, row[c]) : row[c] ?? '';
          const s = String(raw).replace(/"/g, '""');
          return `"${s}"`;
        })
        .join(',')
    );
    const blob = new Blob([[header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = anonymize ? 'query-result-anonymized.csv' : 'query-result.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Isolated Data Studio Left Rail */}
      <nav className="flex w-16 shrink-0 flex-col items-center justify-between border-r border-zinc-800 bg-zinc-950 py-3">
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={onBackToDashboard}
            title="Back to All Tools (Alt+1)"
            className="mb-2 flex h-10 w-12 flex-col items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-[10px] text-zinc-300 hover:border-indigo-500/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="mt-0.5 font-medium">Tools</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('query')}
            className={`flex h-11 w-12 flex-col items-center justify-center rounded-lg text-[10px] transition ${
              tab === 'query'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200'
            }`}
          >
            <Database className="h-4 w-4" />
            <span className="mt-0.5 font-medium">Query</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`flex h-11 w-12 flex-col items-center justify-center rounded-lg text-[10px] transition ${
              tab === 'import'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200'
            }`}
          >
            <Upload className="h-4 w-4" />
            <span className="mt-0.5 font-medium">Import</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Quick Switcher (Ctrl+K)"
          className="flex h-10 w-12 flex-col items-center justify-center rounded-lg text-[10px] text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
        >
          <Search className="h-4 w-4" />
          <span className="mt-0.5 font-medium">Ctrl+K</span>
        </button>
      </nav>

      {/* Main Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-4 py-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-semibold text-zinc-100">Data Studio</span>
            <span className="text-zinc-600">·</span>
            <input
              type="text"
              value={dbPath}
              onChange={(e) => setDbPath(e.target.value)}
              placeholder=":memory: or C:\path\to\app.db"
              className="w-72 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={refreshTables}
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Connect
            </button>
          </div>
          <span className="text-[11px] text-zinc-500">
            Zero-Admin Built-in SQLite + CSV/JSON Engine
          </span>
        </header>

        {tab === 'import' ? (
          <div className="flex flex-1 flex-col gap-4 overflow-auto p-6">
            <div className="max-w-3xl space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
              <h2 className="text-sm font-semibold text-zinc-100">
                Import CSV or JSON into Queryable SQLite Table
              </h2>
              <div className="flex gap-3">
                <input
                  type="text"
                  value={importName}
                  onChange={(e) => setImportName(e.target.value)}
                  placeholder="Table name"
                  className="w-56 rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                />
                <select
                  value={importFormat}
                  onChange={(e) => setImportFormat(e.target.value as 'csv' | 'json')}
                  className="rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200"
                >
                  <option value="csv">CSV</option>
                  <option value="json">JSON Array</option>
                </select>
                <button
                  type="button"
                  onClick={handleImport}
                  className="rounded bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  Load into SQLite
                </button>
              </div>
              <textarea
                value={importContent}
                onChange={(e) => setImportContent(e.target.value)}
                rows={12}
                spellCheck={false}
                className="w-full rounded border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            {/* Schema Browser */}
            <aside className="w-60 shrink-0 overflow-y-auto border-r border-zinc-800 bg-zinc-950 p-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Tables ({tables.length})
              </div>
              <div className="space-y-2">
                {tables.map((t) => (
                  <div
                    key={t.name}
                    className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-2"
                  >
                    <button
                      type="button"
                      onClick={() => setSql(`SELECT * FROM "${t.name}" LIMIT 100;`)}
                      className="flex w-full items-center justify-between text-left text-xs font-semibold text-emerald-300 hover:underline"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <Table2 className="h-3.5 w-3.5 shrink-0" />
                        {t.name}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {t.rowCount}
                      </span>
                    </button>
                    <div className="mt-1.5 space-y-0.5 border-t border-zinc-800/60 pt-1.5">
                      {t.columns.map((c) => (
                        <div
                          key={c.name}
                          className="flex items-center justify-between font-mono text-[10px] text-zinc-400"
                        >
                          <span className="truncate">{c.name}</span>
                          <span className="text-zinc-600">{c.type}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </aside>

            {/* SQL Editor + Grid */}
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="flex flex-col border-b border-zinc-800 bg-zinc-950 p-3">
                <textarea
                  value={sql}
                  onChange={(e) => setSql(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleRun();
                    }
                  }}
                  rows={5}
                  spellCheck={false}
                  className="w-full resize-none rounded border border-zinc-800 bg-zinc-900/60 p-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRun}
                      disabled={running}
                      className="flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {running ? 'Running...' : 'Run SQL (Ctrl+Enter)'}
                    </button>
                    {result && !result.error && (
                      <span className="font-mono text-[11px] text-zinc-400">
                        {result.rowCount} row(s) · {result.durationMs}ms
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={anonymize}
                        onChange={(e) => setAnonymize(e.target.checked)}
                      />
                      <Shield className="h-3.5 w-3.5 text-amber-400" />
                      <span>Anonymize PII</span>
                    </label>
                    <button
                      type="button"
                      onClick={exportCsv}
                      disabled={!result || result.columns.length === 0}
                      className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" /> Export CSV
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-auto p-3">
                {result?.error ? (
                  <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                    {result.error}
                  </div>
                ) : result && result.columns.length > 0 ? (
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
                        {result.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-zinc-900/50">
                            {result.columns.map((c) => (
                              <td
                                key={c}
                                className="border-b border-r border-zinc-800/70 px-3 py-1.5 text-zinc-200"
                              >
                                {anonymize
                                  ? maskValue(c, row[c])
                                  : row[c] === null
                                    ? 'NULL'
                                    : String(row[c])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">Run a SQL query to view results.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
