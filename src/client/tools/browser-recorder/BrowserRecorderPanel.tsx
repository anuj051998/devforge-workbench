import {
  Activity,
  Chrome,
  Download,
  FolderPlus,
  GitBranch,
  Globe,
  KeyRound,
  Play,
  RefreshCw,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ProjectData } from '../../../shared/types';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { workbenchApi } from '../workbench/workbenchApi';

type RecordedCall = Awaited<
  ReturnType<typeof workbenchApi.getBrowserRecorderStatus>
>['calls'][number];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BrowserRecorderPanel({ project }: { project: ProjectData }) {
  const { notify } = useToast();
  const [port, setPort] = useState(9223);
  const [launchUrl, setLaunchUrl] = useState('http://127.0.0.1:5173/#/http');
  const [tabsState, setTabsState] = useState<{
    available: boolean;
    tabs: Array<{ id: string; title: string; url: string }>;
    error?: string;
  }>({ available: false, tabs: [] });
  const [loadingTabs, setLoadingTabs] = useState(false);
  const [includeAllTypes, setIncludeAllTypes] = useState(false);

  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof workbenchApi.getBrowserRecorderStatus>
  > | null>(null);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<'http' | 'ws'>('http');
  const [filterText, setFilterText] = useState('');
  const [collectionName, setCollectionName] = useState('Recorded Tab Collection');
  const [maxTtfbMs, setMaxTtfbMs] = useState(300);
  const [maxSizeKb, setMaxSizeKb] = useState(500);
  const [saving, setSaving] = useState(false);

  const refreshTabs = useCallback(async () => {
    setLoadingTabs(true);
    try {
      const res = await workbenchApi.listBrowserTabs(port);
      setTabsState({ available: res.available, tabs: res.tabs, error: res.error });
    } catch (err) {
      setTabsState({
        available: false,
        tabs: [],
        error: err instanceof Error ? err.message : 'Failed to query CDP tabs',
      });
    } finally {
      setLoadingTabs(false);
    }
  }, [port]);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await workbenchApi.getBrowserRecorderStatus();
      setStatus(s);
    } catch {
      // ignore poll errors
    }
  }, []);

  useEffect(() => {
    void refreshTabs();
    void refreshStatus();
  }, [refreshTabs, refreshStatus]);

  useEffect(() => {
    if (!status?.recording) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void refreshStatus();
    }, 1500);
    return () => clearInterval(timer);
  }, [status?.recording, refreshStatus]);

  const handleLaunchBrowser = async () => {
    try {
      const res = await workbenchApi.launchInspectorBrowser({
        port,
        startUrl: launchUrl,
        folderPath: project.folderPath,
      });
      if (!res.ok) {
        notify(res.error || 'Could not launch browser', 'error');
        return;
      }
      notify('Launched inspector browser — refreshing tabs...', 'success');
      setTimeout(() => void refreshTabs(), 1500);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Launch failed', 'error');
    }
  };

  const handleStartTab = async (tabId: string) => {
    try {
      const res = await workbenchApi.startBrowserRecording({
        port,
        tabId,
        includeAllTypes,
      });
      const baseTitle = (res.targetTitle || 'Recorded Tab').trim();
      setCollectionName(`${baseTitle} Collection`);
      notify(`Recording API calls from: ${res.targetTitle || res.targetUrl}`, 'success');
      await refreshStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to start recording', 'error');
    }
  };

  const handleStop = async () => {
    await workbenchApi.stopBrowserRecording();
    await refreshStatus();
    notify('Stopped tab recording', 'info');
  };

  const handleSaveCollection = async () => {
    if (!status || status.calls.length === 0) {
      notify('No recorded API calls to save yet', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await workbenchApi.saveRecordedAsCollection({
        folderPath: project.folderPath,
        collectionName,
      });
      notify(
        `Saved "${res.collection.name}" (${res.collection.requests.length} requests) to project`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save collection', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filteredCalls = useMemo(() => {
    const calls = status?.calls ?? [];
    const q = filterText.trim().toLowerCase();
    if (!q) return calls;
    return calls.filter(
      (c) =>
        c.url.toLowerCase().includes(q) ||
        c.method.toLowerCase().includes(q) ||
        String(c.status).includes(q)
    );
  }, [status?.calls, filterText]);

  const selectedCall: RecordedCall | null = useMemo(
    () => filteredCalls.find((c) => c.id === selectedCallId) ?? filteredCalls[0] ?? null,
    [filteredCalls, selectedCallId]
  );

  const maxDurationMs = useMemo(
    () => Math.max(100, ...filteredCalls.map((c) => c.durationMs)),
    [filteredCalls]
  );

  const callCountsByKey = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of status?.calls ?? []) {
      const k = `${c.method} ${c.url}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [status?.calls]);

  const budgetViolations = useMemo(
    () =>
      (status?.calls ?? []).filter(
        (c) => c.ttfbMs > maxTtfbMs || c.sizeBytes > maxSizeKb * 1024
      ).length,
    [status?.calls, maxTtfbMs, maxSizeKb]
  );

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Control Bar */}
      <div className="border-b border-zinc-800 bg-zinc-900/60 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Chrome className="h-4 w-4 text-indigo-400" />
            <span className="text-xs font-semibold text-zinc-100">
              Browser Tab API Recorder (CDP)
            </span>
            {status?.recording && (
              <span className="flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                Recording: {status.targetTitle || status.targetUrl}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-[11px] text-zinc-400">
              <span>CDP Port</span>
              <button
            type="button"
            disabled={!status?.calls.length}
            onClick={async () => {
              try {
                const har = await workbenchApi.exportBrowserRecordingHar();
                const blob = new Blob([JSON.stringify(har, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(status?.targetTitle || 'recorded-tab').replace(/[^a-z0-9-_]+/gi, '_')}.har`;
                a.click();
                URL.revokeObjectURL(url);
                notify('Exported .har archive', 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'HAR export failed', 'error');
              }
            }}
            data-tooltip="Export recorded calls as HAR 1.2 archive"
            className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export .har
          </button>
          <input
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value) || 9222)}
                className="w-16 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <button
            type="button"
            disabled={!status?.calls.length}
            onClick={async () => {
              try {
                const har = await workbenchApi.exportBrowserRecordingHar();
                const blob = new Blob([JSON.stringify(har, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(status?.targetTitle || 'recorded-tab').replace(/[^a-z0-9-_]+/gi, '_')}.har`;
                a.click();
                URL.revokeObjectURL(url);
                notify('Exported .har archive', 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'HAR export failed', 'error');
              }
            }}
            data-tooltip="Export recorded calls as HAR 1.2 archive"
            className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export .har
          </button>
          <input
                type="checkbox"
                checked={includeAllTypes}
                onChange={(e) => setIncludeAllTypes(e.target.checked)}
                className="accent-indigo-500"
              />
              Include non-XHR/Fetch
            </label>
            <button
              type="button"
              onClick={() => void refreshTabs()}
              disabled={loadingTabs}
              className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingTabs ? 'animate-spin' : ''}`} />
              Refresh Tabs
            </button>
            {status?.recording && (
              <button
                type="button"
                onClick={() => void handleStop()}
                className="flex items-center gap-1 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
              >
                <Square className="h-3 w-3" />
                Stop
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await workbenchApi.clearBrowserRecording();
                await refreshStatus();
              }}
              className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        {/* Tab Picker or Launch Helper */}
        <div className="mt-2.5 rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
          {!tabsState.available ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5 text-zinc-400">
                <div>
                  Browsers isolate other tabs by default. Launch a Chrome/Edge inspector window (or start yours with{' '}
                  <code className="text-indigo-400">--remote-debugging-port={port}</code>) to select & record any open tab.
                </div>
                {tabsState.error && (
                  <div className="text-[11px] text-amber-400">
                    Port {port}: {tabsState.error}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
            type="button"
            disabled={!status?.calls.length}
            onClick={async () => {
              try {
                const har = await workbenchApi.exportBrowserRecordingHar();
                const blob = new Blob([JSON.stringify(har, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(status?.targetTitle || 'recorded-tab').replace(/[^a-z0-9-_]+/gi, '_')}.har`;
                a.click();
                URL.revokeObjectURL(url);
                notify('Exported .har archive', 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'HAR export failed', 'error');
              }
            }}
            data-tooltip="Export recorded calls as HAR 1.2 archive"
            className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export .har
          </button>
          <input
                  type="text"
                  value={launchUrl}
                  onChange={(e) => setLaunchUrl(e.target.value)}
                  placeholder="Start URL..."
                  className="w-48 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-200"
                />
                <button
                  type="button"
                  onClick={() => void handleLaunchBrowser()}
                  className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  <Chrome className="h-3.5 w-3.5" />
                  Launch Inspector Browser
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Open Browser Tabs ({tabsState.tabs.length}):
              </span>
              {tabsState.tabs.map((t) => {
                const isActive = status?.recording && status.targetId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void handleStartTab(t.id)}
                    className={`flex max-w-xs items-center gap-1.5 rounded-md border px-2.5 py-1 text-left text-xs transition ${
                      isActive
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-indigo-500/50'
                    }`}
                  >
                    {isActive ? (
                      <Activity className="h-3 w-3 shrink-0 text-emerald-400" />
                    ) : (
                      <Play className="h-3 w-3 shrink-0 text-indigo-400" />
                    )}
                    <Globe className="h-3 w-3 shrink-0 text-zinc-500" />
                    <span className="truncate font-medium">{t.title || t.url}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Performance KPIs & Save as Collection Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex overflow-hidden rounded border border-zinc-800 bg-zinc-900">
            <button
              type="button"
              onClick={() => setViewTab('http')}
              className={`px-2 py-0.5 text-[11px] font-medium ${
                viewTab === 'http' ? 'bg-indigo-600 text-white' : 'text-zinc-400'
              }`}
            >
              HTTP ({status?.stats.total ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('ws')}
              className={`px-2 py-0.5 text-[11px] font-medium ${
                viewTab === 'ws' ? 'bg-indigo-600 text-white' : 'text-zinc-400'
              }`}
            >
              WS ({status?.wsFrames?.length ?? 0})
            </button>
          </div>
          <span>
            Err: <strong className="text-rose-400">{status?.stats.errors ?? 0}</strong>
          </span>
          <span>
            Slow: <strong className="text-amber-400">{status?.stats.slowCount ?? 0}</strong>
          </span>
          <span>
            Dup: <strong className="text-sky-400">{status?.stats.duplicateCount ?? 0}</strong>
          </span>
          <span>
            Avg: <strong className="text-indigo-300">{status?.stats.avgMs ?? 0}ms</strong>
          </span>
          <span>
            P95: <strong className="text-amber-300">{status?.stats.p95Ms ?? 0}ms</strong>
          </span>
          <span>
            Size:{' '}
            <strong className="text-emerald-300">
              {formatBytes(status?.stats.totalBytes ?? 0)}
            </strong>
          </span>
          <span className="flex items-center gap-1 border-l border-zinc-800 pl-3 text-[11px] text-zinc-400">
            <span>Budget TTFB≤</span>
            <input
              type="number"
              min={10}
              value={maxTtfbMs}
              onChange={(e) => setMaxTtfbMs(Math.max(10, Number(e.target.value) || 300))}
              className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200"
            />
            <span>ms</span>
            <span>Size≤</span>
            <input
              type="number"
              min={1}
              value={maxSizeKb}
              onChange={(e) => setMaxSizeKb(Math.max(1, Number(e.target.value) || 500))}
              className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200"
            />
            <span>KB</span>
            {budgetViolations > 0 && (
              <span className="ml-1 rounded bg-rose-500/20 px-1.5 py-0.5 font-semibold text-rose-300">
                {budgetViolations} over budget
              </span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <button
            type="button"
            disabled={!status?.calls.length}
            onClick={async () => {
              try {
                const har = await workbenchApi.exportBrowserRecordingHar();
                const blob = new Blob([JSON.stringify(har, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(status?.targetTitle || 'recorded-tab').replace(/[^a-z0-9-_]+/gi, '_')}.har`;
                a.click();
                URL.revokeObjectURL(url);
                notify('Exported .har archive', 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'HAR export failed', 'error');
              }
            }}
            data-tooltip="Export recorded calls as HAR 1.2 archive"
            className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export .har
          </button>
          <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter URL / status..."
              className="w-36 rounded border border-zinc-800 bg-zinc-900 py-1 pl-7 pr-2 text-xs text-zinc-200"
            />
          </div>
          <button
            type="button"
            disabled={!status?.calls.length}
            onClick={async () => {
              try {
                const res = await workbenchApi.syncAuthFromRecorded({
                  folderPath: project.folderPath,
                });
                if (res.syncedHeaders.length === 0) {
                  notify('No Authorization/Cookie/CSRF headers found in recorded calls', 'info');
                } else {
                  notify(`Synced ${res.syncedHeaders.join(', ')} to Project headers`, 'success');
                }
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Sync auth failed', 'error');
              }
            }}
            data-tooltip="Import Authorization, Cookie & CSRF headers to Project"
            className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-amber-300 hover:bg-zinc-800 disabled:opacity-40"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Sync Auth
          </button>
          <button
            type="button"
            disabled={!status?.calls.length}
            onClick={async () => {
              try {
                const res = await workbenchApi.saveRecordedAsFlow({
                  folderPath: project.folderPath,
                });
                notify(`Saved auto-wired Flow "${res.flow.name}"`, 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Save flow failed', 'error');
              }
            }}
            className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-indigo-300 hover:bg-zinc-800 disabled:opacity-40"
          >
            <GitBranch className="h-3.5 w-3.5" />
            Save Flow
          </button>
          <button
            type="button"
            disabled={!status?.calls.length}
            onClick={async () => {
              try {
                const har = await workbenchApi.exportBrowserRecordingHar();
                const blob = new Blob([JSON.stringify(har, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(status?.targetTitle || 'recorded-tab').replace(/[^a-z0-9-_]+/gi, '_')}.har`;
                a.click();
                URL.revokeObjectURL(url);
                notify('Exported .har archive', 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'HAR export failed', 'error');
              }
            }}
            data-tooltip="Export recorded calls as HAR 1.2 archive"
            className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export .har
          </button>
          <input
            type="text"
            value={collectionName}
            onChange={(e) => setCollectionName(e.target.value)}
            placeholder="Collection name..."
            className="w-44 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200"
          />
          <button
            type="button"
            disabled={saving || !status?.calls.length}
            onClick={() => void handleSaveCollection()}
            className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Collection'}
          </button>
        </div>
      </div>

      {/* Recorded Calls & Inspector */}
      <ResizableSplit
        defaultRatio={45}
        storageKey="localpost.browserRecorder.split"
        left={
          <div className="flex h-full flex-col overflow-y-auto bg-zinc-950">
            {viewTab === 'ws' ? (
              (status?.wsFrames?.length ?? 0) === 0 ? (
                <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-zinc-500">
                  No WebSocket frames captured yet from the selected tab.
                </div>
              ) : (
                status!.wsFrames.map((f) => (
                  <div
                    key={f.id}
                    className="border-b border-zinc-900 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span
                        className={
                          f.direction === 'sent' ? 'text-sky-400' : 'text-emerald-400'
                        }
                      >
                        {f.direction === 'sent' ? '↑ SENT' : '↓ RECV'}
                      </span>
                      <span className="truncate font-mono text-zinc-500">{f.url}</span>
                    </div>
                    <pre className="mt-1 max-h-24 overflow-auto font-mono text-[11px] text-zinc-200">
                      {f.payload}
                    </pre>
                  </div>
                ))
              )
            ) : filteredCalls.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-zinc-500">
                Select an open browser tab above and interact with the web app to record API calls & timings.
              </div>
            ) : (
              filteredCalls.map((c) => {
                const isSlow = c.durationMs >= 500;
                const isDup = (callCountsByKey.get(`${c.method} ${c.url}`) ?? 0) > 1;
                const isOverBudget =
                  c.ttfbMs > maxTtfbMs || c.sizeBytes > maxSizeKb * 1024;
                const totalPct = Math.min(100, Math.max(4, Math.round((c.durationMs / maxDurationMs) * 100)));
                const ttfbPct = Math.min(totalPct, Math.round((c.ttfbMs / maxDurationMs) * 100));

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCallId(c.id)}
                    className={`flex w-full flex-col gap-1 border-b border-zinc-900 px-3 py-2 text-left text-xs transition ${
                      selectedCall?.id === c.id
                        ? 'bg-indigo-500/20 text-indigo-200'
                        : 'hover:bg-zinc-900/70'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="w-11 shrink-0 font-mono text-[10px] font-semibold text-indigo-400">
                          {c.method}
                        </span>
                        <span className="truncate font-mono text-[11px]">{c.url}</span>
                        {isOverBudget && (
                          <span className="shrink-0 rounded bg-rose-500/20 px-1 py-0.5 text-[9px] font-semibold text-rose-300">
                            BUDGET
                          </span>
                        )}
                        {isSlow && (
                          <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] text-amber-300">
                            SLOW
                          </span>
                        )}
                        {isDup && (
                          <span className="shrink-0 rounded bg-sky-500/20 px-1 py-0.5 text-[9px] text-sky-300">
                            DUP
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
                        <span
                          className={
                            c.status >= 400 || c.status === 0
                              ? 'text-rose-400'
                              : 'text-emerald-400'
                          }
                        >
                          {c.status || 'ERR'}
                        </span>
                        <span className="text-zinc-400">{c.durationMs}ms</span>
                        <span className="text-zinc-500">{formatBytes(c.sizeBytes)}</span>
                      </div>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded bg-zinc-900">
                      <div className="flex h-full" style={{ width: `${totalPct}%` }}>
                        <div className="h-full bg-amber-400/80" style={{ width: `${totalPct > 0 ? Math.round((ttfbPct / totalPct) * 100) : 0}%` }} />
                        <div className="h-full flex-1 bg-indigo-500/80" />
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-y-auto bg-zinc-950 p-4 text-xs">
            {!selectedCall ? (
              <div className="flex flex-1 items-center justify-center text-zinc-500">
                Select a recorded API call to inspect headers, body, and timing.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
                  <div className="font-mono text-xs font-semibold text-zinc-100">
                    {selectedCall.method} {selectedCall.url}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 font-mono text-[11px] text-zinc-400">
                    <span>Status: {selectedCall.status || 'ERR'}</span>
                    <span>Total: {selectedCall.durationMs} ms</span>
                    <span>TTFB: {selectedCall.ttfbMs} ms</span>
                    <span>Size: {formatBytes(selectedCall.sizeBytes)}</span>
                    <span>Type: {selectedCall.resourceType}</span>
                  </div>
                </div>

                {selectedCall.requestBody && (
                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Request Body
                    </div>
                    <pre className="max-h-48 overflow-auto rounded border border-zinc-800 bg-zinc-900/50 p-2.5 font-mono text-[11px] text-zinc-200">
                      {selectedCall.requestBody}
                    </pre>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Response Body
                  </div>
                  <pre className="max-h-72 overflow-auto rounded border border-zinc-800 bg-zinc-900/50 p-2.5 font-mono text-[11px] text-zinc-200">
                    {selectedCall.responseBody || '(empty)'}
                  </pre>
                </div>
              </div>
            )}
          </div>
        }
      />
    </div>
  );
}
