import { ArrowLeftRight, Copy, Eraser, Type, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ResizableSplit } from '../../components/ResizableSplit';
import { AppSelect, Badge } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';

type TextOp =
  | 'dedupe'
  | 'sort-asc'
  | 'sort-desc'
  | 'trim-empty'
  | 'reverse'
  | 'number-lines'
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab'
  | 'upper-snake'
  | 'title'
  | 'lower'
  | 'upper'
  | 'sql-in'
  | 'json-array'
  | 'csv-line'
  | 'escape-json'
  | 'unescape-json'
  | 'extract-urls'
  | 'extract-emails'
  | 'extract-ips';

const SAMPLE_INPUT = `user_id
order_status
auth_token
user_id
created_at
payment_gateway_url`;

function splitWords(line: string): string[] {
  return line
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-./]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function applyTextTransform(input: string, op: TextOp): string {
  const lines = input.split(/\r?\n/);
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);

  switch (op) {
    case 'dedupe': {
      const seen = new Set<string>();
      return lines
        .filter((l) => {
          if (seen.has(l)) return false;
          seen.add(l);
          return true;
        })
        .join('\n');
    }
    case 'sort-asc':
      return [...lines].sort((a, b) => a.localeCompare(b)).join('\n');
    case 'sort-desc':
      return [...lines].sort((a, b) => b.localeCompare(a)).join('\n');
    case 'trim-empty':
      return nonEmpty.join('\n');
    case 'reverse':
      return [...lines].reverse().join('\n');
    case 'number-lines':
      return lines.map((l, i) => `${i + 1}. ${l}`).join('\n');
    case 'camel':
      return lines
        .map((l) => {
          const w = splitWords(l);
          return w
            .map((x, i) =>
              i === 0
                ? x.toLowerCase()
                : x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()
            )
            .join('');
        })
        .join('\n');
    case 'pascal':
      return lines
        .map((l) =>
          splitWords(l)
            .map((x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase())
            .join('')
        )
        .join('\n');
    case 'snake':
      return lines.map((l) => splitWords(l).map((x) => x.toLowerCase()).join('_')).join('\n');
    case 'kebab':
      return lines.map((l) => splitWords(l).map((x) => x.toLowerCase()).join('-')).join('\n');
    case 'upper-snake':
      return lines.map((l) => splitWords(l).map((x) => x.toUpperCase()).join('_')).join('\n');
    case 'title':
      return lines
        .map((l) =>
          splitWords(l)
            .map((x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase())
            .join(' ')
        )
        .join('\n');
    case 'lower':
      return input.toLowerCase();
    case 'upper':
      return input.toUpperCase();
    case 'sql-in':
      return `(${nonEmpty.map((l) => `'${l.replace(/'/g, "''")}'`).join(', ')})`;
    case 'json-array':
      return JSON.stringify(nonEmpty, null, 2);
    case 'csv-line':
      return nonEmpty.join(', ');
    case 'escape-json':
      return JSON.stringify(input);
    case 'unescape-json': {
      try {
        const parsed = JSON.parse(input.trim());
        return typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2);
      } catch {
        return input.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
    }
    case 'extract-urls':
      return Array.from(new Set(input.match(/https?:\/\/[^\s"'<>]+/g) ?? [])).join('\n');
    case 'extract-emails':
      return Array.from(
        new Set(input.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [])
      ).join('\n');
    case 'extract-ips':
      return Array.from(
        new Set(input.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [])
      ).join('\n');
  }
}

const OP_GROUPS: Array<{ title: string; ops: Array<{ id: TextOp; label: string }> }> = [
  {
    title: 'Lines',
    ops: [
      { id: 'dedupe', label: 'Deduplicate' },
      { id: 'sort-asc', label: 'Sort A→Z' },
      { id: 'sort-desc', label: 'Sort Z→A' },
      { id: 'trim-empty', label: 'Trim & Drop Empty' },
      { id: 'reverse', label: 'Reverse' },
      { id: 'number-lines', label: 'Number Lines' },
    ],
  },
  {
    title: 'Case',
    ops: [
      { id: 'camel', label: 'camelCase' },
      { id: 'pascal', label: 'PascalCase' },
      { id: 'snake', label: 'snake_case' },
      { id: 'kebab', label: 'kebab-case' },
      { id: 'upper-snake', label: 'UPPER_SNAKE' },
      { id: 'title', label: 'Title Case' },
      { id: 'lower', label: 'lowercase' },
      { id: 'upper', label: 'UPPERCASE' },
    ],
  },
  {
    title: 'Wrap & Extract',
    ops: [
      { id: 'sql-in', label: "SQL IN ('a','b')" },
      { id: 'json-array', label: 'JSON Array' },
      { id: 'csv-line', label: 'Comma Join' },
      { id: 'escape-json', label: 'Escape String' },
      { id: 'unescape-json', label: 'Unescape String' },
      { id: 'extract-urls', label: 'Extract URLs' },
      { id: 'extract-emails', label: 'Extract Emails' },
      { id: 'extract-ips', label: 'Extract IPs' },
    ],
  },
];

export function TextTransformerLab() {
  const { copy } = useClipboard();
  const [input, setInput] = useState(SAMPLE_INPUT);
  const [op, setOp] = useState<TextOp>('camel');

  const output = useMemo(() => applyTextTransform(input, op), [input, op]);

  const inputStats = useMemo(() => {
    const lines = input ? input.split(/\r?\n/).length : 0;
    const words = input.trim() ? input.trim().split(/\s+/).length : 0;
    return { lines, words, chars: input.length };
  }, [input]);

  const outputStats = useMemo(() => {
    const lines = output ? output.split(/\r?\n/).length : 0;
    return { lines, chars: output.length };
  }, [output]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 text-xs text-zinc-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Type className="h-4 w-4 text-indigo-400" />
          <span className="text-sm font-semibold text-zinc-100">
            String, List &amp; Case Transformer
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800">
            <Upload className="h-3 w-3" /> Load File
            <input
              type="file"
              accept=".txt,.csv,.log,.json,.env,.sql"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setInput(await f.text());
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setInput(output)}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
          >
            <ArrowLeftRight className="h-3 w-3" /> Use Output as Input
          </button>
          <button
            type="button"
            onClick={() => void copy(output, { toastMessage: 'Copied transformed text' })}
            className="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
          >
            <Copy className="h-3 w-3" /> Copy Output
          </button>
          <button
            type="button"
            onClick={() => setInput('')}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
          >
            <Eraser className="h-3 w-3" /> Clear
          </button>
        </div>
      </div>

      {/* Operation Dropdowns */}
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800 bg-zinc-900/40 px-4 py-2">
        {OP_GROUPS.map((grp) => {
          const groupSelected = grp.ops.some((item) => item.id === op) ? op : '';
          return (
            <div key={grp.title} className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {grp.title}
              </span>
              <AppSelect
                ariaLabel={grp.title}
                value={groupSelected || '__pick__'}
                onValueChange={(val) => {
                  if (val !== '__pick__') setOp(val as TextOp);
                }}
                options={[
                  { value: '__pick__', label: `Select ${grp.title}...`, disabled: true },
                  ...grp.ops.map((item) => ({ value: item.id, label: item.label })),
                ]}
                className="min-w-[145px]"
              />
            </div>
          );
        })}
        <Badge variant="primary" className="ml-auto">
          Active: {OP_GROUPS.flatMap((g) => g.ops).find((o) => o.id === op)?.label ?? op}
        </Badge>
      </div>

      <ResizableSplit
        defaultRatio={50}
        left={
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
              <span>
                Input ({inputStats.lines} lines · {inputStats.words} words · {inputStats.chars} chars)
              </span>
              <button
                type="button"
                onClick={() => setInput(SAMPLE_INPUT)}
                className="text-indigo-400 hover:underline"
              >
                Sample
              </button>
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              spellCheck={false}
              placeholder="Paste lines, identifiers, SQL values, or text..."
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
            />
          </div>
        }
        right={
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
              <span>
                Output ({outputStats.lines} lines · {outputStats.chars} chars)
              </span>
            </div>
            <textarea
              readOnly
              value={output}
              spellCheck={false}
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-emerald-300 focus:outline-none"
            />
          </div>
        }
      />
    </div>
  );
}
