import { Copy, Download, FileWarning, Search, ScrollText, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { JsonHighlight } from '../../components/JsonHighlight';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';

type LogLevel = 'ERROR' | 'WARN' | 'INFO' | 'DEBUG' | 'OTHER';

interface ParsedLogEntry {
  id: number;
  timestamp: string;
  level: LogLevel;
  message: string;
  raw: string;
  json?: Record<string, unknown>;
}

const SAMPLE_LOGS = `{"timestamp":"2026-12-21T08:10:01.120Z","level":"INFO","service":"auth-api","message":"Server listening on port 4310","env":"prod"}
{"timestamp":"2026-12-21T08:10:04.455Z","level":"WARN","service":"orders-api","message":"Slow downstream response","latencyMs":842,"orderId":"ORD-991"}
{"timestamp":"2026-12-21T08:10:07.882Z","level":"ERROR","service":"billing-api","message":"Payment gateway timeout","attempt":3,"error":"ETIMEDOUT"}
2026-12-21T08:10:09.010Z [ERROR] Unhandled exception in PaymentWorker
   at PaymentWorker.ProcessAsync(Order order) in /src/Worker.cs:line 84
   at Program.Main(String[] args) in /src/Program.cs:line 22
2026-12-21T08:10:12.300Z [DEBUG] Cache hit for key session:u-102`;

function normalizeLevel(raw: unknown): LogLevel {
  const s = String(raw ?? '').toUpperCase();
  if (s.includes('ERR') || s.includes('FATAL') || s.includes('CRIT')) return 'ERROR';
  if (s.includes('WARN')) return 'WARN';
  if (s.includes('INF')) return 'INFO';
  if (s.includes('DBG') || s.includes('DEBUG') || s.includes('TRACE')) return 'DEBUG';
  return 'OTHER';
}

function parseLogs(text: string): ParsedLogEntry[] {
  const lines = text.split(/\r?\n/);
  const entries: ParsedLogEntry[] = [];
  let current: ParsedLogEntry | null = null;
  let nextId = 1;

  for (const line of lines) {
    if (!line.trim()) continue;
    const trimmed = line.trim();

    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, unknown>;
        const ts = String(
          obj.timestamp ?? obj.time ?? obj.ts ?? obj['@t'] ?? ''
        );
        const lvl = normalizeLevel(obj.level ?? obj.severity ?? obj['@l'] ?? obj.lvl);
        const msg = String(
          obj.message ?? obj.msg ?? obj['@m'] ?? obj['@mt'] ?? trimmed
        );
        current = {
          id: nextId++,
          timestamp: ts,
          level: lvl,
          message: msg,
          raw: line,
          json: obj,
        };
        entries.push(current);
        continue;
      } catch {
        // fall through to plain-text parsing
      }
    }

    // Stack-trace / indented continuation lines attach to previous entry
    if (/^\s+(at |in |---|\.\.\.|Caused by:)/.test(line) && current) {
      current.raw += `\n${line}`;
      continue;
    }

    const tsMatch = line.match(
      /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)\s*/
    );
    const lvlMatch = line.match(/\[(ERROR|ERR|WARN|WARNING|INFO|INF|DEBUG|DBG|TRACE|FATAL)\]/i)
      ?? line.match(/\b(ERROR|WARN|INFO|DEBUG|FATAL)\b/);

    current = {
      id: nextId++,
      timestamp: tsMatch?.[1] ?? '',
      level: normalizeLevel(lvlMatch?.[1] ?? ''),
      message: line,
      raw: line,
    };
    entries.push(current);
  }

  return entries;
}

const LEVEL_STYLES: Record<LogLevel, string> = {
  ERROR: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  WARN: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  INFO: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  DEBUG: 'border-zinc-700 bg-zinc-800/70 text-zinc-300',
  OTHER: 'border-zinc-800 bg-zinc-900 text-zinc-400',
};

