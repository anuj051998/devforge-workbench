import { BookmarkPlus, Braces, Check, CheckCircle2, Code2, Copy, Download, GitCompare, KeyRound, Pin, Search, Sparkles, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ExecuteResponsePayload, SavedExample } from '../../shared/types';
import { JsonHighlight } from './JsonHighlight';
import { LoadingSpinner } from './shared/LoadingSpinner';
import { useToast } from './ToastProvider';

const MAX_HIGHLIGHT_CHARS = 80_000;
const MAX_PRETTY_PARSE_CHARS = 300_000;
const MAX_FILTER_LINES = 500;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inferJsonSchema(val: unknown): Record<string, unknown> {
  if (val === null) return { type: 'null' };
  if (Array.isArray(val)) {
    return {
      type: 'array',
      items: val.length > 0 ? inferJsonSchema(val[0]) : {},
    };
  }
  switch (typeof val) {
    case 'string':
      return { type: 'string' };
    case 'number':
      return { type: Number.isInteger(val) ? 'integer' : 'number' };
    case 'boolean':
      return { type: 'boolean' };
    case 'object': {
      const entries = Object.entries(val as Record<string, unknown>);
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [k, v] of entries) {
        properties[k] = inferJsonSchema(v);
        if (v !== null && v !== undefined) required.push(k);
      }
      return {
        type: 'object',
        properties,
        ...(required.length > 0 ? { required } : {}),
      };
    }
    default:
      return {};
  }
}

function flattenJsonLeaves(
  val: unknown,
  prefix = '',
  out: Array<{ path: string; key: string; value: string }> = []
): Array<{ path: string; key: string; value: string }> {
  if (out.length >= 40) return out;
  if (val === null || val === undefined) return out;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    if (prefix) {
      const lastSeg = prefix.split(/[.[\]]+/).filter(Boolean).pop() || 'var';
      out.push({ path: prefix, key: lastSeg, value: String(val) });
    }
    return out;
  }
  if (Array.isArray(val)) {
    val.slice(0, 5).forEach((item, idx) => {
      flattenJsonLeaves(item, `${prefix}[${idx}]`, out);
    });
    return out;
  }
  if (typeof val === 'object') {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (out.length >= 40) break;
      flattenJsonLeaves(v, prefix ? `${prefix}.${k}` : k, out);
    }
  }
  return out;
}

