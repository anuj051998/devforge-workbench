import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Download,
  GitBranch,
  GitFork,
  Loader2,
  Play,
  Plus,
  Repeat,
  Save,
  Split,
  Trash2,
  Upload,
  Workflow,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ApiFlow,
  CollectionFolder,
  FlowExtraction,
  FlowRunResult,
  FlowStep,
  HttpMethod,
  HttpRequestItem,
  ProjectData,
} from '../../../shared/types';
import { api } from '../../api';
import { recordToolHistory } from '../../api/toolHistoryApi';
import { ToggleSettingRow } from '../../components/shared/ToggleSwitch';
import { InfoHint } from '../../components/shared/InfoHint';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import { ToolHistoryDrawer } from '../../components/shared/ToolHistoryDrawer';
import { CodeEditor } from '../../components/CodeEditor';
import { ConfirmDialog } from '../../components/Dialogs';
import { JsonHighlight } from '../../components/JsonHighlight';
import { KeyValueEditor } from '../../components/KeyValueEditor';
import { ResponseViewer } from '../../components/ResponseViewer';
import { methodColor } from '../../components/Sidebar';
import { useToast } from '../../components/ToastProvider';
import { setToolState, usePersistedToolState } from '../../state/toolStateStore';

function makeDefaultStep(index: number, method: HttpMethod = 'GET', url = ''): FlowStep {
  return {
    id: crypto.randomUUID(),
    kind: 'request',
    name: `Step ${index}`,
    stopOnError: true,
    delayMs: 0,
    extractions: [],
    request: {
      id: crypto.randomUUID(),
      kind: 'http',
      name: `Step ${index}`,
      method,
      url,
      params: [],
      pathParams: [],
      headers: [],
      auth: { type: 'none' },
      body: {
        mode: method === 'POST' || method === 'PUT' || method === 'PATCH' ? 'json' : 'none',
        raw: '',
      },
    },
  };
}

function makeParallelStep(): FlowStep {
  const b1 = makeDefaultStep(1, 'GET', 'https://httpbin.org/get?branch=1');
  b1.name = 'Branch A';
  const b2 = makeDefaultStep(2, 'GET', 'https://httpbin.org/get?branch=2');
  b2.name = 'Branch B';
  return {
    ...makeDefaultStep(1),
    kind: 'parallel',
    name: 'Parallel Group',
    branches: [b1, b2],
  };
}

function makeLoopStep(): FlowStep {
  const c1 = makeDefaultStep(1, 'GET', 'https://httpbin.org/get?i={{$loopIteration}}');
  c1.name = 'Loop Request';
  return {
    ...makeDefaultStep(1),
    kind: 'loop',
    name: 'Loop',
    loopCount: 3,
    loopOverVar: '',
    children: [c1],
  };
}

function makeDelayStep(): FlowStep {
  return {
    ...makeDefaultStep(1),
    kind: 'delay',
    name: 'Wait 1000ms',
    delayMs: 1000,
  };
}

function makeConditionStep(): FlowStep {
  const t1 = makeDefaultStep(1, 'GET', 'https://httpbin.org/get?branch=then');
  t1.name = 'Then Step';
  const e1 = makeDefaultStep(2, 'GET', 'https://httpbin.org/get?branch=else');
  e1.name = 'Else Step';
  return {
    ...makeDefaultStep(1),
    kind: 'condition',
    name: 'If / Else',
    conditionExpr: '{{createdEmail}} != ""',
    thenSteps: [t1],
    elseSteps: [e1],
  };
}

function makeStarterFlow(): ApiFlow {
  const s1 = makeDefaultStep(1, 'POST', 'https://httpbin.org/post');
  s1.name = '1. Create Resource';
  s1.request.body = {
    mode: 'json',
    raw: '{\n  "name": "{{$randomFullName}}",\n  "email": "{{$randomEmail}}"\n}',
  };
  s1.extractions = [
    { id: crypto.randomUUID(), varName: 'createdEmail', source: 'body', path: 'json.email' },
  ];

  const s2 = makeDefaultStep(2, 'PUT', 'https://httpbin.org/put');
  s2.name = '2. Update Resource';
  s2.request.body = {
    mode: 'json',
    raw: '{\n  "email": "{{createdEmail}}",\n  "status": "updated"\n}',
  };

  const s3 = makeDefaultStep(3, 'DELETE', 'https://httpbin.org/delete?email={{createdEmail}}');
  s3.name = '3. Delete Resource';

  return {
    id: crypto.randomUUID(),
    name: 'CRUD Sequence Demo',
    steps: [s1, s2, s3],
  };
}

function flattenCollectionRequests(project: ProjectData): HttpRequestItem[] {
  const out: HttpRequestItem[] = [];
  const walk = (f: CollectionFolder) => {
    out.push(...f.requests);
    f.folders.forEach(walk);
  };
  for (const col of project.collections) {
    out.push(...col.requests);
    col.folders.forEach(walk);
  }
  return out;
}

function findStepById(steps: FlowStep[], id: string | null): FlowStep | null {
  if (!id) return null;
  for (const s of steps) {
    if (s.id === id) return s;
    const inBranches = findStepById(s.branches ?? [], id);
    if (inBranches) return inBranches;
    const inChildren = findStepById(s.children ?? [], id);
    if (inChildren) return inChildren;
    const inThen = findStepById(s.thenSteps ?? [], id);
    if (inThen) return inThen;
    const inElse = findStepById(s.elseSteps ?? [], id);
    if (inElse) return inElse;
  }
  return null;
}

