import { Activity, CheckCircle2, Play, Plus, Trash2, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApiFlow, MonitorConfig, MonitorRunRecord, ProjectData } from '../../../shared/types';
import { api } from '../../api';
import type { ToolHistoryItem } from '../../api/toolHistoryApi';
import { RunComparisonModal } from '../../components/shared/RunComparisonModal';
import { RunHistorySidebar } from '../../components/shared/RunHistorySidebar';
import { ToggleSwitch } from '../../components/shared/ToggleSwitch';
import { InfoHint } from '../../components/shared/InfoHint';
import { AppSelect } from '../../components/shared/ui';
import { useToast } from '../../components/ToastProvider';

export function MonitorsPage({ project }: { project: ProjectData }) {
  const [monitors, setMonitors] = useState<MonitorConfig[]>([]);
  const [runs, setRuns] = useState<MonitorRunRecord[]>([]);
  const [flows, setFlows] = useState<ApiFlow[]>([]);
  const [monFilter, setMonFilter] = useState('');
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [compareRuns, setCompareRuns] = useState<{
    baseline: ToolHistoryItem<{ monitorName?: string; folderPath?: string }, MonitorRunRecord>;
    target: ToolHistoryItem<{ monitorName?: string; folderPath?: string }, MonitorRunRecord>;
  } | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    api.getMonitors(project.folderPath).then((res) => {
      setMonitors(res.monitors);
      setRuns(res.runs);
    });
    api.getFlows(project.folderPath).then((res) => setFlows(res.flows));
  }, [project.folderPath]);

  useEffect(() => {
    if (!monitors.some((m) => m.enabled)) return;
    const timer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const res = await api.getMonitorRuns();
        setRuns(res.runs);
      } catch {
        // ignore
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [monitors]);

  const persist = async (next: MonitorConfig[]) => {
    setMonitors(next);
    await api.saveMonitors(project.folderPath, next);
  };

  const addMonitor = async () => {
    const firstCol = project.collections[0];
    const m: MonitorConfig = {
      id: crypto.randomUUID(),
      name: `Monitor ${monitors.length + 1}`,
      targetType: firstCol ? 'collection' : 'flow',
      targetId: firstCol?.id ?? flows[0]?.id ?? '',
      intervalSec: 60,
      enabled: false,
    };
    await persist([...monitors, m]);
    notify('Added monitor', 'success');
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-xs">
      <RunHistorySidebar<{ monitorName?: string; folderPath?: string }, MonitorRunRecord>
        tool="monitor"
        title="Monitor History"
        widthClass="w-72"
        refreshKey={historyRefreshKey}
        activeId={activeHistoryId}
        filterFn={(item) =>
          !item.request?.folderPath || item.request.folderPath === project.folderPath
        }
        onSelectRun={(item) => {
          setActiveHistoryId(item.id);
          if (item.response) {
            notify(
              `${item.summary} (${item.response.durationMs}ms)`,
              item.response.ok ? 'success' : 'error'
            );
          }
        }}
        onCompareRuns={(baseline, target) => setCompareRuns({ baseline, target })}
        renderMeta={(item) =>
          item.response ? (
            <span className={item.response.ok ? 'text-emerald-400' : 'text-rose-400'}>
              {item.response.ok ? 'PASS' : 'FAIL'} · {item.response.durationMs}ms
            </span>
          ) : null
        }
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
        <div className="flex w-full flex-col gap-5">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Activity className="h-5 w-5 text-emerald-400" />
            <div>
              <h1 className="inline-flex items-center gap-2 text-lg font-bold text-zinc-100">
                Scheduled Monitors
                <InfoHint
                  title="How Scheduled Monitors Work"
                  align="left"
                  description="Monitors run any Collection or API Flow locally on your chosen interval (1m–60m) while DevForgeWorkbench is running, recording pass/fail status and latency."
                  example={'Interval: 5m -> runs all requests & pm.test assertions every 5 minutes'}
                />
              </h1>
              <p className="text-zinc-500">
                Run collections or API flows automatically on a local schedule while DevForgeWorkbench is open.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={addMonitor}
            className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Monitor
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          {monitors.length > 0 && (
            <input
              type="text"
              value={monFilter}
              onChange={(e) => setMonFilter(e.target.value)}
              placeholder="Filter monitors..."
              className="w-64 rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600"
            />
          )}
          {monitors.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-6 text-center text-zinc-500">
              No monitors configured yet. Click &ldquo;New Monitor&rdquo; to schedule a Collection or Flow.
            </div>
          ) : (
            monitors
              .filter(
                (m) =>
                  !monFilter.trim() ||
                  m.name.toLowerCase().includes(monFilter.trim().toLowerCase())
              )
              .map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/30 p-3"
                >
                  <ToggleSwitch
                    checked={m.enabled}
                    ariaLabel="Enable scheduled run"
                    onChange={(enabled) =>
                      persist(
                        monitors.map((x) =>
                          x.id === m.id ? { ...x, enabled } : x
                        )
                      )
                    }
                  />
                  <input
                    type="text"
                    value={m.name}
                    onChange={(e) =>
                      persist(
                        monitors.map((x) =>
                          x.id === m.id ? { ...x, name: e.target.value } : x
                        )
                      )
                    }
                    className="w-40 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-semibold text-zinc-100"
                  />
                  <AppSelect
                    ariaLabel="Monitor target type"
                    value={m.targetType}
                    onValueChange={(val) => {
                      const targetType = val as 'collection' | 'flow';
                      const targetId =
                        targetType === 'collection'
                          ? (project.collections[0]?.id ?? '')
                          : (flows[0]?.id ?? '');
                      persist(
                        monitors.map((x) =>
                          x.id === m.id ? { ...x, targetType, targetId } : x
                        )
                      );
                    }}
                    options={[
                      { value: 'collection', label: 'Collection' },
                      { value: 'flow', label: 'API Flow' },
                    ]}
                    className="min-w-[120px]"
                  />
                  <AppSelect
                    ariaLabel="Monitor target"
                    value={m.targetId}
                    onValueChange={(val) =>
                      persist(
                        monitors.map((x) =>
                          x.id === m.id ? { ...x, targetId: val } : x
                        )
                      )
                    }
                    options={(m.targetType === 'collection' ? project.collections : flows).map((t) => ({
                      value: t.id,
                      label: t.name,
                    }))}
                    className="flex-1"
                  />
                  <label className="flex items-center gap-1 text-zinc-400">
                    Every
                    <input
                      type="number"
                      min={10}
                      max={3600}
                      value={m.intervalSec}
                      onChange={(e) =>
                        persist(
                          monitors.map((x) =>
                            x.id === m.id
                              ? { ...x, intervalSec: Number(e.target.value) || 60 }
                              : x
                          )
                        )
                      }
                      className="w-16 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-zinc-100"
                    />
                    s
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.runMonitorOnce(project.folderPath, m);
                      setRuns(res.runs);
                      setHistoryRefreshKey((k) => k + 1);
                      notify(
                        `${m.name}: ${res.record.summary}`,
                        res.record.ok ? 'success' : 'error'
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() => persist(monitors.filter((x) => x.id !== m.id))}
                    className="rounded p-1.5 text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
          )}
        </div>

        {/* Run History */}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-zinc-200">Recent Monitor Runs ({runs.length})</h2>
            {runs.length > 0 && (
              <button
                type="button"
                onClick={() => setRuns([])}
                className="text-zinc-500 hover:text-rose-400"
              >
                Clear View
              </button>
            )}
          </div>
          {runs.length === 0 ? (
            <div className="text-zinc-500">No monitor runs yet.</div>
          ) : (
            <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
              {runs.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 font-mono text-[11px]"
                >
                  <div className="flex items-center gap-2">
                    {r.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400" />
                    )}
                    <span className="text-zinc-500">{r.timestamp.slice(11, 19)}</span>
                    <span className="text-zinc-200">{r.summary}</span>
                  </div>
                  <span className="text-zinc-400">{r.durationMs}ms</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      </div>

      {compareRuns && (
        <RunComparisonModal
          open={Boolean(compareRuns)}
          onClose={() => setCompareRuns(null)}
          title="Monitor Run Comparison"
          baseline={compareRuns.baseline}
          target={compareRuns.target}
          metrics={[
            {
              label: 'Duration',
              baseVal: compareRuns.baseline.response.durationMs,
              targetVal: compareRuns.target.response.durationMs,
              unit: 'ms',
              higherIsBetter: false,
            },
            {
              label: 'Status (1=Pass, 0=Fail)',
              baseVal: compareRuns.baseline.response.ok ? 1 : 0,
              targetVal: compareRuns.target.response.ok ? 1 : 0,
              higherIsBetter: true,
            },
          ]}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50">
              <div className="font-semibold text-zinc-400">Run A Details</div>
              <div className="mt-1 font-mono text-[11px]">{compareRuns.baseline.response.summary}</div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50">
              <div className="font-semibold text-zinc-400">Run B Details</div>
              <div className="mt-1 font-mono text-[11px]">{compareRuns.target.response.summary}</div>
            </div>
          </div>
        </RunComparisonModal>
      )}
    </div>
  );
}
