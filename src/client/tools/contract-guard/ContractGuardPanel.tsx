import { CheckCircle2, Play, ShieldAlert, Upload, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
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
  const [baselineJson, setBaselineJson] = useState(SAMPLE_BASELINE);
  const [baselineStatus, setBaselineStatus] = useState(200);
  const [targetMode, setTargetMode] = useState<'json' | 'url'>('json');
  const [targetJson, setTargetJson] = useState(SAMPLE_TARGET);
  const [targetUrl, setTargetUrl] = useState('http://127.0.0.1:4311/api/users');
  const [method, setMethod] = useState('GET');
  const [checking, setChecking] = useState(false);
  const [report, setReport] = useState<Awaited<
    ReturnType<typeof workbenchApi.checkContract>
  > | null>(null);

  const baseRef = useRef<HTMLTextAreaElement>(null);
  const baseFind = useEditorFindShortcut(baseRef);

  const runCheck = async () => {
    setChecking(true);
    try {
      const res = await workbenchApi.checkContract({
        baselineJson,
        baselineStatus,
        ...(targetMode === 'url' ? { targetUrl, method } : { targetJson }),
      });
      setReport(res);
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
              className={`rounded px-2.5 py-0.5 ${
                targetMode === 'json'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Compare JSON
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('url')}
              className={`rounded px-2.5 py-0.5 ${
                targetMode === 'url'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Check Live URL
            </button>
          </div>
          <button
            type="button"
            onClick={runCheck}
            disabled={checking}
            className="flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {checking ? 'Checking...' : 'Check Contract'}
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-contract-guard"
        left={
          <div className="flex h-full flex-col" onKeyDown={baseFind.onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
              <span>Baseline Contract JSON (Expected Status: {baselineStatus})</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      setBaselineJson(JSON.stringify(JSON.parse(baselineJson), null, 2));
                      notify('Formatted JSON', 'success');
                    } catch {
                      notify('Invalid JSON', 'error');
                    }
                  }}
                  className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-zinc-800"
                >
                  Format
                </button>
                <input
                  type="number"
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
              value={baselineJson}
              onChange={(e) => setBaselineJson(e.target.value)}
              spellCheck={false}
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
            />
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-hidden">
            {targetMode === 'url' ? (
              <div className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900/40 p-3">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200"
                >
                  {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="http://localhost:5000/api/users"
                  className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-100"
                />
              </div>
            ) : (
              <div className="flex h-48 flex-col border-b border-zinc-800">
                <div className="bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
                  Target Response JSON
                </div>
                <textarea
                  value={targetJson}
                  onChange={(e) => setTargetJson(e.target.value)}
                  spellCheck={false}
                  className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
                />
              </div>
            )}

            <div className="flex-1 overflow-auto p-4">
              {!report ? (
                <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                  Click &ldquo;Check Contract&rdquo; to detect breaking field removals, type changes, or additive fields.
                </div>
              ) : (
                <div className="space-y-3">
                  <div
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                      report.passed
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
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
                    <span className="font-mono text-[11px]">
                      {report.breakingCount} breaking · {report.additiveCount} additive
                    </span>
                  </div>

                  {report.issues.length > 0 && (
                    <div className="overflow-hidden rounded-lg border border-zinc-800">
                      <table className="w-full text-left font-mono text-[11px]">
                        <thead className="bg-zinc-900 text-zinc-400">
                          <tr>
                            <th className="px-3 py-1.5">Path</th>
                            <th className="px-3 py-1.5">Severity</th>
                            <th className="px-3 py-1.5">Issue</th>
                            <th className="px-3 py-1.5">Expected → Actual</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/70">
                          {report.issues.map((iss, idx) => (
                            <tr key={idx} className="bg-zinc-950">
                              <td className="px-3 py-1.5 text-indigo-300">{iss.path}</td>
                              <td className="px-3 py-1.5">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                                    iss.severity === 'breaking'
                                      ? 'bg-rose-500/15 text-rose-400'
                                      : 'bg-sky-500/15 text-sky-300'
                                  }`}
                                >
                                  {iss.severity}
                                </span>
                              </td>
                              <td className="px-3 py-1.5 text-zinc-300">{iss.kind}</td>
                              <td className="px-3 py-1.5 text-zinc-400">
                                {iss.expected ?? '—'} → {iss.actual ?? 'missing'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        }
      />
    </div>
  );
}