export function LogViewerPanel() {
  const { notify } = useToast();
  const [rawText, setRawText] = useState(SAMPLE_LOGS);
  const [levelFilter, setLevelFilter] = useState<'ALL' | LogLevel>('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const parsed = useMemo(() => parseLogs(rawText), [rawText]);

  const counts = useMemo(() => {
    const c: Record<'ALL' | LogLevel, number> = {
      ALL: parsed.length,
      ERROR: 0,
      WARN: 0,
      INFO: 0,
      DEBUG: 0,
      OTHER: 0,
    };
    for (const item of parsed) c[item.level] += 1;
    return c;
  }, [parsed]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return parsed.filter((item) => {
      if (levelFilter !== 'ALL' && item.level !== levelFilter) return false;
      if (!q) return true;
      return item.raw.toLowerCase().includes(q) || item.message.toLowerCase().includes(q);
    });
  }, [parsed, levelFilter, query]);

  const selected = filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 text-xs text-zinc-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <ScrollText className="h-4 w-4 text-emerald-400" />
          <span className="text-sm font-semibold text-zinc-100">
            Log, NDJSON &amp; Stack-Trace Viewer
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter logs..."
              className="w-48 rounded border border-zinc-800 bg-zinc-900 py-1 pl-7 pr-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800">
            <Upload className="h-3 w-3" /> Load .log / .ndjson
            <input
              type="file"
              accept=".log,.ndjson,.jsonl,.txt,.json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setRawText(await f.text());
                  notify(`Loaded ${f.name}`, 'success');
                }
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              const out = filtered.map((e) => e.raw).join('\n');
              const blob = new Blob([out], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'filtered-logs.log';
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
          >
            <Download className="h-3 w-3" /> Export Filtered
          </button>
        </div>
      </div>

      {/* Level Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800 bg-zinc-900/40 px-4 py-1.5">
        {(['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG'] as const).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setLevelFilter(lvl)}
            className={`rounded px-2.5 py-0.5 text-[11px] font-medium transition ${
              levelFilter === lvl
                ? 'bg-indigo-600 text-white'
                : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {lvl} ({counts[lvl]})
          </button>
        ))}
        <button
          type="button"
          onClick={() => setRawText(SAMPLE_LOGS)}
          className="ml-auto text-[11px] text-indigo-400 hover:underline"
        >
          Sample Logs
        </button>
      </div>

      <ResizableSplit
        defaultRatio={38}
        left={
          <div className="flex h-full flex-col">
            <div className="border-b border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
              Raw Log / NDJSON Input
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              placeholder="Paste .log or JSON-lines (NDJSON) here..."
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300 focus:outline-none"
            />
          </div>
        }
        right={
          <ResizableSplit
            defaultRatio={58}
            left={
              <div className="flex h-full flex-col overflow-hidden">
                <div className="border-b border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
                  Parsed Entries ({filtered.length})
                </div>
                <div className="flex-1 divide-y divide-zinc-800/70 overflow-y-auto">
                  {filtered.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 p-8 text-zinc-500">
                      <FileWarning className="h-5 w-5" />
                      <span>No matching log entries</span>
                    </div>
                  ) : (
                    filtered.map((entry) => (
                      <div
                        key={entry.id}
                        onClick={() => setSelectedId(entry.id)}
                        className={`cursor-pointer px-3 py-2 transition ${
                          selected?.id === entry.id
                            ? 'bg-indigo-500/10'
                            : 'hover:bg-zinc-900/60'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${LEVEL_STYLES[entry.level]}`}
                          >
                            {entry.level}
                          </span>
                          {entry.timestamp && (
                            <span className="font-mono text-[10px] text-zinc-500">
                              {entry.timestamp}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate font-mono text-[11px] text-zinc-200">
                          {entry.message}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            }
            right={
              <div className="flex h-full flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
                  <span>Entry Details</span>
                  {selected && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          selected.json
                            ? JSON.stringify(selected.json, null, 2)
                            : selected.raw
                        );
                        notify('Copied log entry', 'success');
                      }}
                      className="flex items-center gap-1 text-indigo-400 hover:underline"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  )}
                </div>
                <div className="flex-1 overflow-auto p-3">
                  {!selected ? (
                    <div className="text-zinc-500">Select a log entry to inspect.</div>
                  ) : selected.json ? (
                    <JsonHighlight code={JSON.stringify(selected.json, null, 2)} fontSize={11} />
                  ) : (
                    <pre className="whitespace-pre-wrap font-mono text-[11px] text-zinc-200">
                      {selected.raw}
                    </pre>
                  )}
                </div>
              </div>
            }
          />
        }
      />
    </div>
  );
}