export function ResponseViewer({
  response,
  previousResponse,
  examples = [],
  onSaveExample,
  onGenerateSchema,
  onSaveVarToEnv,
  onSendToTools,
  isSending,
  previewCapKb = 200,
  fontSize = 12,
  wordWrap = true,
}: {
  response: ExecuteResponsePayload | null;
  previousResponse?: ExecuteResponsePayload | null;
  examples?: SavedExample[];
  onSaveExample?: (example: SavedExample) => void;
  onGenerateSchema?: (schemaJson: string) => void;
  onSaveVarToEnv?: (varName: string, value: string) => void | Promise<void>;
  onSendToTools?: (
    tab: 'json-query' | 'json' | 'diff',
    payload: { jsonText?: string; diffLeft?: string; diffRight?: string }
  ) => void;
  isSending: boolean;
  previewCapKb?: number;
  fontSize?: number;
  wordWrap?: boolean;
}) {
  const [tab, setTab] = useState<
    'pretty' | 'raw' | 'preview' | 'visualize' | 'headers' | 'sent' | 'cookies' | 'tests' | 'console' | 'examples' | 'diff'
  >('pretty');
  const [selectedExampleId, setSelectedExampleId] = useState<string>('');
  const [pinnedBaseline, setPinnedBaseline] = useState<ExecuteResponsePayload | null>(null);
  const [showExtractVars, setShowExtractVars] = useState(false);
  const [extractFilter, setExtractFilter] = useState('');
  const [customVarNames, setCustomVarNames] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);
  const { notify } = useToast();

  const maxChars = Math.max(10_000, previewCapKb * 1024);
  const isTruncated = (response?.body?.length ?? 0) > maxChars;

  const { formattedBody, isJson, highlightSafe } = useMemo(() => {
    if (!response?.body) return { formattedBody: '', isJson: false, highlightSafe: false };
    const slice = isTruncated ? response.body.slice(0, maxChars) : response.body;
    if (isTruncated || slice.length > MAX_PRETTY_PARSE_CHARS) {
      return { formattedBody: slice, isJson: false, highlightSafe: false };
    }
    try {
      const parsed = JSON.parse(slice);
      const pretty = JSON.stringify(parsed, null, 2);
      return {
        formattedBody: pretty,
        isJson: true,
        highlightSafe: pretty.length <= MAX_HIGHLIGHT_CHARS,
      };
    } catch {
      return { formattedBody: slice, isJson: false, highlightSafe: false };
    }
  }, [response?.body, isTruncated, maxChars]);

  const jsonLeaves = useMemo(() => {
    if (!response?.body || !showExtractVars) return [];
    try {
      return flattenJsonLeaves(JSON.parse(response.body));
    } catch {
      return [];
    }
  }, [response?.body, showExtractVars]);

  const downloadFullBody = () => {
    if (!response) return;
    const blob = new Blob([response.body], { type: response.contentType || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = response.contentType.includes('json') ? 'response.json' : 'response.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isSending) {
    return (
      <LoadingSpinner
        showTimer
        label="Sending request via local Node.js runner..."
      />
    );
  }

  if (!response) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1 bg-zinc-950 text-xs text-zinc-500">
        <p>Hit <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">Send</kbd> or <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">Ctrl+Enter</kbd> to execute.</p>
        <p className="text-[11px] text-zinc-600">All requests run through your local Node.js server (zero CORS).</p>
      </div>
    );
  }

  const statusColor =
    response.status >= 200 && response.status < 300
      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      : response.status >= 300 && response.status < 400
        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
        : 'bg-rose-500/15 text-rose-400 border-rose-500/30';

  const headerEntries = Object.entries(response.headers);
  const sentHeaderEntries = Object.entries(response.requestHeaders ?? {});
  const mimeType = (response.contentType || 'text/plain').split(';')[0].trim().toLowerCase();
  const contentDisp =
    Object.entries(response.headers).find(
      ([k]) => k.toLowerCase() === 'content-disposition'
    )?.[1] ?? '';
  const dispFileMatch = contentDisp.match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i);
  const attachmentFileName = dispFileMatch?.[1]?.trim() || 'download';
  const isImageResponse = mimeType.startsWith('image/') && response.body.startsWith('data:image/');
  const isSvgResponse = mimeType === 'image/svg+xml' || (mimeType.startsWith('image/svg') && response.body.includes('<svg'));
  const isPdfResponse = mimeType === 'application/pdf' && response.body.startsWith('data:application/pdf');
  const isAudioResponse = mimeType.startsWith('audio/') && response.body.startsWith('data:audio/');
  const isVideoResponse = mimeType.startsWith('video/') && response.body.startsWith('data:video/');
  const isBinaryDataUrl = response.body.startsWith('data:') && !isImageResponse && !isPdfResponse && !isAudioResponse && !isVideoResponse;
  const isJsonResponse = mimeType === 'application/json' || mimeType.endsWith('+json');
  const isHtmlResponse = mimeType === 'text/html' || mimeType === 'application/xhtml+xml';
  const isCsvResponse = mimeType === 'text/csv';
  const testResults = response.testResults ?? [];
  const passedTests = testResults.filter((t) => t.passed).length;
  const scriptLogs = response.scriptLogs ?? [];

  const copyBody = async () => {
    await navigator.clipboard.writeText(tab === 'pretty' ? formattedBody : response.body);
    setCopied(true);
    notify('Response copied to clipboard', 'success');
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      {/* Status & Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
        <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs">
          {(
            [
              ['pretty', 'Pretty'],
              ['raw', 'Raw'],
              ['preview', 'Preview'],
              ...(response.visualizerHtml ? ([['visualize', 'Visualize']] as const) : []),
              ['headers', `Headers (${headerEntries.length})`],
              ['sent', `Sent (${sentHeaderEntries.length})`],
              ['cookies', `Cookies (${response.cookies.length})`],
              ['tests', `Tests (${passedTests}/${testResults.length})`],
              ['console', `Console (${scriptLogs.length})`],
              ['examples', `Examples (${examples.length})`],
              ['diff', 'Compare'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded px-2.5 py-1 font-medium transition ${
                tab === key
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {(tab === 'pretty' || tab === 'raw') && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter lines..."
                className="w-32 rounded border border-zinc-800 bg-zinc-900 py-0.5 pl-6 pr-2 text-[11px] text-zinc-200 focus:w-44 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
          <span className={`rounded border px-2 py-0.5 font-mono font-semibold ${statusColor}`}>
            {response.status || 'ERR'} {response.statusText}
          </span>
          <span className="font-mono text-zinc-400">{response.durationMs} ms</span>
          <span className="font-mono text-zinc-400">{formatBytes(response.sizeBytes)}</span>
          <button
            type="button"
            onClick={() => {
              setPinnedBaseline(response);
              setSelectedExampleId('__pinned__');
              notify('Pinned current response as Compare baseline', 'success');
            }}
            data-tooltip="Pin this response as baseline for Compare diff"
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition ${
              pinnedBaseline
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Pin className="h-3 w-3" />
            {pinnedBaseline ? 'Baseline Pinned' : 'Pin Baseline'}
          </button>
          <button
            type="button"
            onClick={copyBody}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          {onSaveExample && (
            <button
              type="button"
              onClick={() => {
                onSaveExample({
                  id: crypto.randomUUID(),
                  name: `Example ${examples.length + 1} (${response.status})`,
                  status: response.status,
                  statusText: response.statusText,
                  headers: response.headers,
                  body: response.body,
                  createdAt: new Date().toISOString(),
                });
                notify('Saved response as Example', 'success');
              }}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-indigo-300 hover:bg-zinc-800"
              title="Save this response as a mock example"
            >
              <BookmarkPlus className="h-3 w-3" />
              Save Example
            </button>
          )}
          {onGenerateSchema && (
            <button
              type="button"
              onClick={() => {
                try {
                  const parsed = JSON.parse(response.body);
                  const schema = {
                    $schema: 'http://json-schema.org/draft-07/schema#',
                    ...inferJsonSchema(parsed),
                  };
                  onGenerateSchema(JSON.stringify(schema, null, 2));
                  notify('Generated JSON Schema into request Schema tab', 'success');
                } catch {
                  notify('Response body is not valid JSON', 'error');
                }
              }}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-emerald-300 hover:bg-zinc-800"
              title="Infer JSON Schema from this response body"
            >
              <Sparkles className="h-3 w-3" />
              Generate Schema
            </button>
          )}
          {isJsonResponse && onSaveVarToEnv && (
            <button
              type="button"
              onClick={() => setShowExtractVars((v) => !v)}
              data-tooltip="Extract JSON field into active Environment & copy {{var}}"
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition ${
                showExtractVars
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-900 text-emerald-300 hover:bg-zinc-800'
              }`}
            >
              <KeyRound className="h-3 w-3" />
              Extract Var
            </button>
          )}
          {onSendToTools && response.body && (
            <>
              <button
                type="button"
                onClick={() =>
                  onSendToTools('json-query', { jsonText: formattedBody || response.body })
                }
                className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-sky-300 hover:bg-zinc-800"
                title="Query this response using SQL or JSONPath in Tools"
              >
                <Braces className="h-3 w-3" />
                JSON Query
              </button>
              <button
                type="button"
                onClick={() =>
                  onSendToTools('json', { jsonText: formattedBody || response.body })
                }
                className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-indigo-300 hover:bg-zinc-800"
                title="Generate C# / TS / Python / Go / SQL classes from this response"
              >
                <Code2 className="h-3 w-3" />
                C# / TS
              </button>
              {previousResponse?.body && (
                <button
                  type="button"
                  onClick={() =>
                    onSendToTools('diff', {
                      diffLeft: previousResponse.body,
                      diffRight: response.body,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-amber-300 hover:bg-zinc-800"
                  title="Compare previous and current response in Deep Diff"
                >
                  <GitCompare className="h-3 w-3" />
                  Deep Diff
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* 1-Click Extract JSON Value -> {{var}} Bar */}
      {showExtractVars && isJsonResponse && onSaveVarToEnv && (
        <div className="border-b border-zinc-800 bg-zinc-900/50 px-3 py-2 text-xs">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-300">
              Extract JSON Value → Save to Env & Copy {'{{var}}'}
            </span>
            <input
              type="text"
              value={extractFilter}
              onChange={(e) => setExtractFilter(e.target.value)}
              placeholder="Filter path or value..."
              className="w-48 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-200"
            />
          </div>
          {jsonLeaves.length === 0 ? (
            <div className="text-[11px] text-zinc-500">
              No primitive JSON fields found to extract.
            </div>
          ) : (
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {jsonLeaves
                .filter(
                  (l) =>
                    !extractFilter.trim() ||
                    l.path.toLowerCase().includes(extractFilter.toLowerCase()) ||
                    l.value.toLowerCase().includes(extractFilter.toLowerCase())
                )
                .map((leaf) => {
                  const varName = customVarNames[leaf.path] ?? leaf.key;
                  return (
                    <div
                      key={leaf.path}
                      className="flex items-center justify-between gap-2 rounded border border-zinc-800/80 bg-zinc-950/70 px-2 py-1"
                    >
                      <span className="w-40 truncate font-mono text-[11px] text-sky-300">
                        {leaf.path}
                      </span>
                      <span className="flex-1 truncate font-mono text-[11px] text-zinc-300">
                        {leaf.value}
                      </span>
                      <input
                        type="text"
                        value={varName}
                        onChange={(e) =>
                          setCustomVarNames((prev) => ({
                            ...prev,
                            [leaf.path]: e.target.value,
                          }))
                        }
                        className="w-28 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => void onSaveVarToEnv(varName, leaf.value)}
                        className="shrink-0 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-500"
                      >
                        Save & Copy {'{{' + varName + '}}'}
                      </button>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* Error banner if network error */}
      {response.error && (
        <div className="border-b border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300">
          {response.error}
        </div>
      )}

      {response.schemaErrors && response.schemaErrors.length > 0 && (
        <div className="border-b border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          <div className="font-semibold">Schema Validation Failed:</div>
          <ul className="mt-1 list-disc pl-4 font-mono text-[11px]">
            {response.schemaErrors.slice(0, 5).map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Large response lag-guard banner */}
      {isTruncated && (tab === 'pretty' || tab === 'raw') && (
        <div className="flex items-center justify-between border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
          <span>
            Large response ({formatBytes(response.sizeBytes)}) — showing first 200 KB to keep UI lag-free.
          </span>
          <button
            type="button"
            onClick={downloadFullBody}
            className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-500/30"
          >
            <Download className="h-3 w-3" />
            Download Full
          </button>
        </div>
      )}

      {/* Body Content */}
      <div className="flex-1 overflow-auto p-3">
        {tab === 'pretty' &&
          (isImageResponse ? (
            <div className="flex flex-col items-center gap-2 p-4">
              <img
                src={response.body}
                alt="Response preview"
                className="max-h-96 rounded border border-zinc-800 object-contain"
              />
              <span className="font-mono text-[11px] text-zinc-500">
                {response.contentType} · {formatBytes(response.sizeBytes)}
              </span>
            </div>
          ) : formattedBody ? (
            search.trim() ? (
              <pre
                style={{ fontSize: `${fontSize}px` }}
                className="whitespace-pre-wrap break-words font-mono leading-relaxed text-zinc-200"
              >
                {formattedBody
                  .split('\n')
                  .filter((line) => line.toLowerCase().includes(search.toLowerCase()))
                  .slice(0, MAX_FILTER_LINES)
                  .join('\n') || '(No matching lines)'}
              </pre>
            ) : isJson && highlightSafe ? (
              <JsonHighlight code={formattedBody} fontSize={fontSize} wordWrap={wordWrap} />
            ) : (
              <pre
                style={{ fontSize: `${fontSize}px` }}
                className={`font-mono leading-relaxed text-zinc-200 ${
                  wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                }`}
              >
                {formattedBody}
              </pre>
            )
          ) : (
            <span className="font-mono text-xs text-zinc-600">(Empty response body)</span>
          ))}

        {tab === 'preview' &&
          (isImageResponse ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-4">
              <img
                src={response.body}
                alt="Response preview"
                className="max-h-[75vh] rounded border border-zinc-800 object-contain"
              />
              <a
                href={response.body}
                download={attachmentFileName === 'download' ? `image.${mimeType.split('/')[1] || 'png'}` : attachmentFileName}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" /> Download Image ({formatBytes(response.sizeBytes)})
              </a>
            </div>
          ) : isSvgResponse ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-4">
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(response.body)}`}
                alt="SVG preview"
                className="max-h-[75vh] rounded border border-zinc-800 bg-white p-2 object-contain"
              />
              <button
                type="button"
                onClick={downloadFullBody}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" /> Download SVG
              </button>
            </div>
          ) : isPdfResponse ? (
            <div className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>PDF Document ({formatBytes(response.sizeBytes)})</span>
                <a
                  href={response.body}
                  download={attachmentFileName === 'download' ? 'document.pdf' : attachmentFileName}
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </a>
              </div>
              <iframe
                title="PDF Preview"
                src={response.body}
                className="h-full min-h-96 w-full flex-1 rounded border border-zinc-800 bg-white"
              />
            </div>
          ) : isAudioResponse ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6">
              <audio controls src={response.body} className="w-full max-w-md" />
              <a
                href={response.body}
                download={attachmentFileName}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" /> Download Audio ({mimeType})
              </a>
            </div>
          ) : isVideoResponse ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-4">
              <video controls src={response.body} className="max-h-[75vh] rounded border border-zinc-800" />
              <a
                href={response.body}
                download={attachmentFileName}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" /> Download Video ({mimeType})
              </a>
            </div>
          ) : isBinaryDataUrl ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-6 py-5">
                <div className="text-sm font-semibold text-zinc-100">{attachmentFileName}</div>
                <div className="mt-1 font-mono text-xs text-zinc-400">
                  {mimeType} · {formatBytes(response.sizeBytes)}
                </div>
                <a
                  href={response.body}
                  download={attachmentFileName}
                  className="mt-4 inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Download className="h-3.5 w-3.5" /> Download File
                </a>
              </div>
            </div>
          ) : isJsonResponse ? (
            <div className="space-y-2">
              <div className="text-[11px] font-mono text-zinc-500">
                JSON Preview ({mimeType})
              </div>
              <JsonHighlight
                code={formattedBody}
                fontSize={fontSize}
                wordWrap={wordWrap}
              />
            </div>
          ) : isCsvResponse ? (
            <div className="overflow-auto rounded border border-zinc-800">
              <table className="w-full border-collapse font-mono text-xs">
                <tbody>
                  {response.body
                    .split(/\r?\n/)
                    .filter(Boolean)
                    .slice(0, 200)
                    .map((line, rIdx) => (
                      <tr
                        key={rIdx}
                        className={rIdx === 0 ? 'bg-zinc-900 font-semibold text-zinc-200' : 'border-t border-zinc-800/70 text-zinc-300'}
                      >
                        {line.split(',').map((cell, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-1.5 border-r border-zinc-800/50">
                            {cell.replace(/^"|"$/g, '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : isHtmlResponse ? (
            <iframe
              title="HTML Preview"
              sandbox=""
              srcDoc={formattedBody}
              className="h-full min-h-96 w-full rounded border border-zinc-800 bg-white"
            />
          ) : (
            <pre
              style={{ fontSize: `${fontSize}px` }}
              className={`font-mono leading-relaxed text-zinc-200 ${
                wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
              }`}
            >
              {formattedBody || '(Empty response body)'}
            </pre>
          ))}

        {tab === 'visualize' && response.visualizerHtml && (
          <iframe
            title="Postman Visualizer"
            sandbox="allow-scripts"
            srcDoc={response.visualizerHtml}
            className="h-full min-h-80 w-full rounded border border-zinc-800 bg-white"
          />
        )}

        {tab === 'raw' && (
          <pre className="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-zinc-300">
            {formattedBody || <span className="text-zinc-600">(Empty response body)</span>}
          </pre>
        )}

        {tab === 'headers' && (
          <div className="overflow-hidden rounded-md border border-zinc-800">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-900 text-left text-zinc-400">
                  <th className="px-3 py-2 font-medium">Header</th>
                  <th className="px-3 py-2 font-medium">Value</th>
                </tr>
              </thead>
              <tbody>
                {headerEntries.map(([k, v]) => (
                  <tr key={k} className="border-b border-zinc-800/70 last:border-b-0">
                    <td className="px-3 py-1.5 font-mono text-zinc-300">{k}</td>
                    <td className="break-all px-3 py-1.5 font-mono text-zinc-400">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'sent' && (
          <div className="overflow-hidden rounded-md border border-zinc-800">
            {sentHeaderEntries.length === 0 ? (
              <div className="p-4 text-center text-zinc-500">No sent headers recorded.</div>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900 text-left text-zinc-400">
                    <th className="px-3 py-2 font-medium">Sent Header</th>
                    <th className="px-3 py-2 font-medium">Resolved Value</th>
                  </tr>
                </thead>
                <tbody>
                  {sentHeaderEntries.map(([k, v]) => (
                    <tr key={k} className="border-b border-zinc-800/70 last:border-b-0">
                      <td className="px-3 py-1.5 font-mono text-zinc-300">{k}</td>
                      <td className="break-all px-3 py-1.5 font-mono text-zinc-400">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'cookies' && (
          <div className="overflow-hidden rounded-md border border-zinc-800">
            {response.cookies.length === 0 ? (
              <div className="p-4 text-center text-xs text-zinc-500">
                No cookies returned in this response.
              </div>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900 text-left text-zinc-400">
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {response.cookies.map((c, idx) => (
                    <tr key={`${c.name}-${idx}`} className="border-b border-zinc-800/70 last:border-b-0">
                      <td className="px-3 py-1.5 font-mono text-zinc-300">{c.name}</td>
                      <td className="break-all px-3 py-1.5 font-mono text-zinc-400">{c.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {tab === 'tests' && (
          <div className="flex flex-col gap-2 text-xs">
            {testResults.length === 0 ? (
              <div className="p-4 text-center text-zinc-500">
                No post-response tests ran. Add <code className="text-zinc-300">pm.test(...)</code> in the Scripts tab.
              </div>
            ) : (
              testResults.map((t, i) => (
                <div
                  key={i}
                  className={`flex items-start gap-2 rounded-md border px-3 py-2 ${
                    t.passed
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {t.passed ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  )}
                  <div>
                    <div className="font-medium">{t.name}</div>
                    {t.error && <div className="mt-0.5 font-mono text-[11px]">{t.error}</div>}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'console' && (
          <div className="font-mono text-xs">
            {scriptLogs.length === 0 ? (
              <div className="p-4 text-center text-zinc-500">No script console output.</div>
            ) : (
              scriptLogs.map((line, i) => (
                <div key={i} className="border-b border-zinc-800/60 py-1 text-zinc-300">
                  {line}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'examples' && (
          <div className="flex flex-col gap-3 text-xs">
            {examples.length === 0 ? (
              <div className="p-4 text-center text-zinc-500">
                No saved examples yet. Click &ldquo;Save Example&rdquo; above to store a response for mock serving and comparison.
              </div>
            ) : (
              examples.map((ex) => (
                <div key={ex.id} className="rounded border border-zinc-800 bg-zinc-900/40 p-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold text-zinc-200">{ex.name}</span>
                    <span className="font-mono text-[11px] text-emerald-400">
                      {ex.status} {ex.statusText}
                    </span>
                  </div>
                  <pre className="max-h-40 overflow-auto rounded bg-zinc-950/60 p-2 font-mono text-[11px] text-zinc-300">
                    {ex.body.slice(0, 4000)}
                  </pre>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'diff' && (
          <div className="flex flex-col gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Compare current response against:</span>
              <select
                value={selectedExampleId}
                onChange={(e) => setSelectedExampleId(e.target.value)}
                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200"
              >
                <option value="">Previous Run</option>
                {pinnedBaseline && (
                  <option value="__pinned__">
                    Pinned Baseline ({pinnedBaseline.status} • {pinnedBaseline.durationMs}ms)
                  </option>
                )}
                {examples.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    Example: {ex.name}
                  </option>
                ))}
              </select>
              {onSendToTools && (
                <button
                  type="button"
                  onClick={() => {
                    const baseline =
                      selectedExampleId === '__pinned__'
                        ? (pinnedBaseline?.body ?? '')
                        : selectedExampleId
                        ? (examples.find((e) => e.id === selectedExampleId)?.body ?? '')
                        : (previousResponse?.body ?? '');
                    onSendToTools('diff', {
                      diffLeft: baseline,
                      diffRight: response.body,
                    });
                  }}
                  className="ml-auto flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-indigo-300 hover:bg-zinc-800"
                >
                  <GitCompare className="h-3 w-3" />
                  Open in Deep Diff
                </button>
              )}
            </div>
            {(() => {
              const baselineText =
                selectedExampleId === '__pinned__'
                  ? (pinnedBaseline?.body ?? '')
                  : selectedExampleId
                  ? (examples.find((e) => e.id === selectedExampleId)?.body ?? '')
                  : (previousResponse?.body ?? '');
              if (!baselineText) {
                return (
                  <div className="p-4 text-center text-zinc-500">
                    Send this request twice (or select a Saved Example) to view a line-by-line diff.
                  </div>
                );
              }
              const oldLines = baselineText.slice(0, 50_000).split('\n');
              const newLines = response.body.slice(0, 50_000).split('\n');
              const maxLen = Math.min(400, Math.max(oldLines.length, newLines.length));
              const rows: React.ReactNode[] = [];
              for (let i = 0; i < maxLen; i++) {
                const a = oldLines[i];
                const b = newLines[i];
                if (a === b) {
                  rows.push(
                    <div key={i} className="text-zinc-500">
                      {'  '}
                      {b ?? ''}
                    </div>
                  );
                } else {
                  if (a !== undefined) {
                    rows.push(
                      <div key={`-${i}`} className="bg-rose-500/15 text-rose-300">
                        - {a}
                      </div>
                    );
                  }
                  if (b !== undefined) {
                    rows.push(
                      <div key={`+${i}`} className="bg-emerald-500/15 text-emerald-300">
                        + {b}
                      </div>
                    );
                  }
                }
              }
              return (
                <pre className="max-h-96 overflow-auto rounded border border-zinc-800 bg-zinc-900/40 p-2.5 font-mono text-[11px]">
                  {rows}
                </pre>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
