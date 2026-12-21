import { Copy, Table2, Upload, Wand2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';

type FormatAction = 'json-to-md' | 'csv-to-md' | 'csv-to-json' | 'json-to-csv' | 'format-sql' | 'format-json';

function parseCsvRows(csvText: string): string[][] {
  return csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) =>
      line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''))
    );
}

function toMarkdownTable(headers: string[], rows: string[][]): string {
  if (headers.length === 0) return '';
  const esc = (s: string) => s.replace(/\|/g, '\\|');
  const head = `| ${headers.map(esc).join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${headers.map((_, i) => esc(r[i] ?? '')).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

function formatSqlQuery(sql: string): string {
  const keywords = [
    'SELECT',
    'FROM',
    'WHERE',
    'INNER JOIN',
    'LEFT JOIN',
    'RIGHT JOIN',
    'FULL JOIN',
    'JOIN',
    'ON',
    'GROUP BY',
    'HAVING',
    'ORDER BY',
    'LIMIT',
    'OFFSET',
    'INSERT INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE FROM',
    'UNION ALL',
    'UNION',
  ];
  let out = sql.replace(/\s+/g, ' ').trim();
  for (const kw of keywords) {
    const re = new RegExp(`\\b${kw}\\b`, 'gi');
    out = out.replace(re, `\n${kw}`);
  }
  return out
    .replace(/^\n+/, '')
    .replace(/,\s*/g, ',\n  ')
    .replace(/\b(AND|OR)\b/gi, (m) => `\n  ${m.toUpperCase()}`);
}

export function DataFormatLab() {
  const { notify } = useToast();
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
  const [mode, setMode] = useState<FormatAction>('json-to-md');
  const [input, setInput] = useState(
    '[\n  { "id": 1, "service": "auth-api", "status": "healthy", "p95_ms": 42 },\n  { "id": 2, "service": "orders-api", "status": "degraded", "p95_ms": 215 }\n]'
  );

  const { output, error } = useMemo(() => {
    try {
      if (mode === 'format-sql') {
        return { output: formatSqlQuery(input), error: null };
      }
      if (mode === 'format-json') {
        return { output: JSON.stringify(JSON.parse(input), null, 2), error: null };
      }
      if (mode === 'csv-to-md' || mode === 'csv-to-json') {
        const rows = parseCsvRows(input);
        if (rows.length < 1) return { output: '', error: 'Provide CSV lines' };
        const [headers, ...data] = rows;
        if (mode === 'csv-to-md') {
          return { output: toMarkdownTable(headers, data), error: null };
        }
        const objs = data.map((r) => {
          const obj: Record<string, string> = {};
          headers.forEach((h, i) => {
            obj[h || `col_${i}`] = r[i] ?? '';
          });
          return obj;
        });
        return { output: JSON.stringify(objs, null, 2), error: null };
      }

      // JSON input
      const parsed = JSON.parse(input);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const cols = Array.from(
        new Set(
          arr.flatMap((r) =>
            r && typeof r === 'object' ? Object.keys(r as Record<string, unknown>) : []
          )
        )
      );
      if (cols.length === 0) {
        return { output: '', error: 'Provide a JSON object or array of objects' };
      }
      const rows = arr.map((r) =>
        cols.map((c) => {
          const v = (r as Record<string, unknown>)?.[c];
          if (v === null || v === undefined) return '';
          return typeof v === 'object' ? JSON.stringify(v) : String(v);
        })
      );
      if (mode === 'json-to-md') {
        return { output: toMarkdownTable(cols, rows), error: null };
      }
      const csvLines = [
        cols.join(','),
        ...rows.map((r) =>
          r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')
        ),
      ];
      return { output: csvLines.join('\n'), error: null };
    } catch (e) {
      return {
        output: '',
        error: e instanceof Error ? e.message : 'Conversion failed',
      };
    }
  }, [input, mode]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-semibold text-zinc-100">
            CSV / JSON / Markdown Table &amp; SQL Formatter
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['json-to-md', 'JSON → MD Table'],
              ['csv-to-md', 'CSV → MD Table'],
              ['csv-to-json', 'CSV → JSON'],
              ['json-to-csv', 'JSON → CSV'],
              ['format-json', 'Format JSON'],
              ['format-sql', 'Format SQL'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                if (id === 'format-sql' && !/select/i.test(input)) {
                  setInput(
                    'select u.id, u.email, count(o.id) as order_count from users u left join orders o on o.user_id = u.id where u.active = 1 and o.amount > 50 group by u.id, u.email order by order_count desc limit 25;'
                  );
                } else if (
                  (id === 'csv-to-md' || id === 'csv-to-json') &&
                  input.trim().startsWith('[')
                ) {
                  setInput('id,service,status,p95_ms\n1,auth-api,healthy,42\n2,orders-api,degraded,215');
                }
              }}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                mode === id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800">
            <Upload className="h-3.5 w-3.5" /> Load File
            <input
              type="file"
              accept=".csv,.json,.md,.sql,.txt"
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
              navigator.clipboard.writeText(output);
              notify('Copied output', 'success');
            }}
            disabled={!output}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-data-format-lab"
        left={
          <div className="flex h-full flex-col" onKeyDown={onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
              <span>Input</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openFind}
                  title="Find & Replace (Ctrl+F / Ctrl+H)"
                  className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                >
                  Ctrl+F
                </button>
                <span className="flex items-center gap-1 text-[10px] text-zinc-500">
                  <Wand2 className="h-3 w-3" /> Live transform
                </span>
              </div>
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
          <div className="flex h-full flex-col overflow-auto p-3">
          {error ? (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
              {error}
            </div>
          ) : (
            <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-emerald-300">
              {output}
            </pre>
          )}
          </div>
        }
      />
    </div>
  );
}
