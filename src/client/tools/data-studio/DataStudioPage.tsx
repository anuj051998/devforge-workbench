import {
  ArrowLeft,
  Braces,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  Download,
  Eye,
  FileCode,
  KeyRound,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Search,
  Server,
  Shield,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  DbConnectionProfile,
  DbQueryResult,
  DbSchemaTree,
  SavedSqlQuery,
} from '../../../shared/dbStudioTypes';
import { useToast } from '../../components/ToastProvider';
import { JsonQueryPanel } from './components/JsonQueryPanel';
import { dataStudioApi } from './dataStudioApi';

type DataStudioTab = 'query' | 'json-query' | 'import' | 'connections';

interface QueryEditorTab {
  id: string;
  title: string;
  sql: string;
  result: DbQueryResult | null;
  activeResultTab: 'results' | 'messages';
  activeResultSetIdx: number;
}

const DEFAULT_SQLITE_PROFILE: DbConnectionProfile = {
  id: 'default-memory',
  name: 'Local SQLite (:memory:)',
  engine: 'sqlite',
  sqlitePath: ':memory:',
  updatedAt: '',
};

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
  folderPath,
  onBackToDashboard,
  onOpenCommandPalette,
}: {
  folderPath: string;
  onBackToDashboard: () => void;
  onOpenCommandPalette: () => void;
}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<DataStudioTab>('query');
  const [connections, setConnections] = useState<DbConnectionProfile[]>([]);
  const [activeConn, setActiveConn] = useState<DbConnectionProfile>(DEFAULT_SQLITE_PROFILE);
  const [selectedDatabase, setSelectedDatabase] = useState<string | undefined>(undefined);
  const [schemaTree, setSchemaTree] = useState<DbSchemaTree>({
    databases: ['main'],
    currentDatabase: 'main',
    tables: [],
    views: [],
    procedures: [],
    functions: [],
  });
  const [savedQueries, setSavedQueries] = useState<SavedSqlQuery[]>([]);

  // Object Explorer expand & filter state
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    databases: true,
    tables: true,
    views: false,
    procedures: false,
    functions: false,
    saved: false,
  });
  const [objFilter, setObjFilter] = useState('');
  const [sectionFilters, setSectionFilters] = useState<Record<string, string>>({
    databases: '',
    tables: '',
    views: '',
    procedures: '',
    functions: '',
    saved: '',
  });

  // Multi-tab SQL Query Editor
  const [queryTabs, setQueryTabs] = useState<QueryEditorTab[]>([
    {
      id: 'q-1',
      title: 'SQLQuery1.sql',
      sql: 'SELECT * FROM sample_orders ORDER BY amount DESC;',
      result: null,
      activeResultTab: 'results',
      activeResultSetIdx: 0,
    },
  ]);
  const [activeQueryTabId, setActiveQueryTabId] = useState('q-1');
  const [running, setRunning] = useState(false);
  const [anonymize, setAnonymize] = useState(false);

  // Connection Editor Form
  const [connDraft, setConnDraft] = useState<Omit<DbConnectionProfile, 'id' | 'updatedAt'> & { id?: string }>({
    name: 'Local SQL Server',
    engine: 'mssql',
    connectionString: '',
    host: 'localhost',
    port: 1433,
    database: 'master',
    user: 'sa',
    password: '',
    encrypt: false,
    trustServerCertificate: true,
    sqlitePath: ':memory:',
  });
  const [testingConn, setTestingConn] = useState(false);

  // Import state
  const [importName, setImportName] = useState('uploaded_csv');
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importContent, setImportContent] = useState(
    'id,name,email,role\n1,Alice,alice@acme.com,admin\n2,Bob,bob@acme.com,dev'
  );

  const activeQueryTab =
    queryTabs.find((q) => q.id === activeQueryTabId) ?? queryTabs[0];

  const updateActiveQueryTab = useCallback(
    (patch: Partial<QueryEditorTab>) => {
      setQueryTabs((prev) =>
        prev.map((q) => (q.id === activeQueryTabId ? { ...q, ...patch } : q))
      );
    },
    [activeQueryTabId]
  );

  const refreshSchema = useCallback(
    async (conn = activeConn, db = selectedDatabase) => {
      try {
        const tree = await dataStudioApi.getSchemaTree(conn, db);
        setSchemaTree(tree);
        if (tree.currentDatabase) setSelectedDatabase(tree.currentDatabase);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Failed to load schema tree',
          'error'
        );
      }
    },
    [activeConn, selectedDatabase, notify]
  );

  const loadWorkspaceMeta = useCallback(async () => {
    try {
      const [connRes, qRes] = await Promise.all([
        dataStudioApi.listConnections(folderPath),
        dataStudioApi.listSavedQueries(folderPath),
      ]);
      setConnections(connRes.connections);
      setSavedQueries(qRes.queries);
    } catch {
      // ignore initial load error
    }
  }, [folderPath]);

  const handleRunSql = useCallback(
    async (sqlOverride?: string) => {
      const targetSql = sqlOverride ?? activeQueryTab.sql;
      setRunning(true);
      try {
        const res = await dataStudioApi.runQuery(
          targetSql,
          activeConn,
          selectedDatabase
        );
        updateActiveQueryTab({
          result: res,
          activeResultTab: res.error ? 'messages' : 'results',
          activeResultSetIdx: 0,
        });
        if (
          !res.error &&
          /^\s*(CREATE|DROP|ALTER|INSERT|UPDATE|DELETE)/i.test(targetSql)
        ) {
          await refreshSchema();
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Query failed', 'error');
      } finally {
        setRunning(false);
      }
    },
    [activeQueryTab.sql, activeConn, selectedDatabase, updateActiveQueryTab, refreshSchema, notify]
  );

  useEffect(() => {
    void loadWorkspaceMeta();
    void refreshSchema(DEFAULT_SQLITE_PROFILE, undefined);
    void handleRunSql('SELECT * FROM sample_orders ORDER BY amount DESC;');
  }, [folderPath]);

  const openQueryInNewTab = (title: string, sqlText: string, autoRun = false) => {
    const newId = `q-${Date.now()}`;
    setQueryTabs((prev) => [
      ...prev,
      {
        id: newId,
        title,
        sql: sqlText,
        result: null,
        activeResultTab: 'results',
        activeResultSetIdx: 0,
      },
    ]);
    setActiveQueryTabId(newId);
    setTab('query');
    if (autoRun) {
      setTimeout(() => {
        dataStudioApi
          .runQuery(sqlText, activeConn, selectedDatabase)
          .then((res) => {
            setQueryTabs((prev) =>
              prev.map((q) => (q.id === newId ? { ...q, result: res } : q))
            );
          })
          .catch(() => {});
      }, 0);
    }
  };

  const handleScriptObject = async (
    schema: string,
    name: string,
    kind: 'table' | 'view' | 'procedure' | 'function'
  ) => {
    try {
      const res = await dataStudioApi.getObjectDdl(
        activeConn,
        schema,
        name,
        kind,
        selectedDatabase
      );
      openQueryInNewTab(`DDL: ${name}.sql`, res.ddl, false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to script DDL', 'error');
    }
  };

  const handleSelectTop = (schema: string, name: string) => {
    const sqlText =
      activeConn.engine === 'mssql'
        ? `SELECT TOP (1000) * FROM [${schema}].[${name}];`
        : `SELECT * FROM "${name}" LIMIT 1000;`;
    openQueryInNewTab(`${name}.sql`, sqlText, true);
  };

  const handleSaveCurrentQuery = async () => {
    try {
      const res = await dataStudioApi.saveSqlQuery(folderPath, {
        name: activeQueryTab.title,
        sql: activeQueryTab.sql,
        connectionId: activeConn.id,
      });
      setSavedQueries((prev) => [
        res.query,
        ...prev.filter((q) => q.id !== res.query.id),
      ]);
      notify(`Saved query "${res.query.name}"`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save query failed', 'error');
    }
  };

  const handleSaveConnection = async () => {
    try {
      const res = await dataStudioApi.saveConnection(folderPath, connDraft);
      setConnections((prev) => [
        res.connection,
        ...prev.filter((c) => c.id !== res.connection.id),
      ]);
      setActiveConn(res.connection);
      setSelectedDatabase(res.connection.database);
      notify(`Saved connection "${res.connection.name}"`, 'success');
      setTab('query');
      await refreshSchema(res.connection, res.connection.database);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Failed to save connection',
        'error'
      );
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    try {
      const res = await dataStudioApi.testConnection({
        ...connDraft,
        id: connDraft.id || 'test',
        updatedAt: '',
      });
      if (res.ok) {
        notify(`Connected (${res.durationMs}ms): ${res.version}`, 'success');
      } else {
        notify(res.error || 'Connection failed', 'error');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Test failed', 'error');
    } finally {
      setTestingConn(false);
    }
  };

  const handleImport = async () => {
    try {
      const res = await dataStudioApi.importDataset(
        importName,
        importFormat,
        importContent
      );
      notify(`Imported ${res.rowCount} rows into "${res.tableName}"`, 'success');
      setActiveConn(DEFAULT_SQLITE_PROFILE);
      setSelectedDatabase('main');
      openQueryInNewTab(
        `${res.tableName}.sql`,
        `SELECT * FROM "${res.tableName}" LIMIT 100;`,
        true
      );
      await refreshSchema(DEFAULT_SQLITE_PROFILE, 'main');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed', 'error');
    }
  };

  const currentResult = activeQueryTab.result;
  const activeSet =
    currentResult?.resultSets?.[activeQueryTab.activeResultSetIdx] ??
    (currentResult
      ? { columns: currentResult.columns, rows: currentResult.rows }
      : null);

  const exportCsv = () => {
    if (!activeSet || activeSet.columns.length === 0) return;
    const header = activeSet.columns.join(',');
    const lines = activeSet.rows.map((row) =>
      activeSet.columns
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
          {(
            [
              ['query', 'SQL', 'SQL Query & Object Explorer', Database],
              ['json-query', 'JSON Q', 'JSON Query (SQL & JSONPath)', Braces],
              ['connections', 'Conns', 'Saved Connections (MSSQL / SQLite)', Plug],
              ['import', 'Import', 'CSV / JSON to SQLite', Upload],
            ] as const
          ).map(([id, shortLabel, title, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              title={title}
              className={`flex h-11 w-12 flex-col items-center justify-center rounded-lg text-[10px] transition ${
                tab === id
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="mt-0.5 font-medium">{shortLabel}</span>
            </button>
          ))}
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
        {/* Top Connection & Database Toolbar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-4 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Database className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-semibold text-zinc-100">Data Studio</span>
            <span className="text-zinc-600">·</span>

            <select
              value={activeConn.id}
              onChange={(e) => {
                const picked =
                  e.target.value === DEFAULT_SQLITE_PROFILE.id
                    ? DEFAULT_SQLITE_PROFILE
                    : connections.find((c) => c.id === e.target.value) ??
                      DEFAULT_SQLITE_PROFILE;
                setActiveConn(picked);
                setSelectedDatabase(picked.database);
                void refreshSchema(picked, picked.database);
              }}
              className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-100"
            >
              <option value={DEFAULT_SQLITE_PROFILE.id}>
                {DEFAULT_SQLITE_PROFILE.name}
              </option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.engine.toUpperCase()}] {c.name}
                </option>
              ))}
            </select>

            {schemaTree.databases.length > 0 && (
              <select
                value={selectedDatabase || schemaTree.currentDatabase || ''}
                onChange={(e) => {
                  const nextDb = e.target.value;
                  setSelectedDatabase(nextDb);
                  void refreshSchema(activeConn, nextDb);
                }}
                className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-xs text-emerald-300"
              >
                {schemaTree.databases.map((db) => (
                  <option key={db} value={db}>
                    DB: {db}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => refreshSchema()}
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              type="button"
              onClick={() => setTab('connections')}
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-indigo-300 hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" /> New Connection
            </button>
          </div>
          <span className="text-[11px] text-zinc-500">
            SQL Server (MSSQL) · SQLite · JSON Query
          </span>
        </header>

        {tab === 'json-query' ? (
          <JsonQueryPanel />
        ) : tab === 'connections' ? (
          <div className="grid flex-1 grid-cols-1 gap-6 overflow-auto p-6 lg:grid-cols-2">
            {/* Connection Form */}
            <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Add / Edit Database Connection
                  </h2>
                </div>
                <select
                  value={connDraft.engine}
                  onChange={(e) =>
                    setConnDraft({
                      ...connDraft,
                      engine: e.target.value as 'mssql' | 'sqlite',
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200"
                >
                  <option value="mssql">SQL Server (MSSQL)</option>
                  <option value="sqlite">SQLite File</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">
                  Connection Name
                </label>
                <input
                  type="text"
                  value={connDraft.name}
                  onChange={(e) =>
                    setConnDraft({ ...connDraft, name: e.target.value })
                  }
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100"
                />
              </div>

              {connDraft.engine === 'sqlite' ? (
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    SQLite File Path (or :memory:)
                  </label>
                  <input
                    type="text"
                    value={connDraft.sqlitePath || ''}
                    onChange={(e) =>
                      setConnDraft({ ...connDraft, sqlitePath: e.target.value })
                    }
                    placeholder="C:\data\app.db or :memory:"
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Connection String (optional — overrides fields below)
                    </label>
                    <input
                      type="text"
                      value={connDraft.connectionString || ''}
                      onChange={(e) =>
                        setConnDraft({
                          ...connDraft,
                          connectionString: e.target.value,
                        })
                      }
                      placeholder="Server=localhost,1433;Database=MyDb;User Id=sa;Password=...;Encrypt=false;TrustServerCertificate=true;"
                      className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="mb-1 block text-[11px] text-zinc-400">
                        Server / Host
                      </label>
                      <input
                        type="text"
                        value={connDraft.host || ''}
                        onChange={(e) =>
                          setConnDraft({ ...connDraft, host: e.target.value })
                        }
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-zinc-400">
                        Port
                      </label>
                      <input
                        type="number"
                        value={connDraft.port ?? 1433}
                        onChange={(e) =>
                          setConnDraft({
                            ...connDraft,
                            port: Number(e.target.value) || 1433,
                          })
                        }
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-zinc-400">
                        Database
                      </label>
                      <input
                        type="text"
                        value={connDraft.database || ''}
                        onChange={(e) =>
                          setConnDraft({ ...connDraft, database: e.target.value })
                        }
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-zinc-400">
                        Username
                      </label>
                      <input
                        type="text"
                        value={connDraft.user || ''}
                        onChange={(e) =>
                          setConnDraft({ ...connDraft, user: e.target.value })
                        }
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-zinc-400">
                        Password
                      </label>
                      <input
                        type="password"
                        value={connDraft.password || ''}
                        onChange={(e) =>
                          setConnDraft({ ...connDraft, password: e.target.value })
                        }
                        className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-zinc-300">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(connDraft.encrypt)}
                        onChange={(e) =>
                          setConnDraft({ ...connDraft, encrypt: e.target.checked })
                        }
                      />
                      <span>Encrypt TLS</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={connDraft.trustServerCertificate !== false}
                        onChange={(e) =>
                          setConnDraft({
                            ...connDraft,
                            trustServerCertificate: e.target.checked,
                          })
                        }
                      />
                      <span>Trust Server Certificate</span>
                    </label>
                  </div>
                </>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingConn}
                  className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                >
                  {testingConn ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveConnection}
                  className="rounded bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  Save &amp; Connect
                </button>
              </div>
            </div>

            {/* Saved Connections List */}
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
              <h2 className="text-sm font-semibold text-zinc-100">
                Saved Connection Strings ({connections.length})
              </h2>
              {connections.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No saved connections yet. Saved connections are stored inside your
                  project&apos;s <code className="text-zinc-300">.localpost-data-studio</code>{' '}
                  folder.
                </p>
              ) : (
                <div className="space-y-2">
                  {connections.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
                            {c.engine}
                          </span>
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {c.name}
                          </span>
                        </div>
                        <div className="mt-1 truncate font-mono text-[11px] text-zinc-500">
                          {c.engine === 'sqlite'
                            ? c.sqlitePath
                            : c.connectionString
                              ? c.connectionString.replace(/Password=[^;]*/i, 'Password=***')
                              : `${c.host}:${c.port ?? 1433} / ${c.database ?? 'master'}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConn(c);
                            setSelectedDatabase(c.database);
                            setTab('query');
                            void refreshSchema(c, c.database);
                          }}
                          className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                        >
                          Connect
                        </button>
                        <button
                          type="button"
                          onClick={() => setConnDraft(c)}
                          className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await dataStudioApi.deleteConnection(folderPath, c.id);
                            setConnections((prev) =>
                              prev.filter((x) => x.id !== c.id)
                            );
                          }}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : tab === 'import' ? (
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
            {/* SSMS Object Explorer */}
            <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-r border-zinc-800 bg-zinc-950 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Object Explorer
                </span>
              </div>

              {/* Global Object Search */}
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-zinc-500" />
                <input
                  type="text"
                  value={objFilter}
                  onChange={(e) => setObjFilter(e.target.value)}
                  placeholder="Search all objects..."
                  className="w-full rounded border border-zinc-800 bg-zinc-900 py-1 pl-6 pr-2 text-[11px] text-zinc-200 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {/* Databases */}
              {(() => {
                const gq = objFilter.trim().toLowerCase();
                const dq = (sectionFilters.databases || '').trim().toLowerCase();
                const filteredDbs = schemaTree.databases.filter((db) => {
                  const l = db.toLowerCase();
                  return (!gq || l.includes(gq)) && (!dq || l.includes(dq));
                });
                return (
                  <div className="mb-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenGroups((g) => ({ ...g, databases: !g.databases }))
                      }
                      className="flex w-full items-center gap-1.5 py-1 text-xs font-semibold text-zinc-200"
                    >
                      {openGroups.databases ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>Databases ({filteredDbs.length})</span>
                    </button>
                    {openGroups.databases && (
                      <div className="mt-1 space-y-1 pl-2">
                        <input
                          type="text"
                          value={sectionFilters.databases || ''}
                          onChange={(e) =>
                            setSectionFilters((f) => ({ ...f, databases: e.target.value }))
                          }
                          placeholder="Filter databases..."
                          className="mb-1 w-full rounded border border-zinc-800/80 bg-zinc-900/70 px-2 py-0.5 text-[10px] text-zinc-200 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                        />
                        {filteredDbs.map((db) => {
                          const isActive =
                            db === (selectedDatabase || schemaTree.currentDatabase);
                          return (
                            <button
                              key={db}
                              type="button"
                              onClick={() => {
                                setSelectedDatabase(db);
                                void refreshSchema(activeConn, db);
                              }}
                              className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left font-mono text-[11px] transition ${
                                isActive
                                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                              }`}
                            >
                              <Database className="h-3 w-3 shrink-0" />
                              <span className="truncate">{db}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Tables */}
              {(() => {
                const gq = objFilter.trim().toLowerCase();
                const tq = (sectionFilters.tables || '').trim().toLowerCase();
                const filteredTables = schemaTree.tables.filter((t) => {
                  const full = `${t.schema ?? ''}.${t.name}`.toLowerCase();
                  return (!gq || full.includes(gq)) && (!tq || full.includes(tq));
                });
                return (
                  <div className="mb-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenGroups((g) => ({ ...g, tables: !g.tables }))
                      }
                      className="flex w-full items-center gap-1.5 py-1 text-xs font-semibold text-zinc-200"
                    >
                      {openGroups.tables ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>Tables ({filteredTables.length})</span>
                    </button>
                    {openGroups.tables && (
                      <div className="mt-1 space-y-1.5 pl-2">
                        <input
                          type="text"
                          value={sectionFilters.tables || ''}
                          onChange={(e) =>
                            setSectionFilters((f) => ({ ...f, tables: e.target.value }))
                          }
                          placeholder="Filter tables..."
                          className="w-full rounded border border-zinc-800/80 bg-zinc-900/70 px-2 py-0.5 text-[10px] text-zinc-200 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                        />
                        {filteredTables.map((t) => (
                          <div
                            key={`${t.schema}.${t.name}`}
                            className="rounded border border-zinc-800/80 bg-zinc-900/40 p-2"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectTop(t.schema || 'dbo', t.name)
                                }
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold text-emerald-300 hover:underline"
                              >
                                <Table2 className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">
                                  {t.schema && t.schema !== 'main'
                                    ? `${t.schema}.${t.name}`
                                    : t.name}
                                </span>
                              </button>
                              <button
                                type="button"
                                title="Script CREATE TABLE"
                                onClick={() =>
                                  handleScriptObject(
                                    t.schema || 'dbo',
                                    t.name,
                                    'table'
                                  )
                                }
                                className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                              >
                                <Code2 className="h-3 w-3" />
                              </button>
                            </div>
                            <div className="mt-1 space-y-0.5 border-t border-zinc-800/60 pt-1">
                              {t.columns.map((c) => (
                                <div
                                  key={c.name}
                                  className="flex items-center justify-between font-mono text-[10px] text-zinc-400"
                                >
                                  <span className="flex items-center gap-1 truncate">
                                    {c.pk && (
                                      <KeyRound className="h-2.5 w-2.5 text-amber-400" />
                                    )}
                                    {c.name}
                                  </span>
                                  <span className="text-zinc-600">{c.type}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Views, Procedures, Functions */}
              {(
                [
                  ['views', 'Views', schemaTree.views, Eye],
                  ['procedures', 'Stored Procedures', schemaTree.procedures, FileCode],
                  ['functions', 'Functions', schemaTree.functions, Code2],
                ] as const
              ).map(([key, label, items, Icon]) => {
                const gq = objFilter.trim().toLowerCase();
                const sq = (sectionFilters[key] || '').trim().toLowerCase();
                const filtered = items.filter((o) => {
                  const full = `${o.schema}.${o.name}`.toLowerCase();
                  return (!gq || full.includes(gq)) && (!sq || full.includes(sq));
                });
                return (
                  <div key={key} className="mb-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenGroups((g) => ({ ...g, [key]: !g[key] }))
                      }
                      className="flex w-full items-center gap-1.5 py-1 text-xs font-semibold text-zinc-200"
                    >
                      {openGroups[key] ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {label} ({filtered.length})
                      </span>
                    </button>
                    {openGroups[key] && (
                      <div className="mt-1 space-y-1 pl-2">
                        <input
                          type="text"
                          value={sectionFilters[key] || ''}
                          onChange={(e) =>
                            setSectionFilters((f) => ({
                              ...f,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder={`Filter ${label.toLowerCase()}...`}
                          className="w-full rounded border border-zinc-800/80 bg-zinc-900/70 px-2 py-0.5 text-[10px] text-zinc-200 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                        />
                        {filtered.map((o) => (
                          <div
                            key={`${o.schema}.${o.name}`}
                            className="flex items-center justify-between rounded px-1.5 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <Icon className="h-3 w-3 shrink-0 text-sky-400" />
                              <span className="truncate">
                                {o.schema}.{o.name}
                              </span>
                            </span>
                            <button
                              type="button"
                              title="View Definition / Script"
                              onClick={() =>
                                handleScriptObject(o.schema, o.name, o.kind)
                              }
                              className="rounded px-1 text-[10px] text-indigo-400 hover:bg-zinc-800"
                            >
                              DDL
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Saved Queries */}
              {(() => {
                const gq = objFilter.trim().toLowerCase();
                const qf = (sectionFilters.saved || '').trim().toLowerCase();
                const filteredSaved = savedQueries.filter((sq) => {
                  const l = sq.name.toLowerCase();
                  return (!gq || l.includes(gq)) && (!qf || l.includes(qf));
                });
                return (
                  <div className="mt-3 border-t border-zinc-800 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenGroups((g) => ({ ...g, saved: !g.saved }))
                      }
                      className="flex w-full items-center gap-1.5 py-1 text-xs font-semibold text-zinc-200"
                    >
                      {openGroups.saved ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>Saved Queries ({filteredSaved.length})</span>
                    </button>
                    {openGroups.saved && (
                      <div className="mt-1 space-y-1 pl-2">
                        <input
                          type="text"
                          value={sectionFilters.saved || ''}
                          onChange={(e) =>
                            setSectionFilters((f) => ({
                              ...f,
                              saved: e.target.value,
                            }))
                          }
                          placeholder="Filter saved queries..."
                          className="w-full rounded border border-zinc-800/80 bg-zinc-900/70 px-2 py-0.5 text-[10px] text-zinc-200 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                        />
                        {filteredSaved.map((sq) => (
                      <div
                        key={sq.id}
                        className="flex items-center justify-between rounded px-1.5 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
                      >
                        <button
                          type="button"
                          onClick={() => openQueryInNewTab(sq.name, sq.sql, false)}
                          className="truncate text-left hover:text-white"
                        >
                          {sq.name}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await dataStudioApi.deleteSavedQuery(folderPath, sq.id);
                            setSavedQueries((prev) =>
                              prev.filter((x) => x.id !== sq.id)
                            );
                          }}
                          className="text-zinc-600 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </aside>

            {/* Multi-Tab SQL Editor + Results / Messages */}
            <div className="flex flex-1 flex-col overflow-hidden">
              {/* Query Tabs Bar */}
              <div className="flex items-center gap-1 overflow-x-auto border-b border-zinc-800 bg-zinc-900/50 px-2 pt-1.5">
                {queryTabs.map((qt) => (
                  <div
                    key={qt.id}
                    onClick={() => setActiveQueryTabId(qt.id)}
                    className={`flex cursor-pointer items-center gap-2 rounded-t border border-b-0 px-3 py-1 text-xs ${
                      qt.id === activeQueryTabId
                        ? 'border-zinc-700 bg-zinc-950 text-zinc-100'
                        : 'border-transparent text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <span>{qt.title}</span>
                    {queryTabs.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQueryTabs((prev) => {
                            const next = prev.filter((x) => x.id !== qt.id);
                            if (activeQueryTabId === qt.id && next[0]) {
                              setActiveQueryTabId(next[0].id);
                            }
                            return next;
                          });
                        }}
                        className="text-zinc-500 hover:text-zinc-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    openQueryInNewTab(
                      `SQLQuery${queryTabs.length + 1}.sql`,
                      '',
                      false
                    )
                  }
                  className="mb-1 rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                  title="New Query Tab"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* SQL Input */}
              <div className="flex flex-col border-b border-zinc-800 bg-zinc-950 p-3">
                <textarea
                  value={activeQueryTab.sql}
                  onChange={(e) =>
                    updateActiveQueryTab({ sql: e.target.value })
                  }
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleRunSql();
                    }
                  }}
                  rows={6}
                  spellCheck={false}
                  className="w-full resize-none rounded border border-zinc-800 bg-zinc-900/60 p-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRunSql()}
                      disabled={running}
                      className="flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {running ? 'Executing...' : 'Execute (Ctrl+Enter)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCurrentQuery}
                      className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                    >
                      <Save className="h-3.5 w-3.5" /> Save Query
                    </button>
                    {currentResult && !currentResult.error && (
                      <span className="font-mono text-[11px] text-zinc-400">
                        {activeSet?.rows.length ?? 0} row(s) ·{' '}
                        {currentResult.durationMs}ms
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
                      onClick={() => {
                        if (!activeSet) return;
                        navigator.clipboard.writeText(
                          JSON.stringify(activeSet.rows, null, 2)
                        );
                        notify('Copied result rows as JSON', 'success');
                      }}
                      disabled={!activeSet || activeSet.rows.length === 0}
                      className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <Copy className="h-3.5 w-3.5" /> JSON
                    </button>
                    <button
                      type="button"
                      onClick={exportCsv}
                      disabled={!activeSet || activeSet.columns.length === 0}
                      className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV
                    </button>
                  </div>
                </div>
              </div>

              {/* Results / Messages Sub-Tabs */}
              <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/30 px-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveQueryTab({ activeResultTab: 'results' })
                    }
                    className={`border-b-2 px-2 py-1.5 text-xs font-medium ${
                      activeQueryTab.activeResultTab === 'results'
                        ? 'border-emerald-500 text-emerald-300'
                        : 'border-transparent text-zinc-400'
                    }`}
                  >
                    Results
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveQueryTab({ activeResultTab: 'messages' })
                    }
                    className={`border-b-2 px-2 py-1.5 text-xs font-medium ${
                      activeQueryTab.activeResultTab === 'messages'
                        ? 'border-emerald-500 text-emerald-300'
                        : 'border-transparent text-zinc-400'
                    }`}
                  >
                    Messages
                  </button>
                </div>

                {currentResult?.resultSets &&
                  currentResult.resultSets.length > 1 && (
                    <div className="flex items-center gap-1 text-[11px]">
                      {currentResult.resultSets.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            updateActiveQueryTab({ activeResultSetIdx: idx })
                          }
                          className={`rounded px-2 py-0.5 ${
                            activeQueryTab.activeResultSetIdx === idx
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          Set {idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
              </div>

              {/* Results / Messages Body */}
              <div className="flex-1 overflow-auto p-3">
                {activeQueryTab.activeResultTab === 'messages' ? (
                  <div className="space-y-1.5 font-mono text-xs">
                    {currentResult?.error && (
                      <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 text-rose-300">
                        {currentResult.error}
                      </div>
                    )}
                    {(currentResult?.messages ?? []).map((m, i) => (
                      <div key={i} className="text-zinc-300">
                        {m}
                      </div>
                    ))}
                    {!currentResult?.error &&
                      (!currentResult?.messages ||
                        currentResult.messages.length === 0) && (
                        <p className="text-zinc-500">No messages.</p>
                      )}
                  </div>
                ) : currentResult?.error ? (
                  <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                    {currentResult.error}
                  </div>
                ) : activeSet && activeSet.columns.length > 0 ? (
                  <div className="overflow-auto rounded-lg border border-zinc-800">
                    <table className="w-full border-collapse text-left font-mono text-xs">
                      <thead className="bg-zinc-900 text-[11px] text-zinc-300">
                        <tr>
                          {activeSet.columns.map((c) => (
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
                        {activeSet.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-zinc-900/50">
                            {activeSet.columns.map((c) => (
                              <td
                                key={c}
                                className="border-b border-r border-zinc-800/70 px-3 py-1.5 text-zinc-200"
                              >
                                {anonymize
                                  ? maskValue(c, row[c])
                                  : row[c] === null || row[c] === undefined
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
                  <p className="text-xs text-zinc-500">
                    Execute a SQL query to view results.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
