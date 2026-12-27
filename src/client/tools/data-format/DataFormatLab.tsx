import yaml from 'js-yaml';
import { ArrowLeftRight, Copy, Table2, Upload, Wand2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

type SourceFormat = 'json' | 'csv' | 'md' | 'yaml';
type DestinationFormat = 'md' | 'csv' | 'json' | 'yaml' | 'sql';

const SOURCE_LABELS: Record<SourceFormat, string> = {
  json: 'JSON',
  csv: 'CSV',
  md: 'Markdown Table',
  yaml: 'YAML',
};

const DESTINATION_LABELS: Record<DestinationFormat, string> = {
  md: 'Markdown Table',
  csv: 'CSV',
  json: 'JSON',
  yaml: 'YAML',
  sql: 'SQL INSERT',
};

const SAMPLES: Record<SourceFormat, string> = {
  json: '[\n  { "id": 1, "service": "auth-api", "status": "healthy", "p95_ms": 42 },\n  { "id": 2, "service": "orders-api", "status": "degraded", "p95_ms": 215 }\n]',
  csv: 'id,service,status,p95_ms\n1,auth-api,healthy,42\n2,orders-api,degraded,215',
  md: '| id | service | status | p95_ms |\n| --- | --- | --- | --- |\n| 1 | auth-api | healthy | 42 |\n| 2 | orders-api | degraded | 215 |',
  yaml: '- id: 1\n  service: auth-api\n  status: healthy\n  p95_ms: 42\n- id: 2\n  service: orders-api\n  status: degraded\n  p95_ms: 215\n',
};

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

function parseMarkdownTable(mdText: string): { headers: string[]; rows: string[][] } {
  const lines = mdText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.includes('|'));
  if (lines.length === 0) return { headers: [], rows: [] };
  const splitRow = (line: string) =>
    line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
  const headers = splitRow(lines[0]);
  const dataLines = lines.slice(1).filter((l) => !/^[\s|:-]+$/.test(l));
  const rows = dataLines.map(splitRow);
  return { headers, rows };
}

