import {
  Activity,
  Copy,
  Download,
  Flame,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Workflow,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import mermaid from 'mermaid';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Collection, CollectionFolder, HttpRequestItem, ProjectData } from '../../../../shared/types';
import type { SequenceTrafficItem } from '../../../../shared/workbenchTypes';
import { ResizableSplit } from '../../../components/ResizableSplit';
import { useToast } from '../../../components/ToastProvider';
import { useRealtimeEvent } from '../../../realtime';
import { workbenchApi } from '../workbenchApi';

function flattenCollectionRequests(col: Collection): HttpRequestItem[] {
  const out: HttpRequestItem[] = [...col.requests];
  const walk = (f: CollectionFolder) => {
    out.push(...f.requests);
    for (const sub of f.folders) walk(sub);
  };
  for (const f of col.folders) walk(f);
  return out;
}

export function LiveSequencePanel({ project }: { project: ProjectData }) {
  const { notify } = useToast();
  const [source, setSource] = useState<'proxy' | 'history' | 'collection'>('proxy');
  const [collectionId, setCollectionId] = useState<string>(project.collections[0]?.id ?? '');
  const [groupBy, setGroupBy] = useState<'host' | 'prefix'>('prefix');
  const [proxyRunning, setProxyRunning] = useState(false);
  const [proxyPort, setProxyPort] = useState(8888);
  const [proxyItems, setProxyItems] = useState<SequenceTrafficItem[]>([]);
  const [historyItems, setHistoryItems] = useState<SequenceTrafficItem[]>([]);
  const [showChaos, setShowChaos] = useState(false);
  const [chaosRules, setChaosRules] = useState<
    Array<{
      id: string;
      enabled: boolean;
      urlPattern: string;
      faultType: 'status' | 'latency' | 'truncate';
      statusCode?: number;
      delayMs?: number;
      probability: number;
    }>
  >([]);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());

  const [flowName, setFlowName] = useState('Captured Sequence Flow');
  const [savingFlow, setSavingFlow] = useState(false);
  const [showDsl, setShowDsl] = useState(false);
  const [mermaidCode, setMermaidCode] = useState('');
  const [svg, setSvg] = useState('');
  const [renderErr, setRenderErr] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isLight, setIsLight] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('light')
  );

  useEffect(() => {
    const obs = new MutationObserver(() => {
      setIsLight(document.documentElement.classList.contains('light'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const refreshProxy = useCallback(async () => {
    try {
      const st = await workbenchApi.getProxyStatus();
      setProxyRunning(st.running);
      if (st.port) setProxyPort(st.port);
      // Proxy stores newest-first; reverse for chronological sequence
      setProxyItems([...st.entries].reverse());
    } catch {
      // ignore initial poll errors
    }
  }, []);

  useEffect(() => {
    refreshProxy();
    workbenchApi
      .getChaosRules()
      .then((r) => setChaosRules(r.rules ?? []))
      .catch(() => {});
  }, [refreshProxy]);

  useEffect(() => {
    if (source !== 'history') return;
    workbenchApi
      .getHistory(project.folderPath)
      .then((res) => {
        setHistoryItems(
          [...(res.history ?? [])]
            .reverse()
            .slice(-40)
            .map((h) => ({
              id: h.id,
              timestamp: h.timestamp,
              method: h.method,
              url: h.resolvedUrl || h.url,
              status: h.status,
              durationMs: h.durationMs,
              requestBody: h.requestSnapshot?.body?.raw,
              responseBody: h.requestSnapshot?.examples?.[0]?.body,
            }))
        );
      })
      .catch(() => {});
  }, [source, project.folderPath]);

  useRealtimeEvent('proxy', () => {
    if (source === 'proxy') refreshProxy();
  });

  const allItems: SequenceTrafficItem[] = useMemo(() => {
    if (source === 'proxy') return proxyItems;
    if (source === 'history') return historyItems;
    const col = project.collections.find((c) => c.id === collectionId);
    if (!col) return [];
    return flattenCollectionRequests(col).map((r) => ({
      id: r.id,
      method: r.method,
      url: r.url,
      status: r.examples?.[0]?.status ?? 200,
      durationMs: 0,
      requestBody: r.body?.raw,
      responseBody: r.examples?.[0]?.body,
    }));
  }, [source, proxyItems, historyItems, project.collections, collectionId]);

  const includedItems = useMemo(
    () => allItems.filter((item) => !excludedIds.has(item.id)),
    [allItems, excludedIds]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (includedItems.length === 0) {
        setMermaidCode('');
        setSvg('');
        setRenderErr(null);
        return;
      }
      try {
        const res = await workbenchApi.generateSequence({
          items: includedItems,
          groupBy,
          clientLabel: 'Client App',
        });
        if (cancelled) return;
        setMermaidCode(res.mermaidCode);
        mermaid.initialize({
          startOnLoad: false,
          theme: isLight ? 'default' : 'dark',
          securityLevel: 'loose',
        });
        const rendered = await mermaid.render(`seq-${Date.now()}`, res.mermaidCode);
        if (!cancelled) {
          setSvg(rendered.svg);
          setRenderErr(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRenderErr(err instanceof Error ? err.message : 'Diagram render failed');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [includedItems, groupBy, isLight]);

  const toggleProxy = async () => {
    try {
      if (proxyRunning) {
        await workbenchApi.stopProxy();
        setProxyRunning(false);
        notify('Capture proxy stopped', 'info');
      } else {
        await workbenchApi.startProxy(proxyPort);
        setProxyRunning(true);
        notify(`Capture proxy listening on http://127.0.0.1:${proxyPort}`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Proxy toggle failed', 'error');
    }
  };

  const clearProxy = async () => {
    await workbenchApi.clearProxy();
    setProxyItems([]);
    setExcludedIds(new Set());
  };

  const createFlow = async () => {
    if (includedItems.length === 0) {
      notify('Select at least one call to convert into a Flow', 'error');
      return;
    }
    setSavingFlow(true);
    try {
      const res = await workbenchApi.sequenceToFlow({
        items: includedItems,
        flowName: flowName.trim() || 'Captured Sequence Flow',
        folderPath: project.folderPath,
        saveToProject: true,
      });
      notify(
        `Saved auto-wired Flow "${res.flow.name}" (${res.flow.steps.length} steps) — open Flows tab to run`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create flow', 'error');
    } finally {
      setSavingFlow(false);
    }
  };

  const downloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'live-sequence.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-semibold text-zinc-100">
            Live Sequence Diagram &amp; Flow Generator
          </span>
          <div className="ml-2 flex rounded border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
            {(['proxy', 'history', 'collection'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSource(s);
                  setExcludedIds(new Set());
                }}
                className={`rounded px-2.5 py-0.5 capitalize ${
                  source === s
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as 'host' | 'prefix')}
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300"
            title="How participants are grouped in the sequence diagram"
          >
            <option value="prefix">Group by Path Prefix</option>
            <option value="host">Group by Host</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={flowName}
            onChange={(e) => setFlowName(e.target.value)}
            placeholder="Flow name..."
            className="w-44 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={createFlow}
            disabled={savingFlow || includedItems.length === 0}
            className="flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            <Workflow className="h-3.5 w-3.5" />
            {savingFlow ? 'Creating...' : 'Create Auto-Wired Flow'}
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-live-sequence"
        defaultRatio={36}
        left={
          <div className="flex h-full flex-col overflow-hidden">
            {/* Source Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/40 px-3 py-2">
              {source === 'proxy' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      value={proxyPort}
                      onChange={(e) => setProxyPort(Number(e.target.value) || 8888)}
                      disabled={proxyRunning}
                      className="w-16 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-200"
                    />
                    <button
                      type="button"
                      onClick={toggleProxy}
                      className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold text-white ${
                        proxyRunning
                          ? 'bg-rose-600 hover:bg-rose-500'
                          : 'bg-emerald-600 hover:bg-emerald-500'
                      }`}
                    >
                      {proxyRunning ? (
                        <>
                          <Square className="h-3 w-3 fill-current" /> Stop Proxy
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3 fill-current" /> Start Proxy
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowChaos((v) => !v)}
                      className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                        chaosRules.some((r) => r.enabled)
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                      title="Chaos & Fault-Injection Rules"
                    >
                      <Flame className="h-3 w-3" /> Chaos ({chaosRules.filter((r) => r.enabled).length})
                    </button>
                    <button
                      type="button"
                      onClick={refreshProxy}
                      className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-400 hover:text-zinc-200"
                      title="Refresh"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={clearProxy}
                      className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-400 hover:text-rose-400"
                      title="Clear captured calls"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}

              {source === 'history' && (
                <span className="text-[11px] text-zinc-400">
                  Showing last {allItems.length} HTTP history call(s)
                </span>
              )}

              {source === 'collection' && (
                <select
                  value={collectionId}
                  onChange={(e) => setCollectionId(e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                >
                  {project.collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {source === 'proxy' && showChaos && (
              <div className="space-y-2 border-b border-zinc-800 bg-zinc-900/60 p-3 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-300">
                    Chaos &amp; Fault Injection Rules
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const next = [
                        ...chaosRules,
                        {
                          id: crypto.randomUUID(),
                          enabled: true,
                          urlPattern: '*',
                          faultType: 'status' as const,
                          statusCode: 503,
                          delayMs: 1500,
                          probability: 0.5,
                        },
                      ];
                      setChaosRules(next);
                      await workbenchApi.setChaosRules(next);
                    }}
                    className="flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-500"
                  >
                    <Plus className="h-3 w-3" /> Add Rule
                  </button>
                </div>
                {chaosRules.length === 0 ? (
                  <p className="text-[10px] text-zinc-500">
                    No chaos rules. Add one to inject 503 errors, latency spikes, or truncated JSON through the proxy.
                  </p>
                ) : (
                  chaosRules.map((rule) => {
                    const saveRules = async (next: typeof chaosRules) => {
                      setChaosRules(next);
                      await workbenchApi.setChaosRules(next);
                    };
                    return (
                      <div
                        key={rule.id}
                        className="flex flex-wrap items-center gap-1.5 rounded border border-zinc-800 bg-zinc-950 p-1.5"
                      >
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) =>
                            saveRules(
                              chaosRules.map((r) =>
                                r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                              )
                            )
                          }
                        />
                        <input
                          type="text"
                          value={rule.urlPattern}
                          onChange={(e) =>
                            saveRules(
                              chaosRules.map((r) =>
                                r.id === rule.id ? { ...r, urlPattern: e.target.value } : r
                              )
                            )
                          }
                          placeholder="* or /api/orders"
                          className="w-24 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200"
                        />
                        <select
                          value={rule.faultType}
                          onChange={(e) =>
                            saveRules(
                              chaosRules.map((r) =>
                                r.id === rule.id
                                  ? { ...r, faultType: e.target.value as 'status' | 'latency' | 'truncate' }
                                  : r
                              )
                            )
                          }
                          className="rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-[10px] text-zinc-200"
                        >
                          <option value="status">HTTP Status</option>
                          <option value="latency">Latency (ms)</option>
                          <option value="truncate">Truncate Body</option>
                        </select>
                        {rule.faultType === 'status' && (
                          <input
                            type="number"
                            value={rule.statusCode ?? 503}
                            onChange={(e) =>
                              saveRules(
                                chaosRules.map((r) =>
                                  r.id === rule.id ? { ...r, statusCode: Number(e.target.value) } : r
                                )
                              )
                            }
                            className="w-14 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 font-mono text-[10px] text-rose-300"
                          />
                        )}
                        {rule.faultType === 'latency' && (
                          <input
                            type="number"
                            value={rule.delayMs ?? 1500}
                            onChange={(e) =>
                              saveRules(
                                chaosRules.map((r) =>
                                  r.id === rule.id ? { ...r, delayMs: Number(e.target.value) } : r
                                )
                              )
                            }
                            className="w-16 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 font-mono text-[10px] text-amber-300"
                          />
                        )}
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="1"
                          value={rule.probability}
                          onChange={(e) =>
                            saveRules(
                              chaosRules.map((r) =>
                                r.id === rule.id ? { ...r, probability: Number(e.target.value) } : r
                              )
                            )
                          }
                          title="Probability (0.0 - 1.0)"
                          className="w-12 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 font-mono text-[10px] text-zinc-300"
                        />
                        <button
                          type="button"
                          onClick={() => saveRules(chaosRules.filter((r) => r.id !== rule.id))}
                          className="ml-auto text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Call Timeline */}
            <div className="flex-1 divide-y divide-zinc-800/70 overflow-auto">
              {allItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  {source === 'proxy'
                    ? `Start the proxy on 127.0.0.1:${proxyPort} and route requests through it, or switch to History / Collection.`
                    : 'No calls found in this source.'}
                </div>
              ) : (
                allItems.map((item) => {
                  const checked = !excludedIds.has(item.id);
                  const isErr = item.status >= 400 || item.status === 0;
                  return (
                    <label
                      key={item.id}
                      className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-zinc-900/50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setExcludedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          });
                        }}
                        className="h-3.5 w-3.5 accent-indigo-500"
                      />
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-200">
                        {item.method}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-zinc-300">
                        {item.url}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          isErr ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {item.status || 'ERR'}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {item.durationMs}ms
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/40 px-3 py-1.5">
              <span className="text-[11px] font-medium text-zinc-400">
                Sequence Preview ({includedItems.length} step(s))
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowDsl((v) => !v)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  {showDsl ? 'View Diagram' : 'View Mermaid DSL'}
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}
                  className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-300 hover:bg-zinc-800"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2, z + 0.15))}
                  className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-300 hover:bg-zinc-800"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(mermaidCode);
                    notify('Mermaid DSL copied', 'success');
                  }}
                  disabled={!mermaidCode}
                  className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
                >
                  <Copy className="h-3 w-3" /> DSL
                </button>
                <button
                  type="button"
                  onClick={downloadSvg}
                  disabled={!svg}
                  className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
                >
                  <Download className="h-3 w-3" /> SVG
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4">
              {renderErr && (
                <div className="mb-3 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300">
                  {renderErr}
                </div>
              )}
              {showDsl ? (
                <pre className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-zinc-200">
                  {mermaidCode || '// No sequence generated yet.'}
                </pre>
              ) : svg ? (
                <div
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
                  className="flex min-h-full items-start justify-center"
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                  Select or capture API calls on the left to generate a live sequence diagram.
                </div>
              )}
            </div>
          </div>
        }
      />
    </div>
  );
}
