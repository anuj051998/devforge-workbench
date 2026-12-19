import yaml from 'js-yaml';
import { Braces, ChevronDown, ChevronRight, Copy, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useToast } from '../../../components/ToastProvider';

function evaluateSimplePath(data: unknown, expr: string): unknown {
  const clean = expr.trim().replace(/^\$\.?/, '');
  if (!clean) return data;
  const parts = clean
    .replace(/\[(\d+|\*)\]/g, '.$1')
    .split('.')
    .filter(Boolean);

  let current: unknown[] = [data];
  for (const part of parts) {
    const next: unknown[] = [];
    for (const item of current) {
      if (part === '*') {
        if (Array.isArray(item)) next.push(...item);
        else if (item && typeof item === 'object') {
          next.push(...Object.values(item as Record<string, unknown>));
        }
      } else if (Array.isArray(item) && /^\d+$/.test(part)) {
        const idx = Number(part);
        if (idx < item.length) next.push(item[idx]);
      } else if (item && typeof item === 'object' && part in item) {
        next.push((item as Record<string, unknown>)[part]);
      }
    }
    current = next;
  }
  return current.length === 1 ? current[0] : current;
}

function generateTsInterface(val: unknown, name = 'RootObject'): string {
  const lines: string[] = [];
  const seen = new Set<string>();

  const inferType = (v: unknown, hint: string): string => {
    if (v === null) return 'null';
    if (Array.isArray(v)) {
      if (v.length === 0) return 'unknown[]';
      const inner = inferType(v[0], `${hint}Item`);
      return `${inner}[]`;
    }
    if (typeof v === 'object') {
      const iface = hint.replace(/[^a-zA-Z0-9]/g, '') || 'SubObject';
      const pascal = iface.charAt(0).toUpperCase() + iface.slice(1);
      if (!seen.has(pascal)) {
        seen.add(pascal);
        const fields = Object.entries(v as Record<string, unknown>)
          .map(([k, fv]) => `  ${/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k)}: ${inferType(fv, k)};`)
          .join('\n');
        lines.push(`export interface ${pascal} {\n${fields}\n}`);
      }
      return pascal;
    }
    return typeof v;
  };

  inferType(val, name);
  return lines.reverse().join('\n\n');
}

function toCSharpPascal(raw: string, fallback = 'Prop'): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9]+(.)/g, (_m, ch: string) => ch.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, '');
  if (!cleaned) return fallback;
  const out = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return /^\d/.test(out) ? `_${out}` : out;
}

function generateCSharpClasses(val: unknown, rootName = 'RootObject'): string {
  const classes: string[] = [];
  const seen = new Set<string>();

  const inferType = (v: unknown, hint: string): string => {
    if (v === null || v === undefined) return 'object?';
    if (Array.isArray(v)) {
      if (v.length === 0) return 'List<object>';
      const inner = inferType(v[0], `${hint}Item`);
      return `List<${inner}>`;
    }
    if (typeof v === 'object') {
      const clsName = toCSharpPascal(hint, 'SubObject');
      if (!seen.has(clsName)) {
        seen.add(clsName);
        const props = Object.entries(v as Record<string, unknown>)
          .map(([k, fv]) => {
            const propName = toCSharpPascal(k);
            const csType = inferType(fv, propName);
            const attr =
              propName !== k ? `    [JsonPropertyName(${JSON.stringify(k)})]\n` : '';
            return `${attr}    public ${csType} ${propName} { get; set; }`;
          })
          .join('\n\n');
        classes.push(`public class ${clsName}\n{\n${props}\n}`);
      }
      return clsName;
    }
    if (typeof v === 'boolean') return 'bool';
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
    return 'string';
  };

  if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
    inferType(val[0], rootName);
  } else {
    inferType(val, rootName);
  }
  return `using System.Collections.Generic;\nusing System.Text.Json.Serialization;\n\n${classes.reverse().join('\n\n')}`;
}

function TreeNode({
  label,
  value,
  depth = 0,
}: {
  label: string;
  value: unknown;
  depth?: number;
}) {
  const [open, setOpen] = useState(depth < 2);
  const isObject = value !== null && typeof value === 'object';

  if (!isObject) {
    const color =
      typeof value === 'string'
        ? 'text-emerald-300'
        : typeof value === 'number'
          ? 'text-amber-300'
          : typeof value === 'boolean'
            ? 'text-sky-300'
            : 'text-zinc-500';
    return (
      <div className="flex items-center gap-1.5 py-0.5 pl-4 font-mono text-xs">
        <span className="text-indigo-300">{label}:</span>
        <span className={color}>{JSON.stringify(value)}</span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-zinc-900"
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
      {open && (
        <div className="ml-3 border-l border-zinc-800 pl-2">
          {entries.map(([k, v]) => (
            <TreeNode key={k} label={k} value={v} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function JsonExplorer() {
  const { notify } = useToast();
  const [input, setInput] = useState(
    '{\n  "service": "orders-api",\n  "version": 2,\n  "items": [\n    { "id": 1, "sku": "PRO-1", "price": 49.99 },\n    { "id": 2, "sku": "ENT-9", "price": 199.0 }\n  ]\n}'
  );
  const [pathExpr, setPathExpr] = useState('$.items[*].sku');
  const [viewMode, setViewMode] = useState<'csharp' | 'tree' | 'ts' | 'yaml'>('csharp');

  const { parsed, error } = useMemo(() => {
    try {
      return { parsed: JSON.parse(input), error: null };
    } catch {
      try {
        return { parsed: yaml.load(input), error: null };
      } catch (e) {
        return {
          parsed: null,
          error: e instanceof Error ? e.message : 'Invalid JSON / YAML',
        };
      }
    }
  }, [input]);

  const queryResult = useMemo(() => {
    if (parsed === null || parsed === undefined) return null;
    try {
      return evaluateSimplePath(parsed, pathExpr);
    } catch {
      return null;
    }
  }, [parsed, pathExpr]);

  const outputText = useMemo(() => {
    if (parsed === null || parsed === undefined) return '';
    if (viewMode === 'csharp') return generateCSharpClasses(parsed);
    if (viewMode === 'ts') return generateTsInterface(parsed);
    if (viewMode === 'yaml') return yaml.dump(parsed);
    return JSON.stringify(queryResult, null, 2);
  }, [parsed, viewMode, queryResult]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Braces className="h-4 w-4 text-sky-400" />
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={pathExpr}
              onChange={(e) => setPathExpr(e.target.value)}
              placeholder="JSONPath e.g. $.items[*].sku"
              className="w-72 rounded border border-zinc-800 bg-zinc-900 py-1 pl-8 pr-2.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(
            [
              ['csharp', 'C# Class'],
              ['ts', 'TypeScript'],
              ['yaml', 'YAML'],
              ['tree', 'Tree + Path'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewMode(id)}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                viewMode === id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(outputText);
              notify('Copied output', 'success');
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-2">
        <div className="flex flex-col border-r border-zinc-800">
          <div className="bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
            Input JSON or YAML
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
          />
        </div>

        <div className="flex flex-col overflow-auto p-3">
          {error ? (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
              {error}
            </div>
          ) : viewMode === 'tree' ? (
            <div className="space-y-4">
              {pathExpr.trim() && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Path Query Result ({pathExpr})
                  </div>
                  <pre className="max-h-40 overflow-auto font-mono text-xs text-emerald-300">
                    {JSON.stringify(queryResult, null, 2)}
                  </pre>
                </div>
              )}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                <TreeNode label="root" value={parsed} />
              </div>
            </div>
          ) : (
            <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-zinc-200">
              {outputText}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
