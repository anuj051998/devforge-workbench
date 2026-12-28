import {
  Check,
  Copy,
  Database,
  Download,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CodeEditor } from '../../components/CodeEditor';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import { LoadingSpinner } from '../../components/shared/LoadingSpinner';
import { Badge, Button, Input, ScrollArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';
import {
  flattenKeys,
  generateInsertSql,
  getByPath,
  inferSqlType,
  makeDummyRows,
  toSnakeCase,
  type FieldMapping,
  type SqlColType,
  type SqlDialect,
} from './sqlInsertGenerator';

interface SavedSqlPreset {
  id: string;
  name: string;
  payload: string;
  createdAt: string;
}

const SAMPLE_JSON = JSON.stringify(
  [
    {
      id: 1,
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      role: 'admin',
      isActive: true,
      balance: 1250.5,
      meta: { plan: 'pro' },
    },
    {
      id: 2,
      fullName: 'Maya Patel',
      email: 'maya@example.com',
      role: 'developer',
      isActive: false,
      balance: 420.0,
      meta: { plan: 'free' },
    },
  ],
  null,
  2
);

export function JsonToSqlPanel() {
  const { notify } = useToast();
  const { copiedKey, copy } = useClipboard(1200);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [presets, setPresets] = useState<SavedSqlPreset[]>([]);
  const [loadingPresets, setLoadingPresets] = useState(true);
  const [presetName, setPresetName] = useState('');

  const [jsonInput, setJsonInput] = useState(SAMPLE_JSON);
  const [tableName, setTableName] = useState('users');
  const [dialect, setDialect] = useState<SqlDialect>('postgres');
  const [batchSize, setBatchSize] = useState(100);
  const [includeCreateTable, setIncludeCreateTable] = useState(false);
  const [mappings, setMappings] = useState<FieldMapping[]>([]);

  const parsed = useMemo(() => {
    try {
      const val = JSON.parse(jsonInput);
      const rows: Array<Record<string, unknown>> = Array.isArray(val)
        ? val.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object' && !Array.isArray(x))
        : val && typeof val === 'object'
          ? [val as Record<string, unknown>]
          : [];
      return { rows, error: '' };
    } catch (err) {
      return { rows: [], error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  }, [jsonInput]);

  // Sync detected keys into mappings while preserving user renames/types
  useEffect(() => {
    if (parsed.rows.length === 0) return;
    const keySet = new Set<string>();
    for (const r of parsed.rows.slice(0, 25)) {
      for (const k of flattenKeys(r)) keySet.add(k);
    }
    setMappings((prev) => {
      const prevMap = new Map(prev.map((m) => [m.sourcePath, m]));
      return Array.from(keySet).map((k) => {
        const existing = prevMap.get(k);
        if (existing) return existing;
        const sample = parsed.rows.map((r) => getByPath(r, k)).find((v) => v !== undefined);
        return {
          sourcePath: k,
          columnName: toSnakeCase(k) || 'col',
          enabled: true,
          sqlType: inferSqlType(sample),
          fallbackExpr: 'NULL',
        };
      });
    });
  }, [parsed.rows]);

  const sqlOutput = useMemo(
    () =>
      generateInsertSql({
        rows: parsed.rows,
        tableName,
        dialect,
        mappings,
        batchSize,
        includeCreateTable,
      }),
    [parsed.rows, tableName, dialect, mappings, batchSize, includeCreateTable]
  );

  const loadPresets = useCallback(async () => {
    try {
      const res = await fetch('/api/json-to-sql/items');
      if (res.ok) {
        const data = (await res.json()) as { items?: SavedSqlPreset[] };
        setPresets(data.items ?? []);
      }
    } catch {
      // ignore offline
    } finally {
      setLoadingPresets(false);
    }
  }, []);

  useEffect(() => {
    void loadPresets();
  }, [loadPresets]);

  const handleSavePreset = useCallback(async () => {
    const finalName = presetName.trim() || `${tableName || 'table'} (${dialect})`;
    const payload = JSON.stringify({ tableName, dialect, batchSize, includeCreateTable, mappings, jsonInput });
    const res = await fetch('/api/json-to-sql/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: finalName, payload }),
    });
    if (res.ok) {
      const data = (await res.json()) as { item: SavedSqlPreset };
      setPresets((prev) => [data.item, ...prev]);
      setPresetName('');
      notify(`Saved preset "${finalName}"`, 'success');
    }
  }, [presetName, tableName, dialect, batchSize, includeCreateTable, mappings, jsonInput, notify]);

  useEffect(() => {
    const onSave = (e: Event) => {
      e.preventDefault();
      void handleSavePreset();
    };
    window.addEventListener('devforge:save', onSave);
    return () => window.removeEventListener('devforge:save', onSave);
  }, [handleSavePreset]);

  const handleGenerateBulk = (count: number) => {
    const rows = makeDummyRows(count, mappings);
    setJsonInput(JSON.stringify(rows, null, 2));
    notify(`Generated ${count} dummy rows for bulk INSERT`, 'success');
  };

  const handleDownloadSql = () => {
    const blob = new Blob([sqlOutput], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tableName || 'inserts'}.sql`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleUploadJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      setJsonInput(text);
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_]+/g, '_').toLowerCase();
      if (base) setTableName(base);
      JSON.parse(text);
      notify(`Loaded ${file.name}`, 'success');
    } catch (err) {
      notify(
        `Loaded ${file.name}, but JSON has syntax errors: ${err instanceof Error ? err.message : 'Invalid JSON'}`,
        'error'
      );
    }
  };

  const handleFormatJson = () => {
    try {
      const obj = JSON.parse(jsonInput);
      setJsonInput(JSON.stringify(obj, null, 2));
      notify('Formatted JSON', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid JSON', 'error');
    }
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-zinc-100">
      <CollapsibleSidePanel title="Mapping Presets" widthClass="w-60">
        <div className="space-y-2 border-b border-zinc-800 p-2.5 text-xs">
          <Input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Preset name..."
          />
          <Button size="sm" className="w-full" onClick={() => void handleSavePreset()}>
            <Plus className="h-3.5 w-3.5" />
            Save Mapping
          </Button>
        </div>
        <ScrollArea className="flex-1 p-2">
          {loadingPresets ? (
            <LoadingSpinner label="Loading presets..." />
          ) : presets.length === 0 ? (
            <div className="p-4 text-center text-xs text-zinc-500">No saved presets yet.</div>
          ) : (
            <div className="space-y-1.5">
              {presets.map((p) => (
                <div
                  key={p.id}
                  onClick={() => {
                    try {
                      const cfg = JSON.parse(p.payload) as {
                        tableName?: string;
                        dialect?: SqlDialect;
                        batchSize?: number;
                        includeCreateTable?: boolean;
                        mappings?: FieldMapping[];
                        jsonInput?: string;
                      };
                      if (cfg.tableName) setTableName(cfg.tableName);
                      if (cfg.dialect) setDialect(cfg.dialect);
                      if (cfg.batchSize) setBatchSize(cfg.batchSize);
                      if (cfg.includeCreateTable !== undefined) setIncludeCreateTable(cfg.includeCreateTable);
                      if (cfg.mappings) setMappings(cfg.mappings);
                      if (cfg.jsonInput) setJsonInput(cfg.jsonInput);
                      notify(`Loaded "${p.name}"`, 'info');
                    } catch {
                      notify('Could not parse preset', 'error');
                    }
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-2.5 py-2 text-xs hover:bg-zinc-900"
                >
                  <span className="truncate font-medium">{p.name}</span>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await fetch(`/api/json-to-sql/items/${encodeURIComponent(p.id)}`, {
                        method: 'DELETE',
                      });
                      setPresets((prev) => prev.filter((x) => x.id !== p.id));
                    }}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                    title="Delete preset"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CollapsibleSidePanel>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-semibold">JSON → SQL Insert</span>
            <Badge variant={parsed.error ? 'danger' : 'success'} className="text-[10px]">
              {parsed.error ? 'Invalid JSON' : `${parsed.rows.length} rows`}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1">
              <span className="text-zinc-400">Table:</span>
              <Input
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                className="h-7 w-28 font-mono text-xs"
              />
            </div>

            <select
              value={dialect}
              onChange={(e) => setDialect(e.target.value as SqlDialect)}
              aria-label="SQL Dialect"
              className="h-7 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200"
            >
              <option value="postgres">PostgreSQL</option>
              <option value="mysql">MySQL</option>
              <option value="mssql">MSSQL</option>
              <option value="sqlite">SQLite</option>
            </select>

            <div className="flex items-center gap-1">
              <span className="text-zinc-400">Batch:</span>
              <Input
                type="number"
                min={1}
                max={1000}
                value={batchSize}
                onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 100))}
                className="h-7 w-16 text-xs"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-1 text-zinc-300">
              <input
                type="checkbox"
                checked={includeCreateTable}
                onChange={(e) => setIncludeCreateTable(e.target.checked)}
              />
              CREATE TABLE
            </label>

            <Button size="sm" variant="secondary" onClick={() => handleGenerateBulk(10)}>
              <Wand2 className="h-3.5 w-3.5" />
              +10 Dummy
            </Button>
            <Button size="sm" variant="secondary" onClick={() => handleGenerateBulk(100)}>
              <Sparkles className="h-3.5 w-3.5" />
              +100 Bulk
            </Button>
          </div>
        </div>

        {/* Workspace */}
        <ResizableSplit
          defaultRatio={33}
          minLeftPct={20}
          maxLeftPct={60}
          className="min-h-0 flex-1 overflow-hidden"
          left={
            /* JSON Input */
            <div
              className="flex h-full min-h-0 flex-col p-3"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void handleUploadJsonFile(f);
              }}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-zinc-400">
                <div className="flex items-center gap-2">
                  <span className="font-medium">JSON Array / Object</span>
                  {parsed.error ? (
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-400">
                      Invalid JSON
                    </span>
                  ) : (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                      Valid JSON
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={handleFormatJson}>
                    Format
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3 w-3" />
                    Upload .json
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadJsonFile(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
              {parsed.error && (
                <div className="mb-1.5 rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 font-mono text-[11px] text-rose-300">
                  {parsed.error}
                </div>
              )}
              <CodeEditor
                language="json"
                value={jsonInput}
                onChange={setJsonInput}
                rows={18}
                className="min-h-0 flex-1"
                ariaLabel="JSON Array or Object input"
                placeholder='[{"id": 1, "name": "Alice"}]'
              />
            </div>
          }
          right={
            <ResizableSplit
              defaultRatio={48}
              minLeftPct={25}
              maxLeftPct={75}
              className="h-full min-h-0 overflow-hidden"
              left={
                /* Field Mapping */
                <div className="flex h-full min-h-0 flex-col p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-400">
                    <span className="font-medium">
                      Field Mapping ({mappings.filter((m) => m.enabled).length}/{mappings.length})
                    </span>
                  </div>
                  <ScrollArea className="flex-1 rounded-lg border border-zinc-800">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-zinc-900 text-zinc-400">
                        <tr>
                          <th className="px-2 py-1.5">On</th>
                          <th className="px-2 py-1.5">JSON Path</th>
                          <th className="px-2 py-1.5">SQL Column</th>
                          <th className="px-2 py-1.5">Type</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {mappings.map((m, idx) => (
                          <tr key={m.sourcePath}>
                            <td className="px-2 py-1.5">
                              <input
                                type="checkbox"
                                checked={m.enabled}
                                onChange={(e) =>
                                  setMappings((prev) =>
                                    prev.map((x, i) =>
                                      i === idx ? { ...x, enabled: e.target.checked } : x
                                    )
                                  )
                                }
                              />
                            </td>
                            <td
                              className="max-w-[100px] truncate px-2 py-1.5 font-mono text-zinc-300"
                              title={m.sourcePath}
                            >
                              {m.sourcePath}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={m.columnName}
                                onChange={(e) =>
                                  setMappings((prev) =>
                                    prev.map((x, i) =>
                                      i === idx ? { ...x, columnName: e.target.value } : x
                                    )
                                  )
                                }
                                className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <select
                                value={m.sqlType}
                                onChange={(e) =>
                                  setMappings((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? { ...x, sqlType: e.target.value as SqlColType }
                                        : x
                                    )
                                  )
                                }
                                className="rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-[10px] text-zinc-200"
                              >
                                <option value="TEXT">TEXT</option>
                                <option value="INT">INT</option>
                                <option value="DECIMAL(10,2)">DECIMAL</option>
                                <option value="BOOLEAN">BOOLEAN</option>
                                <option value="TIMESTAMP">TIMESTAMP</option>
                                <option value="JSON">JSON</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollArea>
                </div>
              }
              right={
                /* SQL Output */
                <div className="flex h-full min-h-0 flex-col p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-400">
                    <span className="font-medium">Generated SQL</span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void copy(sqlOutput, { key: 'sql', toastMessage: 'Copied SQL' })}
                      >
                        {copiedKey === 'sql' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy
                      </Button>
                      <Button size="sm" variant="secondary" onClick={handleDownloadSql}>
                        <Download className="h-3.5 w-3.5" />
                        .sql
                      </Button>
                    </div>
                  </div>
                  <CodeEditor
                    language="sql"
                    value={sqlOutput}
                    onChange={() => {}}
                    rows={18}
                    className="min-h-0 flex-1"
                    ariaLabel="Generated SQL output"
                  />
                </div>
              }
            />
          }
        />
      </div>
    </div>
  );
}
