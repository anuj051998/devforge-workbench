import { CheckCircle2, ListChecks, Play, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { CollectionRunResult, ProjectData } from '../../shared/types';
import { api } from '../api';
import { useToast } from '../components/ToastProvider';

export function RunnerPage({ project }: { project: ProjectData }) {
  const [collectionId, setCollectionId] = useState(project.collections[0]?.id ?? '');
  const [folderId, setFolderId] = useState('');
  const [iterations, setIterations] = useState(1);
  const [delayMs, setDelayMs] = useState(0);
  const [dataJson, setDataJson] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CollectionRunResult | null>(null);
  const { notify } = useToast();

  const selectedCol = project.collections.find((c) => c.id === collectionId);

  const handleRun = async () => {
    if (!collectionId) return;
    let dataRows: Array<Record<string, string>> | undefined;
    if (dataJson.trim()) {
      try {
        const parsed = JSON.parse(dataJson);
        if (!Array.isArray(parsed)) throw new Error('Data must be a JSON array');
        dataRows = parsed;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Invalid data JSON', 'error');
        return;
      }
    }

    setRunning(true);
    try {
      const res = await api.runCollection({
        folderPath: project.folderPath,
        collectionId,
        folderId: folderId || undefined,
        iterations,
        delayMs,
        dataRows,
      });
      setResult(res.result);
      notify(
        `Run complete: ${res.result.passedTests}/${res.result.totalTests} tests passed`,
        res.result.failedTests > 0 ? 'error' : 'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Collection run failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-950 p-6 text-xs">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
        <div className="flex items-center gap-2 border-b border-zinc-800 pb-4">
          <ListChecks className="h-5 w-5 text-emerald-400" />
          <div>
            <h1 className="text-lg font-bold text-zinc-100">Collection Runner</h1>
            <p className="text-zinc-500">
              Run all requests in a collection or folder sequentially with pre/post scripts and{' '}
              <code className="text-zinc-300">pm.test</code> assertions.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Collection</span>
              <select
                value={collectionId}
                onChange={(e) => {
                  setCollectionId(e.target.value);
                  setFolderId('');
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              >
                {project.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Folder (optional)</span>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              >
                <option value="">Entire Collection</option>
                {(selectedCol?.folders ?? []).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Iterations</span>
              <input
                type="number"
                min={1}
                max={100}
                value={iterations}
                onChange={(e) => setIterations(Number(e.target.value) || 1)}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-mono text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Delay between requests (ms)</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={delayMs}
                onChange={(e) => setDelayMs(Number(e.target.value) || 0)}
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-mono text-zinc-100"
              />
            </label>
          </div>

          <details className="rounded border border-zinc-800/80 bg-zinc-950/50 p-2.5">
            <summary className="cursor-pointer font-medium text-zinc-400">
              Data-Driven Rows (optional JSON array)
            </summary>
            <textarea
              rows={4}
              value={dataJson}
              onChange={(e) => setDataJson(e.target.value)}
              placeholder='[{"userId":"1"},{"userId":"2"}]'
              className="mt-2 w-full rounded border border-zinc-800 bg-zinc-900 p-2 font-mono text-zinc-100"
            />
          </details>

          <div className="flex items-center justify-between pt-1">
            <span className="font-mono text-[11px] text-zinc-500">
              CLI: node localpost.mjs run &lt;collection.json&gt;
            </span>
            <button
              type="button"
              disabled={running || !collectionId}
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {running ? 'Running...' : 'Run Collection'}
            </button>
          </div>
        </div>

        {result && (
          <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex flex-wrap items-center gap-4 border-b border-zinc-800 pb-3">
              <span className="font-semibold text-zinc-100">{result.collectionName}</span>
              <span className="font-mono text-zinc-400">
                Requests: {result.totalRequests}
              </span>
              <span className="font-mono text-emerald-400">
                Passed: {result.passedTests}
              </span>
              <span className="font-mono text-rose-400">
                Failed: {result.failedTests}
              </span>
              <span className="ml-auto font-mono text-zinc-400">
                {result.durationMs} ms
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              {result.items.map((item, idx) => (
                <div
                  key={`${item.requestId}-${idx}`}
                  className="rounded border border-zinc-800/80 bg-zinc-950/60 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-zinc-500">
                        #{item.iteration}
                      </span>
                      <span className="font-mono font-bold text-indigo-400">
                        {item.method}
                      </span>
                      <span className="font-medium text-zinc-200">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span
                        className={
                          item.status >= 200 && item.status < 400
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }
                      >
                        {item.status || 'ERR'}
                      </span>
                      <span className="text-zinc-500">{item.durationMs}ms</span>
                    </div>
                  </div>
                  {item.tests.length > 0 && (
                    <div className="mt-1.5 flex flex-col gap-1 pl-5">
                      {item.tests.map((t, ti) => (
                        <div
                          key={ti}
                          className={`flex items-center gap-1.5 text-[11px] ${
                            t.passed ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {t.passed ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          <span>{t.name}</span>
                          {t.error && <span className="text-rose-300">— {t.error}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
