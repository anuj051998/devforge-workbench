import { CheckCircle2, ChevronDown, ChevronUp, Play, ShieldAlert, Upload, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { AppSelect, Badge, Button, DataTable, Input } from '../../components/shared/ui';
import { ToolHistoryDrawer } from '../../components/shared/ToolHistoryDrawer';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';
import { workbenchApi } from '../workbench/workbenchApi';

const SAMPLE_BASELINE = `{
  "id": 101,
  "email": "alice@acme.dev",
  "role": "admin",
  "profile": {
    "tier": "pro",
    "credits": 500
  }
}`;

const SAMPLE_TARGET = `{
  "id": "101",
  "email": "alice@acme.dev",
  "profile": {
    "tier": "pro",
    "credits": 500,
    "region": "us-east"
  }
}`;

export function ContractGuardPanel() {
  const { notify } = useToast();
  const [baselineJson, setBaselineJson] = usePersistedToolState('contract-guard', 'baselineJson', SAMPLE_BASELINE);
  const [baselineStatus, setBaselineStatus] = usePersistedToolState('contract-guard', 'baselineStatus', 200);
  const [targetMode, setTargetMode] = usePersistedToolState<'json' | 'url'>('contract-guard', 'targetMode', 'json');
  const [targetJson, setTargetJson] = usePersistedToolState('contract-guard', 'targetJson', SAMPLE_TARGET);
  const [targetUrl, setTargetUrl] = usePersistedToolState('contract-guard', 'targetUrl', 'http://127.0.0.1:4311/api/users');
  const [method, setMethod] = usePersistedToolState('contract-guard', 'method', 'GET');
  const [checking, setChecking] = useState(false);
  const [reportExpanded, setReportExpanded] = useState(true);
  const [report, setReport] = usePersistedToolState<Awaited<
    ReturnType<typeof workbenchApi.checkContract>
  > | null>('contract-guard', 'report', null);

  const baseRef = useRef<HTMLTextAreaElement>(null);
  const baseFind = useEditorFindShortcut(baseRef);
  const targetRef = useRef<HTMLTextAreaElement>(null);
  const targetFind = useEditorFindShortcut(targetRef);

  const formatEditorJson = (raw: string, setter: (next: string) => void) => {
    try {
      setter(JSON.stringify(JSON.parse(raw), null, 2));
      notify('Formatted JSON', 'success');
    } catch {
      notify('Invalid JSON', 'error');
    }
  };

  const runCheck = async () => {
    setChecking(true);
    try {
      const res = await workbenchApi.checkContract({
        baselineJson,
        baselineStatus,
        ...(targetMode === 'url' ? { targetUrl, method } : { targetJson }),
      });
      setReport(res);
      setReportExpanded(true);
      notify(
        res.passed
          ? `Contract passed (${res.additiveCount} additive change(s))`
          : `Contract FAILED: ${res.breakingCount} breaking change(s)`,
        res.passed ? 'success' : 'error'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Contract check failed', 'error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-semibold text-zinc-100">
            API Contract Drift &amp; Breaking-Change Guard
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setTargetMode('json')}
              className={`rounded px-2.5 py-0.5 ${targetMode === 'json'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              Compare JSON
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('url')}
              className={`rounded px-2.5 py-0.5 ${targetMode === 'url'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              Check Live URL
            </button>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={runCheck}
            disabled={checking}
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {checking ? 'Checking...' : 'Check Contract'}
          </Button>
          <ToolHistoryDrawer
            tool="contract-guard"
            onSelect={(item) => {
              const req = item.request as { baselineJson?: string; targetJson?: string; targetUrl?: string; method?: string } | undefined;
              const res = item.response as typeof report | undefined;
              if (req?.baselineJson) setBaselineJson(req.baselineJson);
              if (req?.targetJson) setTargetJson(req.targetJson);
              if (req?.targetUrl) setTargetUrl(req.targetUrl);
              if (req?.method) setMethod(req.method);
              if (res) setReport(res);
            }}
          />
        </div>
      </div>

      {/* Main Equal-Height Side-by-Side Input Editors */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ResizableSplit
          storageKey="lp-split-contract-guard"
          left={
            <div className="flex h-full flex-col" onKeyDown={baseFind.onFindKeyDown}>
              <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
                <span>Baseline Contract JSON (Status: {baselineStatus})</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => formatEditorJson(baselineJson, setBaselineJson)}
                    className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-zinc-800"
                  >
                    Format
                  </button>
                  <input
                    type="number"
                    aria-label="Expected baseline status"
                    value={baselineStatus}
                    onChange={(e) => setBaselineStatus(Number(e.target.value) || 200)}
                    className="w-14 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200"
                  />
                  <label className="flex cursor-pointer items-center gap-1 text-[10px] text-zinc-300 hover:text-white">
                    <Upload className="h-3 w-3" /> Load
                    <input
                      type="file"
                      accept=".json,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setBaselineJson(await f.text());
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
              <EditorFindReplaceBar
                open={baseFind.findOpen}
                showReplace={baseFind.showReplace}
                onToggleReplace={baseFind.toggleReplace}
                onClose={baseFind.closeFind}
                text={baselineJson}
                onChangeText={setBaselineJson}
                textareaRef={baseRef}
                initialQuery={baseFind.seedQuery}
              />
              <textarea
                ref={baseRef}
                aria-label="Baseline Contract JSON"
                value={baselineJson}
                onChange={(e) => setBaselineJson(e.target.value)}
                spellCheck={false}
                className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
              />
            </div>
          }
          right={
            targetMode === 'url' ? (
              <div className="flex h-full flex-col bg-zinc-950">
                <div className="border-b border-zinc-800/80 bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
                  Target Live Endpoint
                </div>
                <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-900/30 p-3">
                  <AppSelect
                    value={method}
                    onValueChange={setMethod}
                    ariaLabel="Target HTTP method"
                    className="w-24 font-mono text-xs"
                    options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => ({
                      value: m,
                      label: m,
                    }))}
                  />
                  <Input
                    type="text"
                    aria-label="Target live URL"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder="http://localhost:5000/api/users"
                    className="min-w-[200px] flex-1 font-mono text-xs"
                  />
                </div>
                <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-zinc-500">
                  Click &ldquo;Check Contract&rdquo; to fetch the live endpoint and compare its response schema against the Baseline Contract.
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col" onKeyDown={targetFind.onFindKeyDown}>
                <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
                  <span>Target Response JSON</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => formatEditorJson(targetJson, setTargetJson)}
                      className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-zinc-800"
                    >
                      Format
                    </button>
                    <label className="flex cursor-pointer items-center gap-1 text-[10px] text-zinc-300 hover:text-white">
                      <Upload className="h-3 w-3" /> Load
                      <input
                        type="file"
                        accept=".json,.txt"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setTargetJson(await f.text());
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
                <EditorFindReplaceBar
                  open={targetFind.findOpen}
                  showReplace={targetFind.showReplace}
                  onToggleReplace={targetFind.toggleReplace}
                  onClose={targetFind.closeFind}
                  text={targetJson}
                  onChangeText={setTargetJson}
                  textareaRef={targetRef}
                  initialQuery={targetFind.seedQuery}
                />
                <textarea
                  ref={targetRef}
                  aria-label="Target Response JSON"
                  value={targetJson}
                  onChange={(e) => setTargetJson(e.target.value)}
                  spellCheck={false}
                  className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
                />
              </div>
            )
          }
        />
      </div>

      {/* Full-Width Bottom Drift Report / Status Drawer */}
      <div className="shrink-0 border-t border-zinc-800 bg-zinc-950">
        {!report ? (
          <div className="flex items-center justify-between px-4 py-2 text-xs text-zinc-500">
            <span>
              Click &ldquo;Check Contract&rdquo; to detect breaking field removals, type changes, or additive fields.
            </span>
          </div>
        ) : (
          <div>
            <div
              className={`flex items-center justify-between px-4 py-2 text-xs ${report.passed
                ? 'bg-emerald-500/10 text-emerald-300'
                : 'bg-rose-500/10 text-rose-300'
                }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                {report.passed ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {report.passed ? 'CONTRACT PASSED' : 'BREAKING DRIFT DETECTED'}
              </span>
              <div className="flex items-center gap-2">
                <Badge variant={report.breakingCount > 0 ? 'danger' : 'neutral'}>
                  {report.breakingCount} breaking
                </Badge>
                <Badge variant={report.additiveCount > 0 ? 'primary' : 'neutral'}>
                  {report.additiveCount} additive
                </Badge>
                {report.issues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setReportExpanded((v) => !v)}
                    aria-label={reportExpanded ? 'Collapse drift report' : 'Expand drift report'}
                    className="inline-flex items-center gap-1 rounded border border-zinc-700/70 bg-zinc-900/60 px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
                  >
                    {reportExpanded ? (
                      <>
                        <ChevronDown className="h-3 w-3" /> Hide Details
                      </>
                    ) : (
                      <>
                        <ChevronUp className="h-3 w-3" /> Show Details ({report.issues.length})
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {reportExpanded && report.issues.length > 0 && (
              <div className="border-t border-zinc-800 p-2 [html.light_&]:border-slate-200">
                <DataTable
                  data={report.issues}
                  compact
                  defaultPageSize={25}
                  maxHeightClassName="max-h-52"
                  searchPlaceholder="Filter contract issues..."
                  columns={[
                    { id: 'path', header: 'Path', accessor: (iss) => iss.path, cell: (iss) => <span className="font-mono text-indigo-300 [html.light_&]:text-indigo-700">{iss.path}</span> },
                    {
                      id: 'severity',
                      header: 'Severity',
                      accessor: (iss) => iss.severity,
                      cell: (iss) => (
                        <Badge variant={iss.severity === 'breaking' ? 'danger' : 'primary'}>
                          {iss.severity}
                        </Badge>
                      ),
                    },
                    { id: 'kind', header: 'Issue', accessor: (iss) => iss.kind, cell: (iss) => <span className="font-mono">{iss.kind}</span> },
                    {
                      id: 'expectedActual',
                      header: 'Expected → Actual',
                      accessor: (iss) => `${iss.expected ?? ''} ${iss.actual ?? ''}`,
                      cell: (iss) => <span className="font-mono text-zinc-400">{iss.expected ?? '—'} → {iss.actual ?? 'missing'}</span>,
                    },
                  ]}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