function toMarkdownTable(headers: string[], rows: string[][]): string {
  if (headers.length === 0) return '';
  const esc = (s: string) => s.replace(/\|/g, '\\|');
  const head = `| ${headers.map(esc).join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${headers.map((_, i) => esc(r[i] ?? '')).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

function toRecords(
  source: SourceFormat,
  input: string
): { records: Array<Record<string, unknown>>; headers: string[]; rows: string[][] } {
  if (source === 'csv') {
    const parsed = parseCsvRows(input);
    if (parsed.length === 0) throw new Error('Provide CSV lines');
    const [headers, ...rows] = parsed;
    const records = rows.map((r) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        obj[h || `col_${i}`] = r[i] ?? '';
      });
      return obj;
    });
    return { records, headers, rows };
  }

  if (source === 'md') {
    const { headers, rows } = parseMarkdownTable(input);
    if (headers.length === 0) throw new Error('Provide a Markdown table');
    const records = rows.map((r) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        obj[h || `col_${i}`] = r[i] ?? '';
      });
      return obj;
    });
    return { records, headers, rows };
  }

  const parsed = source === 'yaml' ? yaml.load(input) : JSON.parse(input);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  const records = arr.filter(
    (r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object'
  );
  const headers = Array.from(new Set(records.flatMap((r) => Object.keys(r))));
  if (headers.length === 0) {
    throw new Error(`Provide a ${source.toUpperCase()} object or array of objects`);
  }
  const rows = records.map((r) =>
    headers.map((h) => {
      const v = r[h];
      if (v === null || v === undefined) return '';
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
    })
  );
  return { records, headers, rows };
}

function toSqlInserts(
  headers: string[],
  records: Array<Record<string, unknown>>,
  tableName = 'records'
): string {
  const cols = headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(', ');
  return records
    .map((rec) => {
      const vals = headers
        .map((h) => {
          const v = rec[h];
          if (v === null || v === undefined) return 'NULL';
          if (typeof v === 'number' || typeof v === 'boolean') return String(v);
          const str = typeof v === 'object' ? JSON.stringify(v) : String(v);
          return `'${str.replace(/'/g, "''")}'`;
        })
        .join(', ');
      return `INSERT INTO ${tableName} (${cols}) VALUES (${vals});`;
    })
    .join('\n');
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

  const [source, setSource] = usePersistedToolState<SourceFormat>('data-format', 'source', 'json');
  const [destination, setDestination] = usePersistedToolState<DestinationFormat>('data-format', 'destination', 'md');
  const [input, setInput] = usePersistedToolState('data-format', 'input', SAMPLES.json);

  const { output, error } = useMemo(() => {
    try {
      const { records, headers, rows } = toRecords(source, input);
      if (destination === 'md') {
        return { output: toMarkdownTable(headers, rows), error: null };
      }
      if (destination === 'csv') {
        const csvLines = [
          headers.join(','),
          ...rows.map((r) =>
            r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')
          ),
        ];
        return { output: csvLines.join('\n'), error: null };
      }
      if (destination === 'yaml') {
        return { output: yaml.dump(records), error: null };
      }
      if (destination === 'sql') {
        return { output: toSqlInserts(headers, records), error: null };
      }
      return { output: JSON.stringify(records, null, 2), error: null };
    } catch (e) {
      return {
        output: '',
        error: e instanceof Error ? e.message : 'Conversion failed',
      };
    }
  }, [input, source, destination]);

  const handleSourceChange = (nextSource: SourceFormat) => {
    setSource(nextSource);
    const trimmed = input.trim();
    const isDefaultSample = Object.values(SAMPLES).some(
      (sample) => sample.trim() === trimmed
    );
    if (isDefaultSample || !trimmed) {
      setInput(SAMPLES[nextSource]);
    }
  };

  const canSwap = destination !== 'sql';
  const handleSwap = () => {
    if (!canSwap) return;
    const nextSource = destination as SourceFormat;
    const nextDest = source as DestinationFormat;
    setSource(nextSource);
    setDestination(nextDest);
    if (output) setInput(output);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            Data Converter
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-zinc-400 [html.light_&]:text-slate-600">
            <span>Source</span>
            <select
              aria-label="Source format"
              value={source}
              onChange={(e) => handleSourceChange(e.target.value as SourceFormat)}
              className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-100 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
            >
              {(Object.keys(SOURCE_LABELS) as SourceFormat[]).map((k) => (
                <option key={k} value={k}>
                  {SOURCE_LABELS[k]}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleSwap}
            disabled={!canSwap}
            title="Swap Source and Destination"
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>

          <label className="flex items-center gap-1.5 text-xs text-zinc-400 [html.light_&]:text-slate-600">
            <span>Destination</span>
            <select
              aria-label="Destination format"
              value={destination}
              onChange={(e) => setDestination(e.target.value as DestinationFormat)}
              className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-100 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
            >
              {(Object.keys(DESTINATION_LABELS) as DestinationFormat[]).map((k) => (
                <option key={k} value={k}>
                  {DESTINATION_LABELS[k]}
                </option>
              ))}
            </select>
          </label>

          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700">
            <Upload className="h-3.5 w-3.5" /> Load File
            <input
              type="file"
              accept=".csv,.json,.md,.yaml,.yml,.txt"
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
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-data-format-lab"
        left={
          <div className="flex h-full flex-col" onKeyDown={onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600">
              <span>Input ({SOURCE_LABELS[source]})</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openFind}
                  title="Find & Replace (Ctrl+F / Ctrl+H)"
                  className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 [html.light_&]:hover:bg-slate-200"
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
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none [html.light_&]:bg-white [html.light_&]:text-slate-900"
            />
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-auto p-3">
            {error ? (
              <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300 [html.light_&]:text-rose-700">
                {error}
              </div>
            ) : (
              <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-emerald-300 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-emerald-800">
                {output}
              </pre>
            )}
          </div>
        }
      />
    </div>
  );
}
