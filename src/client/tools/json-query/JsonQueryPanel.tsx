import { Braces, Download, Play, Sparkles, Upload, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { JsonQueryResult } from '../../../shared/workbenchTypes';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { workbenchApi } from '../workbench/workbenchApi';

const SAMPLE_JSON = `[
  { "id": 1, "service": "auth-api", "env": "prod", "latencyMs": 42, "status": 200 },
  { "id": 2, "service": "orders-api", "env": "prod", "latencyMs": 310, "status": 500 },
  { "id": 3, "service": "orders-api", "env": "uat", "latencyMs": 95, "status": 200 },
  { "id": 4, "service": "billing-api", "env": "prod", "latencyMs": 180, "status": 200 }
]`;

const SQL_KEYWORDS = [
  'SELECT',
  'FROM data',
  'WHERE',
  'GROUP BY',
  'ORDER BY',
  'HAVING',
  'LIMIT',
  'COUNT(*)',
  'SUM(',
  'AVG(',
  'MIN(',
  'MAX(',
  'ROUND(',
  'DISTINCT',
  'AS',
  'AND',
  'OR',
  'LIKE',
  'IS NULL',
  'IS NOT NULL',
  "json_extract(_raw, '$.')",
];

interface DetectedField {
  name: string;
  type: string;
  sample: string;
}

interface AutocompleteItem {
  label: string;
  insertText: string;
  detail: string;
  kind: 'field' | 'keyword' | 'path';
}

function analyzeJsonPayload(jsonText: string): {
  fields: DetectedField[];
  nestedTables: Array<{ name: string; childFields: DetectedField[] }>;
  jsonPaths: string[];
  sqlHints: Array<{ label: string; sql: string }>;
  jpHints: Array<{ label: string; path: string }>;
} {
  try {
    const parsed = JSON.parse(jsonText);
    const isArr = Array.isArray(parsed);
    const sampleRow = isArr ? parsed[0] : parsed;
    const fields: DetectedField[] = [];
    const nestedTables: Array<{ name: string; childFields: DetectedField[] }> = [];
    const jsonPaths: string[] = isArr ? ['$[*]', '$[0]'] : ['$'];

    if (sampleRow && typeof sampleRow === 'object' && !Array.isArray(sampleRow)) {
      for (const [k, v] of Object.entries(sampleRow as Record<string, unknown>)) {
        const typ = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
        const sample =
          v === null || v === undefined
            ? 'null'
            : typeof v === 'object'
              ? JSON.stringify(v).slice(0, 24)
              : String(v).slice(0, 24);
        fields.push({ name: k, type: typ, sample });
        const prefix = isArr ? '$[*].' : '$.';
        jsonPaths.push(`${prefix}${k}`);
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          for (const subK of Object.keys(v as Record<string, unknown>).slice(0, 4)) {
            jsonPaths.push(`${prefix}${k}.${subK}`);
          }
        } else if (Array.isArray(v) && v[0] && typeof v[0] === 'object' && !Array.isArray(v[0])) {
          jsonPaths.push(`${prefix}${k}[*]`);
          const childFields: DetectedField[] = [];
          for (const [subK, subV] of Object.entries(v[0] as Record<string, unknown>)) {
            const subTyp = subV === null ? 'null' : Array.isArray(subV) ? 'array' : typeof subV;
            const subSample =
              subV === null || subV === undefined
                ? 'null'
                : typeof subV === 'object'
                  ? JSON.stringify(subV).slice(0, 24)
                  : String(subV).slice(0, 24);
            childFields.push({ name: subK, type: subTyp, sample: subSample });
          }
          nestedTables.push({ name: k, childFields });
          for (const cf of childFields.slice(0, 6)) {
            jsonPaths.push(`${prefix}${k}[*].${cf.name}`);
          }
        }
      }
    }

    const sqlHints: Array<{ label: string; sql: string }> = [
      { label: 'All rows', sql: 'SELECT * FROM data LIMIT 50;' },
    ];
    if (fields.length > 0) {
      const firstCols = fields
        .slice(0, 4)
        .map((f) => f.name)
        .join(', ');
      sqlHints.push({
        label: 'Pick columns',
        sql: `SELECT ${firstCols} FROM data LIMIT 50;`,
      });
    }
    const strField = fields.find((f) => f.type === 'string');
    const numField = fields.find((f) => f.type === 'number');
    if (strField) {
      sqlHints.push({
        label: `Filter by ${strField.name}`,
        sql: `SELECT * FROM data WHERE ${strField.name} = '${strField.sample.replace(/'/g, "''")}';`,
      });
      sqlHints.push({
        label: `Group by ${strField.name}`,
        sql: `SELECT ${strField.name}, COUNT(*) AS cnt${numField ? `, ROUND(AVG(${numField.name}), 2) AS avg_${numField.name}` : ''} FROM data GROUP BY ${strField.name} ORDER BY cnt DESC;`,
      });
    }
    if (numField) {
      sqlHints.push({
        label: `Stats (${numField.name})`,
        sql: `SELECT COUNT(*) AS total, MIN(${numField.name}) AS min_val, MAX(${numField.name}) AS max_val, ROUND(AVG(${numField.name}), 2) AS avg_val FROM data;`,
      });
    }

    for (const nt of nestedTables.slice(0, 2)) {
      sqlHints.push({
        label: `Query ${nt.name}[]`,
        sql: `SELECT * FROM ${nt.name} LIMIT 50;`,
      });
      const boolOrNum = nt.childFields.find(
        (cf) => cf.type === 'boolean' || cf.type === 'number'
      );
      if (boolOrNum) {
        const cond =
          boolOrNum.type === 'boolean'
            ? `${boolOrNum.name} = 1`
            : `${boolOrNum.name} > 0`;
        sqlHints.push({
          label: `Filter ${nt.name}`,
          sql: `SELECT * FROM ${nt.name} WHERE ${cond} LIMIT 50;`,
        });
      }
    }

    const jpHints = [
      ...nestedTables.slice(0, 2).map((nt) => ({
        label: `${nt.name}[*]`,
        path: `${isArr ? '$[*].' : '$.'}${nt.name}[*]`,
      })),
      ...jsonPaths.slice(0, 6).map((p) => ({
        label: p,
        path: p,
      })),
    ].slice(0, 8);

    return { fields, nestedTables, jsonPaths, sqlHints, jpHints };
  } catch {
    return { fields: [], nestedTables: [], jsonPaths: [], sqlHints: [], jpHints: [] };
  }
}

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

  const queryInputRef = useRef<HTMLTextAreaElement>(null);
  const jsonEditorRef = useRef<HTMLTextAreaElement>(null);
  const {
    findOpen,
    showReplace,
    seedQuery,
    openFind,
    toggleReplace,
    closeFind,
    onFindKeyDown,
  } = useEditorFindShortcut(jsonEditorRef);
  const [acOpen, setAcOpen] = useState(false);
  const [acIndex, setAcIndex] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);

  const schemaInfo = useMemo(() => analyzeJsonPayload(jsonText), [jsonText]);

  const currentToken = useMemo(() => {
    const before = queryExpr.slice(0, cursorPos);
    const m = before.match(/([a-zA-Z0-9_$.*\[\]]+)$/);
    return m ? m[1] : '';
  }, [queryExpr, cursorPos]);

  const suggestions = useMemo<AutocompleteItem[]>(() => {
    const q = currentToken.toLowerCase();
    const list: AutocompleteItem[] = [];

    if (mode === 'sql') {
      for (const nt of schemaInfo.nestedTables) {
        list.push({
          label: nt.name,
          insertText: nt.name,
          detail: `child table (${nt.childFields.length} cols)`,
          kind: 'field',
        });
        for (const cf of nt.childFields) {
          list.push({
            label: `${nt.name}.${cf.name}`,
            insertText: cf.name,
            detail: `${cf.type} in ${nt.name} · e.g. ${cf.sample}`,
            kind: 'field',
          });
        }
      }
      for (const f of schemaInfo.fields) {
        list.push({
          label: f.name,
          insertText: f.name,
          detail: `${f.type} (e.g. ${f.sample})`,
          kind: 'field',
        });
      }
      for (const kw of SQL_KEYWORDS) {
        list.push({
          label: kw,
          insertText: kw,
          detail: 'SQL',
          kind: 'keyword',
        });
      }
    } else {
      for (const p of schemaInfo.jsonPaths) {
        list.push({
          label: p,
          insertText: p,
          detail: 'JSONPath',
          kind: 'path',
        });
      }
    }

    if (!q) return list.slice(0, 10);
    return list
      .filter((item) => item.label.toLowerCase().includes(q))
      .slice(0, 10);
  }, [mode, schemaInfo, currentToken]);

  const insertSuggestion = (item: AutocompleteItem) => {
    const el = queryInputRef.current;
    const pos = el ? el.selectionStart : cursorPos;
    const before = queryExpr.slice(0, pos);
    const after = queryExpr.slice(pos);
    const replacedBefore = currentToken
      ? before.slice(0, before.length - currentToken.length)
      : before;
    const spacer =
      item.kind === 'keyword' && !item.insertText.endsWith('(') && !item.insertText.endsWith("'")
        ? ' '
        : '';
    const next = replacedBefore + item.insertText + spacer + after;
    const nextPos = replacedBefore.length + item.insertText.length + spacer.length;
    setQueryExpr(next);
    setAcOpen(false);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
        setCursorPos(nextPos);
      }
    });
  };

  const runJsonQuery = async (exprOverride?: string) => {
    const targetExpr = exprOverride ?? queryExpr;
    setRunning(true);
    try {
      const res = await workbenchApi.queryJson(jsonText, mode, targetExpr);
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
                setAcOpen(false);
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
                setAcOpen(false);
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
            onClick={() => {
              try {
                setJsonText(JSON.stringify(JSON.parse(jsonText), null, 2));
                notify('Formatted JSON', 'success');
              } catch {
                notify('Invalid JSON', 'error');
              }
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            <Wand2 className="h-3.5 w-3.5 text-indigo-400" /> Format
          </button>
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

      <ResizableSplit
        storageKey="lp-split-json-query"
        defaultRatio={45}
        left={
          <div className="flex h-full flex-col" onKeyDown={onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
              <span>
                Source JSON Payload (queried as table{' '}
                <code className="text-indigo-300">data</code> in SQL mode)
              </span>
              <button
                type="button"
                onClick={openFind}
                title="Find & Replace (Ctrl+F / Ctrl+H)"
                className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                Ctrl+F
              </button>
            </div>
            <EditorFindReplaceBar
              open={findOpen}
              showReplace={showReplace}
              onToggleReplace={toggleReplace}
              onClose={closeFind}
              text={jsonText}
              onChangeText={setJsonText}
              textareaRef={jsonEditorRef}
              initialQuery={seedQuery}
            />
            <textarea
              ref={jsonEditorRef}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              spellCheck={false}
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
            />
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-hidden">
          <div className="relative border-b border-zinc-800 bg-zinc-950 p-3">
            {/* Detected Fields & Smart Query Hints */}
            {schemaInfo.fields.length > 0 && (
              <div className="mb-2 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                  <span className="font-semibold uppercase tracking-wider text-zinc-500">
                    Fields:
                  </span>
                  {schemaInfo.fields.map((f) => (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() =>
                        insertSuggestion({
                          label: f.name,
                          insertText: mode === 'sql' ? f.name : `$[*].${f.name}`,
                          detail: f.type,
                          kind: 'field',
                        })
                      }
                      title={`Insert "${f.name}" (${f.type}, sample: ${f.sample})`}
                      className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-sky-300 hover:border-indigo-500/50 hover:bg-zinc-800"
                    >
                      {f.name}
                      <span className="ml-1 text-zinc-500">:{f.type}</span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                  <span className="flex items-center gap-1 font-semibold uppercase tracking-wider text-zinc-500">
                    <Sparkles className="h-3 w-3 text-amber-400" /> Hints:
                  </span>
                  {mode === 'sql'
                    ? schemaInfo.sqlHints.map((h) => (
                        <button
                          key={h.label}
                          type="button"
                          onClick={() => {
                            setQueryExpr(h.sql);
                            void runJsonQuery(h.sql);
                          }}
                          className="rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-indigo-300 hover:bg-indigo-500/20"
                        >
                          {h.label}
                        </button>
                      ))
                    : schemaInfo.jpHints.map((h) => (
                        <button
                          key={h.label}
                          type="button"
                          onClick={() => {
                            setQueryExpr(h.path);
                            void runJsonQuery(h.path);
                          }}
                          className="rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-indigo-300 hover:bg-indigo-500/20"
                        >
                          {h.label}
                        </button>
                      ))}
                </div>
              </div>
            )}

            <div className="relative">
              <textarea
                ref={queryInputRef}
                value={queryExpr}
                onChange={(e) => {
                  setQueryExpr(e.target.value);
                  setCursorPos(e.target.selectionStart ?? e.target.value.length);
                  setAcIndex(0);
                  setAcOpen(true);
                }}
                onClick={(e) =>
                  setCursorPos(e.currentTarget.selectionStart ?? queryExpr.length)
                }
                onBlur={() => setTimeout(() => setAcOpen(false), 150)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    setAcOpen(false);
                    void runJsonQuery();
                    return;
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key === ' ') {
                    e.preventDefault();
                    setAcIndex(0);
                    setAcOpen(true);
                    return;
                  }
                  if (acOpen && suggestions.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setAcIndex((i) => (i + 1) % suggestions.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setAcIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
                    } else if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                      e.preventDefault();
                      insertSuggestion(suggestions[acIndex] ?? suggestions[0]);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setAcOpen(false);
                    }
                  }
                }}
                rows={3}
                spellCheck={false}
                placeholder={
                  mode === 'sql'
                    ? 'SELECT * FROM data WHERE ... (Ctrl+Space for autocomplete)'
                    : '$.items[*].sku (Ctrl+Space for paths)'
                }
                className="w-full resize-none rounded border border-zinc-800 bg-zinc-900/60 p-2.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />

              {acOpen && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950 py-1 shadow-xl">
                  <div className="border-b border-zinc-800 px-2.5 py-1 text-[10px] text-zinc-500">
                    Autocomplete (↑/↓ select, Tab/Enter insert, Esc close)
                  </div>
                  {suggestions.map((item, idx) => (
                    <button
                      key={`${item.kind}-${item.label}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertSuggestion(item);
                      }}
                      className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left font-mono text-xs ${
                        idx === acIndex
                          ? 'bg-indigo-600/25 text-indigo-200'
                          : 'text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className={`rounded px-1 text-[9px] uppercase ${
                            item.kind === 'field'
                              ? 'bg-sky-500/20 text-sky-300'
                              : item.kind === 'path'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-violet-500/20 text-violet-300'
                          }`}
                        >
                          {item.kind}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="ml-2 shrink-0 text-[10px] text-zinc-500">
                        {item.detail}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => runJsonQuery()}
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
                Click a Hint above or run a SQL / JSONPath query to inspect results.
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
        }
      />
    </div>
  );
}
