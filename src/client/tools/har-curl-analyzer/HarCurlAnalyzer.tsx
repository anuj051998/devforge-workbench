import { FileCode2, FolderPlus, Search, Terminal, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { HttpRequestItem, ProjectData } from '../../../shared/types';
import { ResizableSplit } from '../../components/ResizableSplit';
import { ToolHistoryDrawer } from '../../components/shared/ToolHistoryDrawer';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

interface HarEntry {
  id: string;
  method: string;
  url: string;
  domain: string;
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  mimeType: string;
  requestHeaders: Record<string, string>;
  requestBody: string;
  responseHeaders: Record<string, string>;
  responseBody: string;
}

export function HarCurlAnalyzer({ project }: { project?: ProjectData }) {
  const { notify } = useToast();
  const [mode, setMode] = usePersistedToolState<'har' | 'curl'>('har-curl-analyzer', 'mode', 'har');
  const [harText, setHarText] = usePersistedToolState('har-curl-analyzer', 'harText', '');
  const [curlText, setCurlText] = usePersistedToolState(
    'har-curl-analyzer',
    'curlText',
    `curl -X GET "https://httpbin.org/get?source=devforge" -H "Accept: application/json"\ncurl -X POST "https://httpbin.org/post" -H "Content-Type: application/json" -d '{"hello":"world"}'`
  );
  const [harEntries, setHarEntries] = useState<HarEntry[]>([]);
  const [harSummary, setHarSummary] = useState<{
    totalRequests: number;
    totalBytes: number;
    avgDurationMs: number;
    errorCount: number;
  } | null>(null);
  const [curlRequests, setCurlRequests] = useState<HttpRequestItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  const handleAnalyzeHar = async (raw?: string) => {
    const content = raw ?? harText;
    const res = await fetch('/api/har-curl/analyze-har', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    const data = (await res.json()) as {
      entries?: HarEntry[];
      summary?: typeof harSummary;
      error?: string;
    };
    if (!res.ok) {
      notify(data.error || 'HAR analysis failed', 'error');
      return;
    }
    setHarEntries(data.entries ?? []);
    setHarSummary(data.summary ?? null);
    setSelectedId(data.entries?.[0]?.id ?? null);
    notify(`Analyzed ${data.entries?.length ?? 0} HAR entries`, 'success');
  };

  const handleAnalyzeCurl = async () => {
    const res = await fetch('/api/har-curl/analyze-curl', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ curlText }),
    });
    const data = (await res.json()) as { requests?: HttpRequestItem[]; error?: string };
    if (!res.ok) {
      notify(data.error || 'cURL analysis failed', 'error');
      return;
    }
    setCurlRequests(data.requests ?? []);
    setSelectedId(data.requests?.[0]?.id ?? null);
    notify(`Parsed ${data.requests?.length ?? 0} cURL command(s)`, 'success');
  };

  const handleSaveCollection = async () => {
    if (!project?.folderPath) {
      notify('Open a project workspace first', 'error');
      return;
    }
    const requests: HttpRequestItem[] =
      mode === 'curl'
        ? curlRequests
        : harEntries.map((e) => ({
            id: e.id,
            kind: 'http',
            name: `${e.method} ${e.url.slice(0, 48)}`,
            method: e.method as HttpRequestItem['method'],
            url: e.url,
            params: [],
            pathParams: [],
            headers: Object.entries(e.requestHeaders).map(([key, value], idx) => ({
              id: `${e.id}-h-${idx}`,
              key,
              value,
              enabled: true,
            })),
            auth: { type: 'none' },
            body: e.requestBody ? { mode: 'raw', raw: e.requestBody } : { mode: 'none' },
          }));
    if (requests.length === 0) {
      notify('Analyze HAR or cURL first', 'error');
      return;
    }
    const res = await fetch('/api/har-curl/export-collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath: project.folderPath,
        name: mode === 'har' ? 'HAR Analyzed Collection' : 'cURL Batch Collection',
        requests,
      }),
    });
    if (res.ok) {
      notify(`Saved ${requests.length} requests to project collection`, 'success');
    }
  };

  const filteredHar = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return harEntries;
    return harEntries.filter(
      (e) =>
        e.url.toLowerCase().includes(q) ||
        e.method.toLowerCase().includes(q) ||
        String(e.status).includes(q) ||
        e.requestBody.toLowerCase().includes(q) ||
        e.responseBody.toLowerCase().includes(q)
    );
  }, [harEntries, filterText]);

  const selectedHar = filteredHar.find((e) => e.id === selectedId) ?? filteredHar[0] ?? null;
  const selectedCurl = curlRequests.find((r) => r.id === selectedId) ?? curlRequests[0] ?? null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            HAR &amp; cURL Analyzer
          </span>
          <div className="flex rounded border border-zinc-800 bg-zinc-900 p-0.5 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
            <button
              type="button"
              onClick={() => setMode('har')}
              className={`rounded px-2.5 py-0.5 font-medium ${
                mode === 'har' ? 'bg-indigo-600 text-white' : 'text-zinc-400 [html.light_&]:text-slate-600'
              }`}
            >
              HAR Waterfall
            </button>
            <button
              type="button"
              onClick={() => setMode('curl')}
              className={`rounded px-2.5 py-0.5 font-medium ${
                mode === 'curl' ? 'bg-indigo-600 text-white' : 'text-zinc-400 [html.light_&]:text-slate-600'
              }`}
            >
              Batch cURL
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'har' ? (
            <>
              <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700">
                <Upload className="h-3.5 w-3.5" /> Load .har
                <input
                  type="file"
                  accept=".har,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const txt = await f.text();
                    setHarText(txt);
                    void handleAnalyzeHar(txt);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => void handleAnalyzeHar()}
                className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
              >
                Analyze HAR
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleAnalyzeCurl()}
              className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Terminal className="h-3.5 w-3.5" /> Parse cURLs
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSaveCollection()}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <FolderPlus className="h-3.5 w-3.5" /> Save to Collection
          </button>
          <ToolHistoryDrawer tool="har-curl-analyzer" />
        </div>
      </div>

      {harSummary && mode === 'har' && (
        <div className="flex flex-wrap gap-4 border-b border-zinc-800 bg-zinc-900/30 px-4 py-1.5 text-xs text-zinc-300 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-700">
          <span>Requests: <strong>{harSummary.totalRequests}</strong></span>
          <span>Errors: <strong className="text-rose-400">{harSummary.errorCount}</strong></span>
          <span>Avg Time: <strong>{harSummary.avgDurationMs} ms</strong></span>
          <span>Total Size: <strong>{(harSummary.totalBytes / 1024).toFixed(1)} KB</strong></span>
        </div>
      )}

      <ResizableSplit
        storageKey="lp-split-har-curl"
        left={
          <div className="flex h-full flex-col overflow-hidden">
            {mode === 'har' ? (
              harEntries.length === 0 ? (
                <textarea
                  value={harText}
                  onChange={(e) => setHarText(e.target.value)}
                  placeholder="Paste HAR JSON here or click Load .har..."
                  spellCheck={false}
                  className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none [html.light_&]:bg-white [html.light_&]:text-slate-800"
                />
              ) : (
                <>
                  <div className="border-b border-zinc-800 p-2 [html.light_&]:border-slate-200">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                      <input
                        type="text"
                        value={filterText}
                        onChange={(e) => setFilterText(e.target.value)}
                        placeholder="Filter URL, method, status, body..."
                        className="w-full rounded border border-zinc-800 bg-zinc-900 py-1 pl-8 pr-2 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto">
                    {filteredHar.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setSelectedId(e.id)}
                        className={`w-full border-b border-zinc-900 px-3 py-2 text-left text-xs [html.light_&]:border-slate-200 ${
                          selectedHar?.id === e.id
                            ? 'bg-indigo-600/15 [html.light_&]:bg-indigo-50'
                            : 'hover:bg-zinc-900/60 [html.light_&]:hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-indigo-400">{e.method}</span>
                          <span className="truncate flex-1 text-zinc-200 [html.light_&]:text-slate-800">{e.url}</span>
                          <span className="font-mono text-[11px] text-emerald-400">{e.status}</span>
                          <span className="font-mono text-[10px] text-zinc-500">{e.durationMs}ms</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )
            ) : (
              <div className="flex h-full flex-col">
                <textarea
                  value={curlText}
                  onChange={(e) => setCurlText(e.target.value)}
                  spellCheck={false}
                  className="h-44 shrink-0 resize-none border-b border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-800"
                />
                <div className="flex-1 overflow-y-auto">
                  {curlRequests.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedId(r.id)}
                      className={`w-full border-b border-zinc-900 px-3 py-2 text-left text-xs [html.light_&]:border-slate-200 ${
                        selectedCurl?.id === r.id
                          ? 'bg-indigo-600/15 [html.light_&]:bg-indigo-50'
                          : 'hover:bg-zinc-900/60'
                      }`}
                    >
                      <span className="mr-2 font-mono font-semibold text-indigo-400">{r.method}</span>
                      <span className="truncate text-zinc-200 [html.light_&]:text-slate-800">{r.url}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-auto p-3">
            {mode === 'har' && selectedHar ? (
              <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-800">
                {JSON.stringify(selectedHar, null, 2)}
              </pre>
            ) : mode === 'curl' && selectedCurl ? (
              <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-emerald-300 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-emerald-800">
                {JSON.stringify(selectedCurl, null, 2)}
              </pre>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                Load a HAR archive or parse cURL commands to inspect details.
              </div>
            )}
          </div>
        }
      />
    </div>
  );
}
