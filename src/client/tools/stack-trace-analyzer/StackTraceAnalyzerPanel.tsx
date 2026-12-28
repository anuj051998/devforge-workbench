import {
  AlertTriangle,
  Bug,
  Check,
  Copy,
  FileWarning,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import { LoadingSpinner } from '../../components/shared/LoadingSpinner';
import { Badge, Button, Input, ScrollArea, TextArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';
import { analyzeStackTrace, type StackLanguage } from './stackTraceParser';

const PREF_ITEM_NAME = '__pref_default_language__';

const LANGUAGE_OPTIONS: Array<{ value: StackLanguage | 'auto'; label: string }> = [
  { value: 'auto', label: 'Auto-Detect' },
  { value: 'dotnet', label: '.NET / C#' },
  { value: 'javascript', label: 'JavaScript / Node.js' },
  { value: 'java', label: 'Java / Kotlin' },
  { value: 'python', label: 'Python' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
];

interface SavedStackItem {
  id: string;
  name: string;
  payload: string;
  createdAt: string;
}

const SAMPLES: Record<string, string> = {
  'Node.js': `TypeError: Cannot read properties of undefined (reading 'userId')
    at AuthMiddleware.verify (C:\\app\\src\\server\\middleware\\auth.ts:42:19)
    at processRequest (C:\\app\\src\\server\\router.ts:108:11)
    at Layer.handle (C:\\app\\node_modules\\express\\lib\\router\\layer.js:95:5)
    at node:internal/process/task_queues:95:5`,
  '.NET / C#': `System.NullReferenceException: Object reference not set to an instance of an object.
   at OrderService.Services.CheckoutService.CreateOrderAsync(CartDto cart) in C:\\src\\OrderService\\CheckoutService.cs:line 87
   at OrderService.Controllers.OrdersController.Post(CartDto cart) in C:\\src\\OrderService\\OrdersController.cs:line 34
   at Microsoft.AspNetCore.Mvc.Infrastructure.ActionMethodExecutor.Execute()
--- End of inner exception stack trace ---`,
  Python: `Traceback (most recent call last):
  File "/usr/local/lib/python3.11/site-packages/uvicorn/protocols/http/h11_impl.py", line 408, in run_asgi
    result = await app(scope, receive, send)
  File "/app/api/routes/users.py", line 54, in get_profile
    return {"id": int(user_id)}
ValueError: invalid literal for int() with base 10: 'abc'`,
  Java: `java.lang.NullPointerException: Cannot invoke "com.acme.User.getEmail()" because "user" is null
	at com.acme.billing.InvoiceService.sendReceipt(InvoiceService.java:63)
	at com.acme.billing.InvoiceController.create(InvoiceController.java:29)
	at org.springframework.web.servlet.FrameworkServlet.service(FrameworkServlet.java:885)`,
};

export function StackTraceAnalyzerPanel({
  seedTrace,
  seedKey,
}: {
  seedTrace?: string;
  seedKey?: number;
} = {}) {
  const { notify } = useToast();
  const { copiedKey, copy } = useClipboard(1200);

  const [input, setInput] = useState(seedTrace || SAMPLES['Node.js']);
  const [selectedLang, setSelectedLang] = useState<StackLanguage | 'auto'>('auto');
  const [appOnly, setAppOnly] = useState(true);
  const [saved, setSaved] = useState<SavedStackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saveName, setSaveName] = useState('');

  useEffect(() => {
    if (seedTrace) setInput(seedTrace);
  }, [seedTrace, seedKey]);

  const analysis = useMemo(
    () => analyzeStackTrace(input, selectedLang),
    [input, selectedLang]
  );
  const visibleFrames = appOnly && analysis.appFrames.length > 0 ? analysis.appFrames : analysis.frames;

  const loadSaved = useCallback(async () => {
    try {
      const res = await fetch('/api/stack-trace-analyzer/items');
      if (res.ok) {
        const data = (await res.json()) as { items?: SavedStackItem[] };
        const all = data.items ?? [];
        const pref = all.find((x) => x.name === PREF_ITEM_NAME);
        if (pref?.payload) {
          setSelectedLang(pref.payload as StackLanguage | 'auto');
        }
        setSaved(all.filter((x) => x.name !== PREF_ITEM_NAME));
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  const handleLanguageChange = async (lang: StackLanguage | 'auto') => {
    setSelectedLang(lang);
    try {
      await fetch('/api/stack-trace-analyzer/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: PREF_ITEM_NAME, payload: lang }),
      });
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const handleSave = useCallback(async () => {
    if (!input.trim()) return;
    const title =
      saveName.trim() ||
      `${analysis.errorType || 'Trace'} — ${analysis.primarySuspect?.file.split(/[\\/]/).pop() || 'unknown'}`;
    const res = await fetch('/api/stack-trace-analyzer/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: title, payload: input }),
    });
    if (res.ok) {
      const data = (await res.json()) as { item: SavedStackItem };
      setSaved((prev) => [data.item, ...prev]);
      setSaveName('');
      notify(`Saved "${title}"`, 'success');
    }
  }, [input, saveName, analysis, notify]);

  useEffect(() => {
    const onSave = (e: Event) => {
      e.preventDefault();
      void handleSave();
    };
    window.addEventListener('devforge:save', onSave);
    return () => window.removeEventListener('devforge:save', onSave);
  }, [handleSave]);

  const markdownReport = useMemo(() => {
    const lines = [
      `### ${analysis.errorType || 'Error'}: ${analysis.errorMessage}`,
      `- **Runtime**: ${analysis.language}`,
    ];
    if (analysis.primarySuspect) {
      lines.push(
        `- **Primary Suspect**: \`${analysis.primarySuspect.file}${
          analysis.primarySuspect.line ? `:${analysis.primarySuspect.line}` : ''
        }\` (\`${analysis.primarySuspect.fn}\`)`
      );
    }
    if (analysis.checks.length > 0) {
      lines.push('\n**What to Check:**');
      for (const c of analysis.checks) lines.push(`- ${c}`);
    }
    return lines.join('\n');
  }, [analysis]);

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-zinc-100">
      <CollapsibleSidePanel title="Saved Traces" widthClass="w-60">
        <div className="space-y-2 border-b border-zinc-800 p-2.5 text-xs">
          <Input
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="Label (optional)..."
          />
          <Button size="sm" className="w-full" onClick={() => void handleSave()}>
            <Plus className="h-3.5 w-3.5" />
            Save Trace
          </Button>
        </div>
        <ScrollArea className="flex-1 p-2">
          {loading ? (
            <LoadingSpinner label="Loading..." />
          ) : saved.length === 0 ? (
            <div className="p-4 text-center text-xs text-zinc-500">No saved traces yet.</div>
          ) : (
            <div className="space-y-1.5">
              {saved.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setInput(item.payload)}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-2.5 py-2 text-xs hover:bg-zinc-900"
                >
                  <span className="truncate font-medium">{item.name}</span>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await fetch(`/api/stack-trace-analyzer/items/${encodeURIComponent(item.id)}`, {
                        method: 'DELETE',
                      });
                      setSaved((prev) => prev.filter((x) => x.id !== item.id));
                    }}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CollapsibleSidePanel>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Bug className="h-4 w-4 text-rose-400" />
            <span className="text-sm font-semibold">Stack Trace Analyzer</span>
            <Badge variant="primary" className="uppercase text-[10px]">
              {analysis.language}
            </Badge>
            <Badge variant="neutral" className="text-[10px]">
              {analysis.appFrames.length} app / {analysis.frames.length} total frames
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              value={selectedLang}
              onChange={(e) => void handleLanguageChange(e.target.value as StackLanguage | 'auto')}
              aria-label="Stack trace language"
              className="h-7 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {Object.entries(SAMPLES).map(([name, sample]) => (
              <Button
                key={name}
                size="sm"
                variant="ghost"
                onClick={() => setInput(sample)}
              >
                {name}
              </Button>
            ))}
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void copy(markdownReport, { key: 'md', toastMessage: 'Copied analysis summary' })
              }
            >
              {copiedKey === 'md' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Summary
            </Button>
          </div>
        </div>

        <ResizableSplit
          defaultRatio={42}
          minLeftPct={22}
          maxLeftPct={75}
          className="min-h-0 flex-1 overflow-hidden"
          left={
            <div className="flex h-full min-h-0 flex-col p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-400">
                <span className="font-medium">Paste Raw Stack Trace (Any Language)</span>
                <button
                  type="button"
                  onClick={() => setInput('')}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  Clear
                </button>
              </div>
              <TextArea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste Node.js, C#/.NET, Java, Python, Go, or Rust stack trace..."
                className="min-h-0 flex-1 resize-none font-mono text-[11px]"
              />
            </div>
          }
          right={
            <ScrollArea className="h-full p-4">
            {!input.trim() ? (
              <div className="flex h-48 items-center justify-center text-xs text-zinc-500">
                Paste a stack trace on the left to extract the root cause and exact file/line to check.
              </div>
            ) : (
              <div className="space-y-4">
                {/* Error Header */}
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{analysis.errorType || 'Error'}</span>
                  </div>
                  {analysis.errorMessage && (
                    <div className="mt-1 font-mono text-xs text-zinc-100">
                      {analysis.errorMessage}
                    </div>
                  )}
                </div>

                {/* Primary Suspect */}
                {analysis.primarySuspect && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-amber-300">
                        Exact Location to Check (Top App Frame)
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void copy(
                            `${analysis.primarySuspect!.file}${
                              analysis.primarySuspect!.line ? `:${analysis.primarySuspect!.line}` : ''
                            }`,
                            { key: 'loc', toastMessage: 'Copied file:line' }
                          )
                        }
                      >
                        <Copy className="h-3 w-3" />
                        Copy Location
                      </Button>
                    </div>
                    <div className="mt-1 font-mono text-xs text-zinc-100">
                      {analysis.primarySuspect.file}
                      {analysis.primarySuspect.line ? `:${analysis.primarySuspect.line}` : ''}
                      {analysis.primarySuspect.column ? `:${analysis.primarySuspect.column}` : ''}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      Function: <code className="text-zinc-200">{analysis.primarySuspect.fn}</code>
                    </div>
                  </div>
                )}

                {/* Files Involved */}
                {analysis.filesSummary.length > 0 && (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 text-xs">
                    <div className="mb-2 font-semibold text-zinc-300">
                      Files Included ({analysis.filesSummary.length})
                    </div>
                    <div className="space-y-1.5">
                      {analysis.filesSummary.map((fsItem) => (
                        <div
                          key={fsItem.file}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 font-mono text-[11px]"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-zinc-100">{fsItem.shortName}</span>
                            <span className="ml-2 truncate text-[10px] text-zinc-500">
                              {fsItem.file}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {fsItem.lines.length > 0 && (
                              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300">
                                {fsItem.lines.length === 1
                                  ? `line ${fsItem.lines[0]}`
                                  : `lines ${fsItem.lines.join(', ')}`}
                              </span>
                            )}
                            {fsItem.isAppCode && (
                              <Badge variant="success" className="text-[9px]">
                                APP
                              </Badge>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inner Exceptions */}
                {analysis.innerExceptions.length > 0 && (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 text-xs">
                    <div className="mb-1 font-semibold text-zinc-300">Inner Exceptions / Causes</div>
                    <div className="space-y-1 font-mono text-[11px] text-amber-300">
                      {analysis.innerExceptions.map((ie, idx) => (
                        <div key={idx}>{ie}</div>
                      ))}
                    </div>
                  </div>
                )}

                {/* What to Check */}
                {analysis.checks.length > 0 && (
                  <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs">
                    <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-indigo-300">
                      <FileWarning className="h-4 w-4" />
                      <span>What to Check</span>
                    </div>
                    <ul className="list-disc space-y-1 pl-4 text-zinc-200">
                      {analysis.checks.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Call Stack Frames */}
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-300">
                      Call Stack ({visibleFrames.length})
                    </span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-zinc-400">
                      <input
                        type="checkbox"
                        checked={appOnly}
                        onChange={(e) => setAppOnly(e.target.checked)}
                      />
                      App code only (hide framework/node_modules)
                    </label>
                  </div>
                  <div className="divide-y divide-zinc-800 overflow-hidden rounded-lg border border-zinc-800">
                    {visibleFrames.map((f) => (
                      <div
                        key={f.index}
                        className={`px-3 py-2 font-mono text-[11px] ${
                          f.isAppCode ? 'bg-zinc-900/60 text-zinc-100' : 'bg-zinc-950 text-zinc-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-indigo-300">
                            #{f.index} {f.fn}
                          </span>
                          {f.isAppCode && (
                            <Badge variant="success" className="text-[9px]">
                              APP CODE
                            </Badge>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[10px]">
                          {f.file}
                          {f.line ? `:${f.line}` : ''}
                          {f.column ? `:${f.column}` : ''}
                        </div>
                        {(f.namespace || f.className || f.params) && (
                          <div className="mt-0.5 flex flex-wrap gap-2 text-[10px] text-zinc-400">
                            {f.namespace && <span>NS: {f.namespace}</span>}
                            {f.className && <span>Class: {f.className}</span>}
                            {f.methodName && <span>Method: {f.methodName}</span>}
                            {f.params && <span>Params: ({f.params})</span>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </ScrollArea>
          }
        />
      </div>
    </div>
  );
}
