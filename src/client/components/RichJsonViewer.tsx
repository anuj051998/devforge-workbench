import {
  Braces,
  ChevronDown,
  ChevronRight,
  Copy,
  Play,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { JsonQueryResult } from '../../shared/workbenchTypes';
import { workbenchApi } from '../tools/workbench/workbenchApi';
import { JsonHighlight } from './JsonHighlight';
import { useToast } from './ToastProvider';

function TreeRow({
  label,
  value,
  path,
  depth,
  expandKey,
  defaultOpen,
  searchLower,
  onCopyPath,
}: {
  label: string;
  value: unknown;
  path: string;
  depth: number;
  expandKey: number;
  defaultOpen: boolean;
  searchLower: string;
  onCopyPath: (p: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen || depth < 2);
  const [prevKey, setPrevKey] = useState(expandKey);
  if (expandKey !== prevKey) {
    setPrevKey(expandKey);
    setOpen(defaultOpen);
  }

  const isArr = Array.isArray(value);
  const isObj = value !== null && typeof value === 'object';
  const entries = isObj
    ? isArr
      ? (value as unknown[]).map((v, i) => [String(i), v] as const)
      : Object.entries(value as Record<string, unknown>)
    : [];

  const selfMatches =
    Boolean(searchLower) &&
    (label.toLowerCase().includes(searchLower) ||
      (!isObj && String(value).toLowerCase().includes(searchLower)));

  return (
    <div style={{ paddingLeft: depth > 0 ? 14 : 0 }} className="font-mono text-[11px] leading-5">
      <div
        className={`group flex items-center gap-1.5 rounded px-1 hover:bg-zinc-900/70 ${
          selfMatches ? 'bg-amber-500/15 ring-1 ring-amber-500/30' : ''
        }`}
      >
        {isObj ? (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-zinc-500 hover:text-zinc-200"
          >
            {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        ) : (
          <span className="inline-block w-3" />
        )}
        <span className="text-sky-300">{label}</span>
        <span className="text-zinc-600">:</span>
        {isObj ? (
          <span className="text-zinc-500">
            {isArr ? `[${entries.length}]` : `{${entries.length}}`}
          </span>
        ) : (
          <span
            className={
              value === null
                ? 'text-zinc-500 italic'
                : typeof value === 'number'
                  ? 'text-amber-300'
                  : typeof value === 'boolean'
                    ? 'text-purple-300'
                    : 'text-emerald-300'
            }
          >
            {JSON.stringify(value)}
          </span>
        )}
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          className="ml-auto hidden rounded px-1 text-[10px] text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 group-hover:inline-block"
        >
          {path}
        </button>
      </div>
      {isObj &&
        open &&
        entries.map(([k, v]) => (
          <TreeRow
            key={k}
            label={isArr ? `[${k}]` : k}
            value={v}
            path={isArr ? `${path}[${k}]` : `${path}.${k}`}
            depth={depth + 1}
            expandKey={expandKey}
            defaultOpen={defaultOpen}
            searchLower={searchLower}
            onCopyPath={onCopyPath}
          />
        ))}
    </div>
  );
}

export function RichJsonViewer({
  data,
  maxHeightClass = 'max-h-96',
  emptyText = 'No data.',
}: {
  data: unknown;
  maxHeightClass?: string;
  emptyText?: string;
}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'pretty' | 'tree' | 'query'>('pretty');
  const [search, setSearch] = useState('');
  const [expandState, setExpandState] = useState({ key: 0, open: true });
  const [queryMode, setQueryMode] = useState<'jsonpath' | 'sql'>('jsonpath');
  const [queryExpr, setQueryExpr] = useState('$');
  const [queryResult, setQueryResult] = useState<JsonQueryResult | null>(null);
  const [queryRunning, setQueryRunning] = useState(false);

  const { parsed, text } = useMemo(() => {
    if (data === null || data === undefined || data === '') {
      return { parsed: null, text: '' };
    }
    if (typeof data === 'string') {
      try {
        const p = JSON.parse(data);
        return { parsed: p, text: JSON.stringify(p, null, 2) };
      } catch {
        return { parsed: null, text: data };
      }
    }
    return { parsed: data, text: JSON.stringify(data, null, 2) };
  }, [data]);

  const filteredText = useMemo(() => {
    if (!search.trim()) return text;
    const q = search.trim().toLowerCase();
    return text
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q))
      .join('\n');
  }, [text, search]);

  const runQuery = async () => {
    if (!text) return;
    setQueryRunning(true);
    try {
      const res = await workbenchApi.queryJson(text, queryMode, queryExpr);
      setQueryResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Query failed', 'error');
    } finally {
      setQueryRunning(false);
    }
  };

  if (!text) {
    return (
      <div className="rounded border border-zinc-800 bg-zinc-900/30 p-4 text-center text-xs text-zinc-500">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/40 px-2.5 py-1.5">
        <div className="flex items-center gap-1 text-[11px]">
          {(
            [
              ['pretty', 'Pretty'],
              ['tree', 'Tree'],
              ['query', 'JSON Query'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded px-2 py-0.5 font-medium ${
                tab === id
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {tab !== 'query' && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search JSON..."
                className="w-36 rounded border border-zinc-800 bg-zinc-950 py-0.5 pl-6 pr-2 text-[11px] text-zinc-200 focus:w-48 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
          {tab === 'tree' && (
            <>
              <button
                type="button"
                onClick={() => setExpandState((s) => ({ key: s.key + 1, open: true }))}
                className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
              >
                +All
              </button>
              <button
                type="button"
                onClick={() => setExpandState((s) => ({ key: s.key + 1, open: false }))}
                className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
              >
                -All
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(text);
              notify('Copied JSON', 'success');
            }}
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
          >
            <Copy className="h-3 w-3" /> Copy
          </button>
        </div>
      </div>

      {tab === 'pretty' && (
        <div className={`${maxHeightClass} overflow-auto p-2.5`}>
          <JsonHighlight code={filteredText || text} />
        </div>
      )}

      {tab === 'tree' && (
        <div className={`${maxHeightClass} overflow-auto p-2.5`}>
          {parsed !== null ? (
            <TreeRow
              label="root"
              value={parsed}
              path="$"
              depth={0}
              expandKey={expandState.key}
              defaultOpen={expandState.open}
              searchLower={search.trim().toLowerCase()}
              onCopyPath={(p) => {
                navigator.clipboard.writeText(p);
                notify(`Copied ${p}`, 'success');
              }}
            />
          ) : (
            <pre className="whitespace-pre-wrap font-mono text-xs text-zinc-300">{text}</pre>
          )}
        </div>
      )}

      {tab === 'query' && (
        <div className="flex flex-col gap-2 p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Braces className="h-3.5 w-3.5 text-indigo-400" />
            <select
              value={queryMode}
              onChange={(e) => {
                const m = e.target.value as 'jsonpath' | 'sql';
                setQueryMode(m);
                setQueryExpr(m === 'sql' ? 'SELECT * FROM data LIMIT 50;' : '$');
              }}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
            >
              <option value="jsonpath">JSONPath</option>
              <option value="sql">SQL (data)</option>
            </select>
            <input
              type="text"
              value={queryExpr}
              onChange={(e) => setQueryExpr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runQuery();
              }}
              placeholder={queryMode === 'sql' ? 'SELECT * FROM data' : '$.content[0]'}
              className="flex-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={runQuery}
              disabled={queryRunning}
              className="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" />
              Run
            </button>
          </div>
          {queryResult && (
            <div className={`${maxHeightClass} overflow-auto rounded border border-zinc-800 p-2`}>
              {queryResult.error ? (
                <div className="font-mono text-xs text-rose-400">{queryResult.error}</div>
              ) : (
                <JsonHighlight code={JSON.stringify(queryResult.rawResult ?? queryResult.rows, null, 2)} />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
