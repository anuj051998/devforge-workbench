import {
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  GitFork,
  ListTree,
  Search,
  Upload,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { JsonNodeGraph } from './JsonNodeGraph';

function countJsonStats(val: unknown): { nodes: number; maxDepth: number } {
  let nodes = 0;
  let maxDepth = 0;
  const walk = (v: unknown, depth: number) => {
    nodes++;
    if (depth > maxDepth) maxDepth = depth;
    if (Array.isArray(v)) {
      for (const item of v) walk(item, depth + 1);
    } else if (v && typeof v === 'object') {
      for (const fv of Object.values(v as Record<string, unknown>)) {
        walk(fv, depth + 1);
      }
    }
  };
  walk(val, 0);
  return { nodes, maxDepth };
}

function matchesSearch(key: string, val: unknown, q: string): boolean {
  if (!q) return true;
  if (key.toLowerCase().includes(q)) return true;
  if (val === null || typeof val !== 'object') {
    return String(val).toLowerCase().includes(q);
  }
  if (Array.isArray(val)) {
    return val.some((item, idx) => matchesSearch(String(idx), item, q));
  }
  return Object.entries(val as Record<string, unknown>).some(([k, fv]) =>
    matchesSearch(k, fv, q)
  );
}

function PreviewNode({
  label,
  value,
  path,
  depth,
  expandAllKey,
  defaultExpanded,
  searchLower,
  onCopyPath,
}: {
  label: string;
  value: unknown;
  path: string;
  depth: number;
  expandAllKey: number;
  defaultExpanded: boolean;
  searchLower: string;
  onCopyPath: (p: string) => void;
}) {
  const [open, setOpen] = useState(defaultExpanded || depth < 2);

  useMemo(() => {
    if (expandAllKey > 0) setOpen(defaultExpanded);
  }, [expandAllKey, defaultExpanded]);

  if (searchLower && !matchesSearch(label, value, searchLower)) {
    return null;
  }

  const isObj = value !== null && typeof value === 'object';
  if (!isObj) {
    const valCls =
      typeof value === 'string'
        ? 'text-emerald-400'
        : typeof value === 'number'
          ? 'text-amber-300'
          : typeof value === 'boolean'
            ? 'text-sky-400'
            : 'text-zinc-500';
    return (
      <div className="group flex items-center justify-between rounded px-2 py-0.5 font-mono text-xs hover:bg-zinc-900/60">
        <div className="flex min-w-0 items-center gap-1.5 pl-4">
          <span className="text-indigo-300">{label}:</span>
          <span className={`break-all ${valCls}`}>{JSON.stringify(value)}</span>
        </div>
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          title={`Copy path: ${path}`}
          className="rounded px-1.5 py-0.5 text-[10px] text-zinc-500 opacity-0 hover:bg-zinc-800 hover:text-zinc-200 group-hover:opacity-100"
        >
          {path}
        </button>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v, `${path}[${i}]`] as const)
    : Object.entries(value as Record<string, unknown>).map(
      ([k, v]) =>
        [
          k,
          v,
          /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k)
            ? `${path}.${k}`
            : `${path}[${JSON.stringify(k)}]`,
        ] as const
    );

  return (
    <div className="font-mono text-xs">
      <div className="group flex items-center justify-between rounded px-1 py-0.5 hover:bg-zinc-900/60">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1 text-left"
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
          )}
          <span className="text-indigo-300">{label}</span>
          <span className="text-zinc-500">
            {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          title={`Copy path: ${path}`}
          className="rounded px-1.5 py-0.5 text-[10px] text-zinc-500 opacity-0 hover:bg-zinc-800 hover:text-zinc-200 group-hover:opacity-100"
        >
          {path}
        </button>
      </div>
      {(open || Boolean(searchLower)) && (
        <div className="ml-3 border-l border-zinc-800 pl-2">
          {entries.map(([k, v, childPath]) => (
            <PreviewNode
              key={childPath}
              label={k}
              value={v}
              path={childPath}
              depth={depth + 1}
              expandAllKey={expandAllKey}
              defaultExpanded={defaultExpanded}
              searchLower={searchLower}
              onCopyPath={onCopyPath}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function JsonPreviewPanel({
  seedJson,
  seedKey,
}: {
  seedJson?: string;
  seedKey?: number;
} = {}) {
  const { notify } = useToast();
  const [input, setInput] = useState(
    seedJson ||
      '{\n  "app": "DevForgeWorkbench",\n  "version": "1.0.0",\n  "features": ["HTTP", "Flows", "MCP", "Tools"],\n  "config": {\n    "offline": true,\n    "port": 4310,\n    "auth": { "type": "bearer", "expiresIn": 3600 }\n  }\n}'
  );

  useEffect(() => {
    if (seedJson) setInput(seedJson);
  }, [seedJson, seedKey]);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'tree' | 'nodes'>('tree');
  const [expandState, setExpandState] = useState<{ key: number; open: boolean }>({
    key: 0,
    open: true,
  });
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const {
    findOpen,
    showReplace,
    seedQuery,
    openFind,
    toggleReplace,
    closeFind,
    onFindKeyDown,
  } = useEditorFindShortcut(editorRef);

  const { parsed, error, stats } = useMemo(() => {
    try {
      const obj = JSON.parse(input);
      return { parsed: obj, error: null, stats: countJsonStats(obj) };
    } catch (e) {
      return {
        parsed: null,
        error: e instanceof Error ? e.message : 'Invalid JSON',
        stats: null,
      };
    }
  }, [input]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold text-zinc-100">JSON Preview</span>
          {stats && (
            <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
              {stats.nodes} nodes · depth {stats.maxDepth} · {new Blob([input]).size} B
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter keys or values..."
              className="w-52 rounded border border-zinc-800 bg-zinc-900 py-1 pl-7 pr-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              setExpandState((s) => ({ key: s.key + 1, open: true }))
            }
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={() =>
              setExpandState((s) => ({ key: s.key + 1, open: false }))
            }
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            Collapse All
          </button>
          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800">
            <Upload className="h-3 w-3" /> Load File
            <input
              type="file"
              accept=".json,.txt"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setInput(await f.text());
                notify(`Loaded ${f.name}`, 'success');
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              if (parsed !== null) setInput(JSON.stringify(parsed, null, 2));
            }}
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            <Wand2 className="h-3 w-3 text-indigo-400" /> Format
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(
                parsed !== null ? JSON.stringify(parsed, null, 2) : input
              );
              notify('Copied JSON', 'success');
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
          >
            <Copy className="h-3 w-3" /> Copy
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-json-preview"
        left={
          <div className="flex h-full flex-col" onKeyDown={onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
              <span>Raw JSON Input</span>
              <button
                type="button"
                onClick={openFind}
                title="Find & Replace (Ctrl+F / Ctrl+H)"
                className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                Ctrl+F Find / Replace
              </button>
            </div>
            <EditorFindReplaceBar
              open={findOpen}
              showReplace={showReplace}
              onToggleReplace={toggleReplace}
              onClose={closeFind}
              text={input}
              onChangeText={setInput}
              textareaRef={editorRef}
              initialQuery={seedQuery}
            />
            <textarea
              ref={editorRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              spellCheck={false}
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
            />
          </div>
        }
        right={
          <div className="flex h-full min-h-0 flex-col overflow-hidden p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/70 p-0.5 text-[11px] [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
                <button
                  type="button"
                  onClick={() => setViewMode('tree')}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                    viewMode === 'tree'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200 [html.light_&]:text-slate-600'
                  }`}
                >
                  <ListTree className="h-3.5 w-3.5" />
                  Tree View
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('nodes')}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                    viewMode === 'nodes'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200 [html.light_&]:text-slate-600'
                  }`}
                >
                  <GitFork className="h-3.5 w-3.5" />
                  Node Graph
                </button>
              </div>
            </div>

            {error ? (
              <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                {error}
              </div>
            ) : viewMode === 'nodes' ? (
              <JsonNodeGraph
                data={parsed}
                searchLower={search.trim().toLowerCase()}
                onCopyPath={(p) => {
                  navigator.clipboard.writeText(p);
                  notify(`Copied path ${p}`, 'success');
                }}
              />
            ) : (
              <div className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                <PreviewNode
                  label="root"
                  value={parsed}
                  path="$"
                  depth={0}
                  expandAllKey={expandState.key}
                  defaultExpanded={expandState.open}
                  searchLower={search.trim().toLowerCase()}
                  onCopyPath={(p) => {
                    navigator.clipboard.writeText(p);
                    notify(`Copied path ${p}`, 'success');
                  }}
                />
              </div>
            )}
          </div>
        }
      />
    </div>
  );
}