function updateStepRecursive(
  steps: FlowStep[],
  stepId: string,
  patch: Partial<FlowStep>
): FlowStep[] {
  return steps.map((s) => {
    if (s.id === stepId) return { ...s, ...patch };
    return {
      ...s,
      branches: s.branches ? updateStepRecursive(s.branches, stepId, patch) : undefined,
      children: s.children ? updateStepRecursive(s.children, stepId, patch) : undefined,
      thenSteps: s.thenSteps ? updateStepRecursive(s.thenSteps, stepId, patch) : undefined,
      elseSteps: s.elseSteps ? updateStepRecursive(s.elseSteps, stepId, patch) : undefined,
    };
  });
}

function removeStepRecursive(steps: FlowStep[], stepId: string): FlowStep[] {
  return steps
    .filter((s) => s.id !== stepId)
    .map((s) => ({
      ...s,
      branches: s.branches ? removeStepRecursive(s.branches, stepId) : undefined,
      children: s.children ? removeStepRecursive(s.children, stepId) : undefined,
      thenSteps: s.thenSteps ? removeStepRecursive(s.thenSteps, stepId) : undefined,
      elseSteps: s.elseSteps ? removeStepRecursive(s.elseSteps, stepId) : undefined,
    }));
}

export function FlowsPage({
  project,
  onVisualizeFlow,
}: {
  project: ProjectData;
  onVisualizeFlow?: (flowId: string) => void;
}) {
  const [flows, setFlows] = useState<ApiFlow[]>([]);
  const [selectedFlowId, setSelectedFlowId] = usePersistedToolState<string | null>('flows', 'selectedFlowId', null);
  const [selectedStepId, setSelectedStepId] = usePersistedToolState<string | null>('flows', 'selectedStepId', null);
  const [inspectorTab, setInspectorTab] = usePersistedToolState<'request' | 'extract' | 'output' | 'vars'>('flows', 'inspectorTab', 'request');
  const [reqTab, setReqTab] = usePersistedToolState<'params' | 'headers' | 'auth' | 'body' | 'tests'>('flows', 'reqTab', 'body');
  const [flowFilter, setFlowFilter] = useState('');
  const [running, setRunning] = usePersistedToolState<boolean>('flows', 'running', false);
  const [runningFlowId, setRunningFlowId] = usePersistedToolState<string | null>('flows', 'runningFlowId', null);
  const [runningStepIds, setRunningStepIds] = usePersistedToolState<string[]>('flows', 'runningStepIds', []);
  const [runningStepLabel, setRunningStepLabel] = usePersistedToolState<string>('flows', 'runningStepLabel', '');
  const [runResult, setRunResult] = usePersistedToolState<FlowRunResult | null>('flows', 'runResult', null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const { notify } = useToast();

  const savedRequests = useMemo(() => flattenCollectionRequests(project), [project]);

  useEffect(() => {
    api.getFlows(project.folderPath).then((res) => {
      if (res.flows.length > 0) {
        setFlows(res.flows);
        if (!selectedFlowId || !res.flows.some((f) => f.id === selectedFlowId)) {
          setSelectedFlowId(res.flows[0].id);
          setSelectedStepId(res.flows[0].steps[0]?.id ?? null);
        }
      } else {
        const starter = makeStarterFlow();
        setFlows([starter]);
        setSelectedFlowId(starter.id);
        setSelectedStepId(starter.steps[0]?.id ?? null);
      }
    });
  }, [project.folderPath]);

  const activeFlow = flows.find((f) => f.id === selectedFlowId) ?? null;
  const activeStep = activeFlow ? findStepById(activeFlow.steps, selectedStepId) : null;
  const stepResults =
    runResult?.stepResults.filter((r) => r.stepId === activeStep?.id) ?? [];
  const stepResult = stepResults[stepResults.length - 1];

  const liveExtractedVars = useMemo(() => {
    const map: Record<string, string> = {};
    for (const sr of runResult?.stepResults ?? []) {
      Object.assign(map, sr.extractedVars);
    }
    return map;
  }, [runResult?.stepResults]);

  const updateFlow = (patch: Partial<ApiFlow>) => {
    if (!activeFlow) return;
    setFlows((prev) =>
      prev.map((f) => (f.id === activeFlow.id ? { ...f, ...patch } : f))
    );
  };

  const updateStep = (stepId: string, patch: Partial<FlowStep>) => {
    if (!activeFlow) return;
    updateFlow({ steps: updateStepRecursive(activeFlow.steps, stepId, patch) });
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    if (!activeFlow) return;
    const target = index + delta;
    if (target < 0 || target >= activeFlow.steps.length) return;
    const copy = [...activeFlow.steps];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    updateFlow({ steps: copy });
  };

  const handleSaveFlows = async () => {
    await api.saveFlows(project.folderPath, flows);
    notify('API Flows saved to project folder', 'success');
  };

  const handleRunFlow = async () => {
    if (!activeFlow) return;
    const flowToRun = activeFlow;
    setToolState('flows', 'running', true);
    setToolState('flows', 'runningFlowId', flowToRun.id);
    setToolState('flows', 'runningStepIds', []);
    setToolState('flows', 'runningStepLabel', '');
    setToolState<FlowRunResult | null>('flows', 'runResult', {
      flowId: flowToRun.id,
      flowName: flowToRun.name,
      ok: true,
      totalDurationMs: 0,
      stepResults: [],
    });
    try {
      await api.saveFlows(project.folderPath, flows);
      await api.runFlowStream(project.folderPath, flowToRun, (ev) => {
        if (ev.type === 'step-start') {
          setToolState<string[]>('flows', 'runningStepIds', (prev) =>
            prev.includes(ev.stepId) ? prev : [...prev, ev.stepId]
          );
          setToolState('flows', 'runningStepLabel', ev.name);
        } else if (ev.type === 'step-done') {
          setToolState<string[]>('flows', 'runningStepIds', (prev) =>
            prev.filter((id) => id !== ev.result.stepId)
          );
          setToolState<FlowRunResult | null>('flows', 'runResult', (prev) =>
            prev
              ? {
                  ...prev,
                  stepResults: [...prev.stepResults, ev.result],
                }
              : prev
          );
        } else if (ev.type === 'flow-done') {
          setToolState('flows', 'runResult', ev.result);
          setToolState('flows', 'runningStepIds', []);
          setToolState('flows', 'runningStepLabel', '');
          void recordToolHistory(
            'api-flow',
            `${flowToRun.name} · ${ev.result.ok ? 'Passed' : 'Failed'} (${ev.result.totalDurationMs}ms)`,
            { flowId: flowToRun.id, flowName: flowToRun.name, folderPath: project.folderPath },
            ev.result
          ).catch(() => {});
          notify(
            ev.result.ok
              ? `Flow "${flowToRun.name}" passed (${ev.result.totalDurationMs}ms)`
              : `Flow "${flowToRun.name}" failed`,
            ev.result.ok ? 'success' : 'error'
          );
        } else if (ev.type === 'error') {
          notify(ev.error, 'error');
        }
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Flow execution failed', 'error');
    } finally {
      setToolState('flows', 'running', false);
      setToolState('flows', 'runningFlowId', null);
      setToolState('flows', 'runningStepIds', []);
      setToolState('flows', 'runningStepLabel', '');
    }
  };

  const renderRequestCard = (step: FlowStep, labelBadge: string) => {
    const resList = runResult?.stepResults.filter((r) => r.stepId === step.id) ?? [];
    const res = resList[resList.length - 1];
    const selected = step.id === selectedStepId;
    const isStepRunning = runningStepIds.includes(step.id);

    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          setSelectedStepId(step.id);
        }}
        className={`w-full cursor-pointer rounded-xl border p-3 shadow-md transition ${
          isStepRunning
            ? 'border-amber-400 bg-amber-950/25 ring-2 ring-amber-400/40'
            : selected
              ? 'border-indigo-500 bg-zinc-900 ring-2 ring-indigo-500/30'
              : 'border-zinc-800 bg-zinc-950/95 hover:border-zinc-700'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-5 shrink-0 items-center justify-center rounded-full bg-zinc-800 px-1.5 font-mono text-[10px] font-bold text-zinc-300">
              {labelBadge}
            </span>
            <span className={`font-mono font-bold ${methodColor(step.request.method)}`}>
              {step.request.method}
            </span>
            <span className="truncate font-semibold text-zinc-100">{step.name}</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (!activeFlow) return;
              updateFlow({ steps: removeStepRecursive(activeFlow.steps, step.id) });
            }}
            className="rounded p-1 text-zinc-500 hover:text-rose-400"
            title="Remove"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>

        <div className="mt-1 truncate font-mono text-[11px] text-zinc-400">
          {step.request.url || '(no URL set)'}
        </div>

        {step.extractions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {step.extractions.map((ex) => (
              <span
                key={ex.id}
                className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300"
              >
                → {`{{${ex.varName}}}`}
              </span>
            ))}
          </div>
        )}

        {isStepRunning ? (
          <div className="mt-2 flex items-center gap-1.5 rounded bg-amber-500/15 px-2 py-1 font-mono text-[11px] text-amber-300">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Running...</span>
          </div>
        ) : res ? (
          <div
            className={`mt-2 flex items-center justify-between rounded px-2 py-1 font-mono text-[11px] ${
              res.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            <span className="flex items-center gap-1">
              {res.ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
              {res.status || 'ERR'} {resList.length > 1 ? `(×${resList.length})` : ''}
            </span>
            <span>{res.durationMs} ms</span>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-1 overflow-hidden bg-zinc-950 text-xs">
      {/* Left Sidebar: Saved Flows */}
      <CollapsibleSidePanel title="Saved Flows" widthClass="w-56">
        <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2.5">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
            <GitBranch className="h-4 w-4 text-indigo-400" />
            <span>API Flows</span>
          </div>
          <button
            type="button"
            onClick={() => {
              const nf: ApiFlow = {
                id: crypto.randomUUID(),
                name: `Flow ${flows.length + 1}`,
                steps: [makeDefaultStep(1, 'GET', 'https://httpbin.org/get')],
              };
              setFlows([...flows, nf]);
              setSelectedFlowId(nf.id);
              setSelectedStepId(nf.steps[0].id);
              setRunResult(null);
            }}
            className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800"
          >
            <Plus className="h-3 w-3" />
            New
          </button>
        </div>

        <div className="flex flex-col gap-1.5 border-b border-zinc-800 p-2">
          <input
            type="text"
            value={flowFilter}
            onChange={(e) => setFlowFilter(e.target.value)}
            placeholder="Filter flows..."
            className="w-full rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600"
          />
          {project.collections.length > 0 && (
            <select
              value=""
              onChange={async (e) => {
                const colId = e.target.value;
                if (!colId) return;
                try {
                  const { flow } = await api.autoWireFlow(project.folderPath, colId);
                  setFlows((prev) => [...prev, flow]);
                  setSelectedFlowId(flow.id);
                  setSelectedStepId(flow.steps[0]?.id ?? null);
                  setRunResult(null);
                  notify(`Auto-wired "${flow.name}" (${flow.steps.length} steps)`, 'success');
                } catch (err) {
                  notify((err as Error).message, 'error');
                }
              }}
              className="w-full rounded border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-[11px] font-medium text-indigo-300 outline-none"
              title="Automatically detect token/ID dependencies and wire a Flow from a Collection"
            >
              <option value="" className="bg-zinc-900 text-zinc-200">
                ⚡ Auto-Wire from Collection...
              </option>
              {project.collections.map((c) => (
                <option key={c.id} value={c.id} className="bg-zinc-900 text-zinc-100">
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-1.5">
          {flows
            .filter(
              (f) =>
                !flowFilter.trim() ||
                f.name.toLowerCase().includes(flowFilter.trim().toLowerCase())
            )
            .map((f) => (
            <div
              key={f.id}
              className={`group mb-1 flex items-center justify-between rounded px-2.5 py-2 ${
                f.id === selectedFlowId
                  ? 'bg-indigo-500/15 text-zinc-100 ring-1 ring-indigo-500/40'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedFlowId(f.id);
                  setSelectedStepId(f.steps[0]?.id ?? null);
                  setRunResult(null);
                }}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-medium">{f.name}</span>
                  {runningFlowId === f.id && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-400">
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      RUN
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {f.steps.length} steps · <span className="font-mono">#{f.id.slice(0, 6)}</span>
                </div>
              </button>
              {flows.length > 1 && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(f.id)}
                  className="hidden rounded p-0.5 text-zinc-500 hover:text-rose-400 group-hover:block"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}

              {inspectorTab === 'vars' && (
                <div className="flex flex-col gap-3">
                  <p className="text-[11px] text-zinc-400">
                    Variables extracted in real time as flow steps complete. Reference them in later steps with{' '}
                    <code className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-200">{'{{varName}}'}</code>.
                  </p>
                  {Object.keys(liveExtractedVars).length === 0 ? (
                    <div className="rounded border border-zinc-800 bg-zinc-900/40 p-4 text-center text-zinc-500">
                      No variables extracted yet. Run the flow to see live values.
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded border border-zinc-800">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400">
                          <tr>
                            <th className="px-2.5 py-1.5">Variable</th>
                            <th className="px-2.5 py-1.5">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/70">
                          {Object.entries(liveExtractedVars).map(([k, v]) => (
                            <tr key={k} className="hover:bg-zinc-900/40">
                              <td className="px-2.5 py-1.5 font-mono text-indigo-300">
                                {`{{${k}}}`}
                              </td>
                              <td className="break-all px-2.5 py-1.5 font-mono text-zinc-200">
                                {v}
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
          ))}
        </div>
      </CollapsibleSidePanel>

      {/* Center: Visual Flowchart Canvas */}
      {activeFlow && (
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden border-r border-zinc-800">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
            <input
              type="text"
              value={activeFlow.name}
              onChange={(e) => updateFlow({ name: e.target.value })}
              className="flex-1 bg-transparent text-sm font-bold text-zinc-100 focus:outline-none"
            />
            {runningFlowId && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>
                  Running: {flows.find((x) => x.id === runningFlowId)?.name}
                  {runningStepLabel ? ` → ${runningStepLabel}` : ''}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={handleSaveFlows}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
            <ToolHistoryDrawer
              tool="api-flow"
              onSelect={(item) => {
                if (item.response) {
                  setRunResult(item.response as FlowRunResult);
                  notify(`Loaded flow run: ${item.summary}`, 'info');
                }
              }}
            />
            {onVisualizeFlow && (
              <button
                type="button"
                onClick={() => onVisualizeFlow(activeFlow.id)}
                className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-fuchsia-300 hover:bg-zinc-800"
                title="Visualize this Flow as a Mermaid Sequence Diagram in Tools"
              >
                <Workflow className="h-3.5 w-3.5" />
                Diagram
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify(activeFlow, null, 2)], {
                  type: 'application/json',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${activeFlow.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.flow.json`;
                a.click();
                URL.revokeObjectURL(url);
                notify('Exported Flow JSON', 'success');
              }}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
              title="Export Flow JSON"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <label
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
              title="Import Flow JSON"
            >
              <Upload className="h-3.5 w-3.5" />
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const imported = JSON.parse(await f.text()) as ApiFlow;
                    if (!imported?.steps || !Array.isArray(imported.steps)) {
                      throw new Error('Invalid flow JSON');
                    }
                    const nextFlow: ApiFlow = {
                      ...imported,
                      id: crypto.randomUUID(),
                    };
                    const nextList = [...flows, nextFlow];
                    setFlows(nextList);
                    setSelectedFlowId(nextFlow.id);
                    setSelectedStepId(nextFlow.steps[0]?.id ?? null);
                    await api.saveFlows(project.folderPath, nextList);
                    notify(`Imported flow "${nextFlow.name}"`, 'success');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Invalid flow JSON', 'error');
                  }
                }}
              />
            </label>
            <button
              type="button"
              disabled={running || activeFlow.steps.length === 0}
              onClick={handleRunFlow}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {running ? 'Running Flow...' : 'Run Flow'}
            </button>
          </div>

          <div className="flex-1 overflow-auto bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:16px_16px] p-6">
            <div className="mx-auto flex max-w-2xl flex-col items-center">
              {activeFlow.steps.map((step, idx) => {
                const kind = step.kind ?? 'request';
                const selected = step.id === selectedStepId;

                return (
                  <div key={step.id} className="flex w-full flex-col items-center">
                    {kind === 'parallel' ? (
                      <div
                        onClick={() => setSelectedStepId(step.id)}
                        className={`w-full cursor-pointer rounded-xl border-2 border-dashed p-3 transition ${
                          selected
                            ? 'border-sky-400 bg-sky-950/20'
                            : 'border-sky-500/40 bg-zinc-950/90 hover:border-sky-400/70'
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <div className="flex items-center gap-2 font-semibold text-sky-300">
                            <GitFork className="h-3.5 w-3.5" />
                            <span>
                              #{idx + 1} PARALLEL ({step.branches?.length ?? 0} branches)
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveStep(idx, -1);
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-zinc-200"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveStep(idx, 1);
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-zinc-200"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const nextBranch = makeDefaultStep(
                                  (step.branches?.length ?? 0) + 1,
                                  'GET',
                                  'https://httpbin.org/get'
                                );
                                nextBranch.name = `Branch ${(step.branches?.length ?? 0) + 1}`;
                                updateStep(step.id, {
                                  branches: [...(step.branches ?? []), nextBranch],
                                });
                              }}
                              className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] text-sky-300 hover:bg-sky-500/30"
                            >
                              + Branch
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateFlow({
                                  steps: removeStepRecursive(activeFlow.steps, step.id),
                                });
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          {(step.branches ?? []).map((br, bi) => (
                            <div key={br.id}>{renderRequestCard(br, `${idx + 1}.${bi + 1}`)}</div>
                          ))}
                        </div>
                      </div>
                    ) : kind === 'loop' ? (
                      <div
                        onClick={() => setSelectedStepId(step.id)}
                        className={`w-full cursor-pointer rounded-xl border-2 border-dashed p-3 transition ${
                          selected
                            ? 'border-amber-400 bg-amber-950/20'
                            : 'border-amber-500/40 bg-zinc-950/90 hover:border-amber-400/70'
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <div className="flex items-center gap-2 font-semibold text-amber-300">
                            <Repeat className="h-3.5 w-3.5" />
                            <span>
                              #{idx + 1} LOOP (
                              {step.loopOverVar?.trim()
                                ? `each in {{${step.loopOverVar}}}`
                                : `×${step.loopCount ?? 3}`}
                              )
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveStep(idx, -1);
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-zinc-200"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveStep(idx, 1);
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-zinc-200"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const child = makeDefaultStep(
                                  (step.children?.length ?? 0) + 1,
                                  'GET',
                                  'https://httpbin.org/get?i={{$loopIteration}}'
                                );
                                updateStep(step.id, {
                                  children: [...(step.children ?? []), child],
                                });
                              }}
                              className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300 hover:bg-amber-500/30"
                            >
                              + Step in Loop
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateFlow({
                                  steps: removeStepRecursive(activeFlow.steps, step.id),
                                });
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col gap-2">
                          {(step.children ?? []).map((ch, ci) => (
                            <div key={ch.id}>{renderRequestCard(ch, `${idx + 1}.${ci + 1}`)}</div>
                          ))}
                        </div>
                      </div>
                    ) : kind === 'condition' ? (
                      <div
                        onClick={() => setSelectedStepId(step.id)}
                        className={`w-full cursor-pointer rounded-xl border-2 border-dashed p-3 transition ${
                          selected
                            ? 'border-emerald-400 bg-emerald-950/20'
                            : 'border-emerald-500/40 bg-zinc-950/90 hover:border-emerald-400/70'
                        }`}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <div className="flex items-center gap-2 font-semibold text-emerald-400">
                            <Split className="h-3.5 w-3.5" />
                            <span>
                              #{idx + 1} IF ({step.conditionExpr || 'false'})
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveStep(idx, -1);
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-zinc-200"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveStep(idx, 1);
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-zinc-200"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateFlow({
                                  steps: removeStepRecursive(activeFlow.steps, step.id),
                                });
                              }}
                              className="rounded p-1 text-zinc-500 hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-[10px] font-bold text-emerald-400">
                              <span>THEN (TRUE)</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const ts = makeDefaultStep(1, 'GET', 'https://httpbin.org/get');
                                  updateStep(step.id, {
                                    thenSteps: [...(step.thenSteps ?? []), ts],
                                  });
                                }}
                                className="rounded bg-emerald-500/20 px-1.5 py-0.5 hover:bg-emerald-500/30"
                              >
                                + Step
                              </button>
                            </div>
                            {(step.thenSteps ?? []).map((ts, ti) => (
                              <div key={ts.id}>{renderRequestCard(ts, `T${ti + 1}`)}</div>
                            ))}
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-[10px] font-bold text-rose-400">
                              <span>ELSE (FALSE)</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const es = makeDefaultStep(1, 'GET', 'https://httpbin.org/get');
                                  updateStep(step.id, {
                                    elseSteps: [...(step.elseSteps ?? []), es],
                                  });
                                }}
                                className="rounded bg-rose-500/20 px-1.5 py-0.5 hover:bg-rose-500/30"
                              >
                                + Step
                              </button>
                            </div>
                            {(step.elseSteps ?? []).map((es, ei) => (
                              <div key={es.id}>{renderRequestCard(es, `E${ei + 1}`)}</div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : kind === 'delay' ? (
                      <div
                        onClick={() => setSelectedStepId(step.id)}
                        className={`flex w-72 cursor-pointer items-center justify-between rounded-full border px-4 py-2 transition ${
                          selected
                            ? 'border-violet-400 bg-violet-950/30'
                            : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-violet-300">
                          <Clock className="h-3.5 w-3.5" />
                          <span className="font-mono font-semibold">
                            WAIT {step.delayMs ?? 1000} ms
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateFlow({
                              steps: removeStepRecursive(activeFlow.steps, step.id),
                            });
                          }}
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-full max-w-md relative">
                        <div className="absolute -right-14 top-3 flex flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveStep(idx, -1)}
                            className="rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-500 hover:text-zinc-200"
                            title="Move Up"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStep(idx, 1)}
                            className="rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-500 hover:text-zinc-200"
                            title="Move Down"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                        {renderRequestCard(step, String(idx + 1))}
                      </div>
                    )}

                    {/* Connector Arrow */}
                    <div className="flex h-7 flex-col items-center justify-center text-zinc-600">
                      <div className="h-4 w-0.5 bg-zinc-700" />
                      <div className="text-[10px] leading-none">▼</div>
                    </div>
                  </div>
                );
              })}

              {/* Add Node Toolbar */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = makeDefaultStep(activeFlow.steps.length + 1);
                    updateFlow({ steps: [...activeFlow.steps, next] });
                    setSelectedStepId(next.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-zinc-700 bg-zinc-900/70 px-3 py-2 font-medium text-zinc-200 hover:border-indigo-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Request
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = makeParallelStep();
                    updateFlow({ steps: [...activeFlow.steps, next] });
                    setSelectedStepId(next.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-sky-500/40 bg-sky-950/20 px-3 py-2 font-medium text-sky-300 hover:border-sky-400"
                >
                  <GitFork className="h-3.5 w-3.5" />
                  Parallel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = makeLoopStep();
                    updateFlow({ steps: [...activeFlow.steps, next] });
                    setSelectedStepId(next.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-amber-500/40 bg-amber-950/20 px-3 py-2 font-medium text-amber-300 hover:border-amber-400"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  Loop
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = makeDelayStep();
                    updateFlow({ steps: [...activeFlow.steps, next] });
                    setSelectedStepId(next.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-violet-500/40 bg-violet-950/20 px-3 py-2 font-medium text-violet-300 hover:border-violet-400"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Delay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = makeConditionStep();
                    updateFlow({ steps: [...activeFlow.steps, next] });
                    setSelectedStepId(next.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-emerald-500/40 bg-emerald-950/20 px-3 py-2 font-medium text-emerald-300 hover:border-emerald-400"
                >
                  <Split className="h-3.5 w-3.5" />
                  If / Else
                </button>

                {savedRequests.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const found = savedRequests.find((r) => r.id === e.target.value);
                      if (!found) return;
                      const step: FlowStep = {
                        id: crypto.randomUUID(),
                        kind: 'request',
                        name: found.name,
                        stopOnError: true,
                        extractions: [],
                        request: structuredClone(found),
                      };
                      updateFlow({ steps: [...activeFlow.steps, step] });
                      setSelectedStepId(step.id);
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-300 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">+ From Collection...</option>
                    {savedRequests.map((r) => (
                      <option key={r.id} value={r.id}>
                        [{r.method}] {r.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Right Panel: Step Inspector */}
      <div className="flex w-80 max-w-[40vw] min-w-0 shrink-0 flex-col overflow-hidden bg-zinc-950 xl:w-96">
        {!activeStep ? (
          <div className="flex flex-1 items-center justify-center text-zinc-500">
            Select a step node on the flowchart to configure it.
          </div>
        ) : activeStep.kind === 'loop' ? (
          <div className="flex flex-col gap-4 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Repeat className="h-4 w-4" />
              <span>Loop Configuration</span>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Repeat Count (1–100)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={activeStep.loopCount ?? 3}
                onChange={(e) =>
                  updateStep(activeStep.id, { loopCount: Number(e.target.value) || 1 })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">
                Or Iterate Over Extracted JSON Array Variable (optional)
              </span>
              <input
                type="text"
                value={activeStep.loopOverVar ?? ''}
                onChange={(e) =>
                  updateStep(activeStep.id, { loopOverVar: e.target.value })
                }
                placeholder="e.g. userIds (exposes {{$loopItem}} & {{$loopIndex}})"
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </label>
            <p className="text-[11px] text-zinc-500">
              Inside loop child steps, use <code className="text-zinc-300">{'{{$loopIndex}}'}</code>{' '}
              (0-based), <code className="text-zinc-300">{'{{$loopIteration}}'}</code> (1-based),
              or <code className="text-zinc-300">{'{{$loopItem}}'}</code>.
            </p>
          </div>
        ) : activeStep.kind === 'delay' ? (
          <div className="flex flex-col gap-4 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-violet-300">
              <Clock className="h-4 w-4" />
              <span>Delay Step</span>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Wait Duration (ms, max 30,000)</span>
              <input
                type="number"
                min={0}
                max={30000}
                value={activeStep.delayMs ?? 1000}
                onChange={(e) =>
                  updateStep(activeStep.id, {
                    delayMs: Number(e.target.value) || 0,
                    name: `Wait ${Number(e.target.value) || 0}ms`,
                  })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </label>
          </div>
        ) : activeStep.kind === 'condition' ? (
          <div className="flex flex-col gap-4 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
              <Split className="h-4 w-4" />
              <span>If / Else Condition</span>
            </div>
            <label className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 text-zinc-400">
                Condition Expression
                <InfoHint
                  title="Condition Expression Syntax"
                  description="Compare extracted or environment variables. Empty/false/0 evaluates to false; any non-empty truthy value evaluates to true."
                  example={'{{status}} == 200\n{{user.role}} != "guest"\n{{items.length}} > 0'}
                />
              </span>
              <input
                type="text"
                value={activeStep.conditionExpr ?? ''}
                onChange={(e) =>
                  updateStep(activeStep.id, { conditionExpr: e.target.value })
                }
                placeholder='{{createdEmail}} != "" or {{status}} == 200'
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </label>
            <p className="text-[11px] text-zinc-500">
              Supports <code className="text-zinc-300">==</code>,{' '}
              <code className="text-zinc-300">!=</code>,{' '}
              <code className="text-zinc-300">&gt;</code>,{' '}
              <code className="text-zinc-300">&lt;</code>,{' '}
              <code className="text-zinc-300">&gt;=</code>,{' '}
              <code className="text-zinc-300">&lt;=</code>, or truthy variable checks like{' '}
              <code className="text-zinc-300">{'{{userId}}'}</code>.
            </p>
          </div>
        ) : activeStep.kind === 'parallel' ? (
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
              <GitFork className="h-4 w-4" />
              <span>Parallel Group</span>
            </div>
            <p className="text-zinc-400">
              All branches inside this group execute concurrently with{' '}
              <code className="text-zinc-200">Promise.all</code>. Click any branch card on the
              flowchart to edit its URL, body, or extracted variables.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1 border-b border-zinc-800 px-3">
              {(
                [
                  ['request', 'Request'],
                  ['extract', `Extract (${activeStep.extractions.length})`],
                  ['output', `Output${stepResult ? ' •' : ''}`],
                  ['vars', `Live Vars (${Object.keys(liveExtractedVars).length})`],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setInspectorTab(k)}
                  className={`border-b-2 px-3 py-2.5 font-medium ${
                    inspectorTab === k
                      ? 'border-indigo-500 text-zinc-100'
                      : 'border-transparent text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {inspectorTab === 'request' && (
                <div className="flex flex-col gap-3">
                  <input
                    type="text"
                    value={activeStep.name}
                    onChange={(e) => updateStep(activeStep.id, { name: e.target.value })}
                    placeholder="Step Name"
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-semibold text-zinc-100"
                  />

                  <div className="flex gap-2">
                    <select
                      value={activeStep.request.method}
                      onChange={(e) =>
                        updateStep(activeStep.id, {
                          request: {
                            ...activeStep.request,
                            method: e.target.value as HttpMethod,
                          },
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono font-bold text-zinc-100"
                    >
                      {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={activeStep.request.url}
                      onChange={(e) =>
                        updateStep(activeStep.id, {
                          request: { ...activeStep.request, url: e.target.value },
                        })
                      }
                      placeholder="https://api.example.com/items/{{id}}"
                      className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                    />
                  </div>

                  <div className="flex gap-2 text-[11px]">
                    {(['body', 'params', 'headers', 'auth', 'tests'] as const).map((rt) => (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => setReqTab(rt)}
                        className={`rounded px-2.5 py-1 font-medium uppercase ${
                          reqTab === rt
                            ? 'bg-zinc-800 text-zinc-100'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        {rt}
                      </button>
                    ))}
                  </div>

                  {reqTab === 'auth' && (
                    <div className="flex flex-col gap-2">
                      <select
                        value={activeStep.request.auth.type}
                        onChange={(e) =>
                          updateStep(activeStep.id, {
                            request: {
                              ...activeStep.request,
                              auth: {
                                ...activeStep.request.auth,
                                type: e.target.value as HttpRequestItem['auth']['type'],
                              },
                            },
                          })
                        }
                        className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
                      >
                        <option value="none">No Auth</option>
                        <option value="bearer">Bearer Token</option>
                        <option value="apikey">API Key</option>
                      </select>
                      {activeStep.request.auth.type === 'bearer' && (
                        <input
                          type="text"
                          value={activeStep.request.auth.bearerToken ?? ''}
                          onChange={(e) =>
                            updateStep(activeStep.id, {
                              request: {
                                ...activeStep.request,
                                auth: {
                                  ...activeStep.request.auth,
                                  bearerToken: e.target.value,
                                },
                              },
                            })
                          }
                          placeholder="{{token}}"
                          className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                        />
                      )}
                    </div>
                  )}

                  {reqTab === 'params' && (
                    <KeyValueEditor
                      items={activeStep.request.params}
                      onChange={(params) =>
                        updateStep(activeStep.id, {
                          request: { ...activeStep.request, params },
                        })
                      }
                    />
                  )}
                  {reqTab === 'headers' && (
                    <KeyValueEditor
                      items={activeStep.request.headers}
                      onChange={(headers) =>
                        updateStep(activeStep.id, {
                          request: { ...activeStep.request, headers },
                        })
                      }
                    />
                  )}
                  {reqTab === 'body' && (
                    <CodeEditor
                      rows={8}
                      ariaLabel="Flow step JSON body"
                      language="json"
                      availableVars={liveExtractedVars}
                      value={activeStep.request.body.raw ?? ''}
                      onChange={(raw) =>
                        updateStep(activeStep.id, {
                          request: {
                            ...activeStep.request,
                            body: { mode: 'json', raw },
                          },
                        })
                      }
                      placeholder='{\n  "id": "{{userId}}"\n}'
                    />
                  )}
                  {reqTab === 'tests' && (
                    <CodeEditor
                      rows={7}
                      ariaLabel="Flow step tests"
                      value={activeStep.request.postResponseScript ?? ''}
                      onChange={(postResponseScript) =>
                        updateStep(activeStep.id, {
                          request: {
                            ...activeStep.request,
                            postResponseScript,
                          },
                        })
                      }
                      placeholder='pm.test("OK", () => pm.expect(pm.response.code).to.equal(200));'
                      className="text-amber-200"
                    />
                  )}

                  <ToggleSettingRow
                    label="Stop flow if this step fails"
                    checked={activeStep.stopOnError !== false}
                    onChange={(next) =>
                      updateStep(activeStep.id, { stopOnError: next })
                    }
                  />
                </div>
              )}

              {inspectorTab === 'extract' && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-zinc-400">
                      Extract values from this step&apos;s response so later steps can reference{' '}
                      <code className="text-indigo-300">{'{{varName}}'}</code>.
                    </p>
                    <InfoHint
                      title="Response Extraction Paths"
                      description="Use dot/bracket paths for JSON body, lowercase header names for headers, or 'status' for HTTP status code."
                      example={'body: data.items[0].id\nheader: x-request-id\nstatus: status'}
                    />
                  </div>
                  {activeStep.extractions.map((ex) => (
                    <div
                      key={ex.id}
                      className="flex items-center gap-1.5 rounded border border-zinc-800 bg-zinc-900/50 p-2"
                    >
                      <input
                        type="text"
                        value={ex.varName}
                        placeholder="userId"
                        onChange={(e) =>
                          updateStep(activeStep.id, {
                            extractions: activeStep.extractions.map((x) =>
                              x.id === ex.id ? { ...x, varName: e.target.value } : x
                            ),
                          })
                        }
                        className="w-24 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                      />
                      <select
                        value={ex.source}
                        onChange={(e) =>
                          updateStep(activeStep.id, {
                            extractions: activeStep.extractions.map((x) =>
                              x.id === ex.id
                                ? { ...x, source: e.target.value as FlowExtraction['source'] }
                                : x
                            ),
                          })
                        }
                        className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-zinc-200"
                      >
                        <option value="body">JSON Body</option>
                        <option value="header">Header</option>
                        <option value="status">Status</option>
                      </select>
                      <input
                        type="text"
                        value={ex.path}
                        placeholder="data.id"
                        onChange={(e) =>
                          updateStep(activeStep.id, {
                            extractions: activeStep.extractions.map((x) =>
                              x.id === ex.id ? { ...x, path: e.target.value } : x
                            ),
                          })
                        }
                        className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateStep(activeStep.id, {
                            extractions: activeStep.extractions.filter(
                              (x) => x.id !== ex.id
                            ),
                          })
                        }
                        className="p-1 text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateStep(activeStep.id, {
                        extractions: [
                          ...activeStep.extractions,
                          {
                            id: crypto.randomUUID(),
                            varName: '',
                            source: 'body',
                            path: '',
                          },
                        ],
                      })
                    }
                    className="inline-flex w-fit items-center gap-1 rounded border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Extraction
                  </button>
                </div>
              )}

              {inspectorTab === 'output' && (
                <div className="flex flex-col gap-3">
                  {!stepResult ? (
                    <div className="py-8 text-center text-zinc-500">
                      Run the flow to inspect this step&apos;s output.
                    </div>
                  ) : (
                    <>
                      <div className="truncate font-mono text-[11px] text-zinc-300" title={stepResult.resolvedUrl}>
                        {stepResult.method} {stepResult.resolvedUrl}
                      </div>
                      {Object.keys(stepResult.extractedVars).length > 0 && (
                        <div className="rounded border border-indigo-500/30 bg-indigo-500/10 p-2 font-mono text-[11px] text-indigo-200">
                          Extracted: {JSON.stringify(stepResult.extractedVars)}
                        </div>
                      )}
                      <div className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded border border-zinc-800">
                        <ResponseViewer
                          isSending={false}
                          response={
                            stepResult.response ?? {
                              ok: stepResult.ok,
                              status: stepResult.status,
                              statusText: stepResult.ok ? 'OK' : 'Error',
                              durationMs: stepResult.durationMs,
                              sizeBytes: stepResult.responseBody.length,
                              headers: {},
                              requestHeaders: {},
                              cookies: [],
                              body: stepResult.responseBody,
                              contentType: stepResult.responseBody.trim().startsWith('{') ||
                                stepResult.responseBody.trim().startsWith('[')
                                ? 'application/json'
                                : 'text/plain',
                              resolvedUrl: stepResult.resolvedUrl,
                              testResults: stepResult.tests,
                              error: stepResult.error,
                            }
                          }
                        />
                      </div>
                    </>
                  )}
                </div>
              )}

              {inspectorTab === 'vars' && (
                <div className="flex flex-col gap-3">
                  <p className="text-[11px] text-zinc-400">
                    Variables extracted in real time as flow steps complete. Reference them in later steps with{' '}
                    <code className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-200">{'{{varName}}'}</code>.
                  </p>
                  {Object.keys(liveExtractedVars).length === 0 ? (
                    <div className="rounded border border-zinc-800 bg-zinc-900/40 p-4 text-center text-zinc-500">
                      No variables extracted yet. Run the flow to see live values.
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded border border-zinc-800">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-zinc-800 bg-zinc-900/70 text-zinc-400">
                          <tr>
                            <th className="px-2.5 py-1.5">Variable</th>
                            <th className="px-2.5 py-1.5">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/70">
                          {Object.entries(liveExtractedVars).map(([k, v]) => (
                            <tr key={k} className="hover:bg-zinc-900/40">
                              <td className="px-2.5 py-1.5 font-mono text-indigo-300">
                                {`{{${k}}}`}
                              </td>
                              <td className="break-all px-2.5 py-1.5 font-mono text-zinc-200">
                                {v}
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
          </>
        )}
      </div>

      {confirmDeleteId && (
        <ConfirmDialog
          title="Delete Flow"
          message="Delete this API flow from the project?"
          onCancel={() => setConfirmDeleteId(null)}
          onConfirm={async () => {
            const next = flows.filter((f) => f.id !== confirmDeleteId);
            setFlows(next);
            if (selectedFlowId === confirmDeleteId) {
              setSelectedFlowId(next[0]?.id ?? null);
              setSelectedStepId(next[0]?.steps[0]?.id ?? null);
            }
            await api.saveFlows(project.folderPath, next);
            setConfirmDeleteId(null);
            notify('Flow deleted', 'info');
          }}
        />
      )}
    </div>
  );
}
