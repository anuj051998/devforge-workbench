import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Folder,
  FolderInput,
  FolderPlus,
  Gauge,
  GitCompare,
  Globe,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  KeyValuePair,
  LoadTestResult,
  McpFolderEnvs,
  McpLogEntry,
  McpServerProfile,
  McpSessionInfo,
  McpToolInfo,
  ProjectData,
} from '../../../shared/types';
import { api } from '../../api';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import {
  buildUnifiedDiff,
  computeJsonDiffEntries,
  DiffViewer,
} from '../../components/shared/DiffViewer';
import { ScopedEnvManager } from '../../components/shared/ScopedEnvManager';
import { LoadingSpinner } from '../../components/shared/LoadingSpinner';
import { AppCollapsible, Checkbox, Input } from '../../components/shared/ui';
import { useAppContextMenu } from '../../components/ContextMenuProvider';
import { JsonHighlight } from '../../components/JsonHighlight';
import { KeyValueEditor } from '../../components/KeyValueEditor';
import { RichJsonViewer } from '../../components/RichJsonViewer';
import { SchemaForm } from '../../components/SchemaForm';
import { useToast } from '../../components/ToastProvider';
import { useRealtimeEvent } from '../../realtime';

function unwrapMcpPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.content) && obj.content.length === 1) {
    const first = obj.content[0] as Record<string, unknown> | undefined;
    if (first?.type === 'text' && typeof first.text === 'string') {
      try {
        return JSON.parse(first.text);
      } catch {
        return raw;
      }
    }
  }
  return raw;
}

function makeBlankProfile(index: number): McpServerProfile {
  return {
    id: crypto.randomUUID(),
    name: `MCP Server ${index}`,
    transport: 'stdio',
    command: 'npx',
    args: '-y @modelcontextprotocol/server-everything',
    cwd: '',
    env: [],
    url: 'http://localhost:3000/mcp',
    headers: [],
  };
}

function seedArgsFromSchema(schema?: Record<string, unknown>): string {
  if (!schema || typeof schema !== 'object') return '{}';
  const props = schema.properties as Record<string, Record<string, unknown>> | undefined;
  if (!props) return '{}';
  const out: Record<string, unknown> = {};
  for (const [k, def] of Object.entries(props)) {
    const t = def?.type;
    if (t === 'number' || t === 'integer') out[k] = 0;
    else if (t === 'boolean') out[k] = false;
    else if (t === 'array') out[k] = [];
    else if (t === 'object') out[k] = {};
    else out[k] = '';
  }
  return JSON.stringify(out, null, 2);
}

export function McpPage({
  folderPath,
}: {
  folderPath: string;
  project?: ProjectData;
  onSelectEnvironment?: (envId: string | null) => void;
}) {
  const [profiles, setProfiles] = useState<McpServerProfile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [session, setSession] = useState<McpSessionInfo | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const [builtinMcpRunning, setBuiltinMcpRunning] = useState(false);
  const [builtinMcpBusy, setBuiltinMcpBusy] = useState(false);

  const [tab, setTab] = useState<'tools' | 'resources' | 'prompts' | 'logs'>('tools');
  const [serverFilter, setServerFilter] = useState('');
  const [toolFilter, setToolFilter] = useState('');
  const [resourceFilter, setResourceFilter] = useState('');
  const [promptFilter, setPromptFilter] = useState('');
  const [logFilter, setLogFilter] = useState('');
  const [logLevel, setLogLevel] = useState<'all' | 'stderr' | 'rpc' | 'info' | 'error'>('all');
  const [argsMode, setArgsMode] = useState<'form' | 'raw'>('form');
  const [selectedTool, setSelectedTool] = useState<McpToolInfo | null>(null);
  const [toolArgsJson, setToolArgsJson] = useState('{}');
  const [toolResult, setToolResult] = useState<{ durationMs: number; result: unknown } | null>(null);
  const [runningTool, setRunningTool] = useState(false);

  const [resourceResult, setResourceResult] = useState<unknown>(null);
  const [promptArgsJson, setPromptArgsJson] = useState('{}');
  const [promptResult, setPromptResult] = useState<unknown>(null);
  const [logs, setLogs] = useState<McpLogEntry[]>([]);

  // MCP Tool Load Test
  const [ltConcurrency, setLtConcurrency] = useState(5);
  const [ltCount, setLtCount] = useState(25);
  const [ltResult, setLtResult] = useState<LoadTestResult | null>(null);
  const [ltRunning, setLtRunning] = useState(false);
  const [dummyStatus, setDummyStatus] = useState<{
    running: boolean;
    port: number;
    url: string;
  } | null>(null);
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [multiSelect, setMultiSelect] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moveTargetFolder, setMoveTargetFolder] = useState('');
  const [newFolderPath, setNewFolderPath] = useState('');
  const [folderEnvsList, setFolderEnvsList] = useState<McpFolderEnvs[]>([]);
  const [editingEnvFolder, setEditingEnvFolder] = useState<string | null>(null);
  const [pinnedBaseline, setPinnedBaseline] = useState<{
    serverName: string;
    toolName: string;
    durationMs: number;
    payload: unknown;
  } | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const { notify } = useToast();
  const { openCustomMenu } = useAppContextMenu();

  useEffect(() => {
    void fetch(`/api/mcp/folder-envs?folderPath=${encodeURIComponent(folderPath)}`)
      .then((r) => (r.ok ? r.json() : { folderEnvs: [] }))
      .then((d: { folderEnvs?: McpFolderEnvs[] }) => {
        if (Array.isArray(d.folderEnvs)) setFolderEnvsList(d.folderEnvs);
      })
      .catch(() => { });
  }, [folderPath]);

  const persistFolderEnvs = useCallback(
    async (next: McpFolderEnvs[]) => {
      setFolderEnvsList(next);
      try {
        await fetch('/api/mcp/folder-envs', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folderPath, folderEnvs: next }),
        });
      } catch {
        // ignore
      }
    },
    [folderPath]
  );

  const getFolderEnvMap = useCallback(
    (targetFolder?: string): Record<string, string> => {
      const map: Record<string, string> = {};
      const clean = (targetFolder ?? '').trim();
      if (!clean) return map;
      // Inherit from parent folders down to the exact folder
      const parts = clean.split('/').filter(Boolean);
      const prefixes = parts.map((_, idx) => parts.slice(0, idx + 1).join('/'));
      for (const prefix of prefixes) {
        const cfg = folderEnvsList.find((fe) => fe.folderPath === prefix);
        const activeEnv = cfg?.environments.find((e) => e.id === cfg.activeEnvironmentId);
        for (const v of activeEnv?.variables ?? []) {
          if (v.enabled && v.key.trim()) map[v.key.trim()] = v.value;
        }
      }
      return map;
    },
    [folderEnvsList]
  );

  const resolveMcpVars = useCallback(
    (text: string, profileEnv?: McpServerProfile['env'], targetFolder?: string): string => {
      const merged: Record<string, string> = { ...getFolderEnvMap(targetFolder) };
      for (const kv of profileEnv ?? []) {
        if (kv.enabled && kv.key.trim()) merged[kv.key.trim()] = kv.value;
      }
      return text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k: string) => {
        const key = k.trim();
        return key in merged ? merged[key] : `{{${key}}}`;
      });
    },
    [getFolderEnvMap]
  );

  const createMcpFolder = useCallback(
    (rawPath: string) => {
      const clean = rawPath.trim().replace(/^\/+|\/+$/g, '');
      if (!clean) return;
      setCustomFolders((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
      if (!folderEnvsList.some((fe) => fe.folderPath === clean)) {
        void persistFolderEnvs([
          ...folderEnvsList,
          { folderPath: clean, environments: [], activeEnvironmentId: null },
        ]);
      }
      setNewFolderPath('');
      setShowNewFolderInput(false);
    },
    [folderEnvsList, persistFolderEnvs]
  );

  useEffect(() => {
    void api.getDummyMcpStatus().then(setDummyStatus).catch(() => { });
    void api.getBuiltinMcpStatus().then((s) => setBuiltinMcpRunning(s.running)).catch(() => { });
  }, []);

  useRealtimeEvent('mcp', (ev) => {
    if (!session || ev.sessionId !== session.sessionId) return;
    if (ev.phase === 'log' && ev.log) {
      setLogs((prev) => [...prev.slice(-299), ev.log!]);
    } else if (ev.phase === 'disconnected') {
      setSession(null);
      notify(`MCP server "${ev.serverName ?? ''}" disconnected`, 'info');
    }
  });

  useEffect(() => {
    api.getMcpProfiles(folderPath).then((res) => {
      if (res.profiles.length > 0) {
        setProfiles(res.profiles);
        setSelectedId(res.profiles[0].id);
      } else {
        const starter = makeBlankProfile(1);
        setProfiles([starter]);
        setSelectedId(starter.id);
      }
    });
  }, [folderPath]);

  const activeProfile = profiles.find((p) => p.id === selectedId) ?? null;

  const updateProfile = (patch: Partial<McpServerProfile>) => {
    if (!activeProfile) return;
    setProfiles((prev) =>
      prev.map((p) => (p.id === activeProfile.id ? { ...p, ...patch } : p))
    );
  };

  const saveAllProfiles = async () => {
    await api.saveMcpProfiles(folderPath, profiles);
    notify('MCP server profiles saved', 'success');
  };

  const handleConnect = async () => {
    if (!activeProfile) return;
    setConnecting(true);
    setError('');
    try {
      await saveAllProfiles();
      if (session) {
        await api.disconnectMcp(session.sessionId);
        setSession(null);
      }
      const fPath = activeProfile.folderPath;
      const resolvedProfile: McpServerProfile = {
        ...activeProfile,
        command: activeProfile.command ? resolveMcpVars(activeProfile.command, activeProfile.env, fPath) : undefined,
        args: activeProfile.args ? resolveMcpVars(activeProfile.args, activeProfile.env, fPath) : undefined,
        cwd: activeProfile.cwd ? resolveMcpVars(activeProfile.cwd, activeProfile.env, fPath) : undefined,
        url: activeProfile.url ? resolveMcpVars(activeProfile.url, activeProfile.env, fPath) : undefined,
        headers: (activeProfile.headers ?? []).map((h) => ({
          ...h,
          value: resolveMcpVars(h.value, activeProfile.env, fPath),
        })),
        env: (activeProfile.env ?? []).map((ev) => ({
          ...ev,
          value: resolveMcpVars(ev.value, activeProfile.env, fPath),
        })),
      };
      const res = await api.connectMcp(folderPath, resolvedProfile);
      setSession(res.session);
      setToolResult(null);
      setLtResult(null);
      if (res.session.tools.length > 0) {
        const firstTool = res.session.tools[0];
        setSelectedTool(firstTool);
        setToolArgsJson(
          activeProfile.savedToolArgs?.[firstTool.name] ??
          seedArgsFromSchema(firstTool.inputSchema)
        );
      } else {
        setSelectedTool(null);
      }
      const logRes = await api.getMcpLogs(res.session.sessionId);
      setLogs(logRes.logs);
      notify(`Connected to ${res.session.serverName}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect';
      setError(msg);
      notify(msg, 'error');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!session) return;
    await api.disconnectMcp(session.sessionId);
    setSession(null);
  };

  const handleRunTool = async () => {
    if (!session || !selectedTool) return;
    setRunningTool(true);
    setError('');
    try {
      // Remember params for this tool on the active profile
      if (activeProfile) {
        const updatedProfiles = profiles.map((p) =>
          p.id === activeProfile.id
            ? {
              ...p,
              savedToolArgs: {
                ...(p.savedToolArgs ?? {}),
                [selectedTool.name]: toolArgsJson,
              },
            }
            : p
        );
        setProfiles(updatedProfiles);
        void api.saveMcpProfiles(folderPath, updatedProfiles);
      }
      const resolvedArgs = resolveMcpVars(toolArgsJson, activeProfile?.env, activeProfile?.folderPath);
      const res = await api.callMcpTool(
        folderPath,
        session.sessionId,
        selectedTool.name,
        resolvedArgs
      );
      setToolResult(res);
      const logRes = await api.getMcpLogs(session.sessionId);
      setLogs(logRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tool call failed');
    } finally {
      setRunningTool(false);
    }
  };

  const handleLoadTestTool = async () => {
    if (!session || !selectedTool) return;
    setLtRunning(true);
    setError('');
    try {
      const res = await api.loadTestMcpTool({
        folderPath,
        sessionId: session.sessionId,
        toolName: selectedTool.name,
        argsJson: toolArgsJson,
        concurrency: ltConcurrency,
        totalRequests: ltCount,
      });
      setLtResult(res.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MCP load test failed');
    } finally {
      setLtRunning(false);
    }
  };

  return (
    <div className="flex h-full flex-1 overflow-hidden bg-zinc-950 text-xs">
      {/* Left Sidebar: Saved MCP Profiles */}
      <CollapsibleSidePanel title="MCP Servers" widthClass="w-72">
        <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2.5">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
            <Cpu className="h-4 w-4 text-indigo-400" />
            <span>MCP Servers</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setMultiSelect((v) => {
                  if (v) setSelectedIds([]);
                  return !v;
                });
              }}
              title="Toggle Multi-Select"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] ring-1 transition-colors ${
                multiSelect
                  ? 'bg-indigo-500/20 text-indigo-300 ring-indigo-500/50'
                  : 'bg-zinc-900 text-zinc-300 ring-zinc-800 hover:bg-zinc-800'
              }`}
            >
              <CheckSquare className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setShowNewFolderInput((v) => !v)}
              title="New Folder / Subfolder (use / for subfolders)"
              className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 ring-1 ring-zinc-800 hover:bg-zinc-800"
            >
              <FolderPlus className="h-3 w-3 text-amber-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                const p = makeBlankProfile(profiles.length + 1);
                setProfiles([...profiles, p]);
                setSelectedId(p.id);
              }}
              className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800"
            >
              <Plus className="h-3 w-3" />
              New
            </button>
          </div>
        </div>
        {showNewFolderInput && (
          <div className="flex items-center gap-1 border-b border-zinc-800 bg-zinc-900/40 px-2.5 py-2">
            <input
              type="text"
              value={newFolderPath}
              onChange={(e) => setNewFolderPath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newFolderPath.trim()) {
                  createMcpFolder(newFolderPath);
                }
              }}
              placeholder="Folder or Parent/Subfolder"
              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100"
            />
            <button
              type="button"
              onClick={() => createMcpFolder(newFolderPath)}
              className="rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
            >
              Add
            </button>
          </div>
        )}

        <div className="border-b border-zinc-800 p-2">
          <div className="flex flex-col gap-1.5 rounded-md border border-indigo-500/30 bg-indigo-500/5 p-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-indigo-300">DFW Built-in MCP</span>
              <span
                className={`font-mono text-[10px] ${builtinMcpRunning ? 'text-emerald-400' : 'text-zinc-400'
                  }`}
              >
                {builtinMcpRunning ? '/mcp RUNNING' : 'STOPPED'}
              </span>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={builtinMcpBusy || connecting}
                onClick={async () => {
                  setBuiltinMcpBusy(true);
                  setError('');
                  try {
                    if (builtinMcpRunning) {
                      const res = await api.stopBuiltinMcp();
                      setBuiltinMcpRunning(res.running);
                      if (
                        session &&
                        (session.serverName === 'DevForgeWorkbench Built-in MCP' ||
                          activeProfile?.url?.endsWith('/mcp'))
                      ) {
                        await api.disconnectMcp(session.sessionId).catch(() => { });
                        setSession(null);
                      }
                      notify('Built-in MCP server stopped', 'info');
                    } else {
                      const res = await api.startBuiltinMcp();
                      setBuiltinMcpRunning(res.running);
                      notify('Built-in MCP server started on /mcp', 'success');
                    }
                  } catch (err) {
                    const msg =
                      err instanceof Error ? err.message : 'Failed to toggle Built-in MCP';
                    setError(msg);
                    notify(msg, 'error');
                  } finally {
                    setBuiltinMcpBusy(false);
                  }
                }}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium disabled:opacity-50 ${builtinMcpRunning
                  ? 'border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                  : 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  }`}
                title={
                  builtinMcpRunning
                    ? 'Stop the built-in /mcp server to free resources'
                    : 'Start the built-in /mcp server on demand'
                }
              >
                {builtinMcpRunning ? (
                  <>
                    <Square className="h-3 w-3" /> Stop MCP
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" /> Start MCP
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={connecting || builtinMcpBusy}
                onClick={async () => {
                  setConnecting(true);
                  setError('');
                  try {
                    if (!builtinMcpRunning) {
                      const started = await api.startBuiltinMcp();
                      setBuiltinMcpRunning(started.running);
                    }
                    // Ensure MCP feature is enabled in global config if disabled
                    const { config: cfgRes } = await api.bootstrap();
                    if (cfgRes.settings?.features && cfgRes.settings.features.mcp === false) {
                      await api.saveConfig({
                        ...cfgRes,
                        settings: {
                          ...cfgRes.settings,
                          features: {
                            ...cfgRes.settings.features,
                            mcp: true,
                          },
                        },
                      });
                    }
                    const mcpUrl = `${window.location.origin}/mcp`;
                    let builtInProfile = profiles.find(
                      (p) =>
                        p.url === mcpUrl ||
                        p.name === 'DevForgeWorkbench Built-in MCP' ||
                        p.url?.endsWith('/mcp')
                    );
                    if (!builtInProfile) {
                      builtInProfile = {
                        id: crypto.randomUUID(),
                        name: 'DevForgeWorkbench Built-in MCP',
                        transport: 'http',
                        url: mcpUrl,
                        headers: [],
                      };
                      const next = [builtInProfile, ...profiles];
                      setProfiles(next);
                      await api.saveMcpProfiles(folderPath, next);
                    } else if (builtInProfile.url !== mcpUrl) {
                      builtInProfile = { ...builtInProfile, url: mcpUrl };
                      const next = profiles.map((p) =>
                        p.id === builtInProfile!.id ? builtInProfile! : p
                      );
                      setProfiles(next);
                      await api.saveMcpProfiles(folderPath, next);
                    }
                    setSelectedId(builtInProfile.id);
                    if (session) {
                      await api.disconnectMcp(session.sessionId);
                    }
                    const res = await api.connectMcp(folderPath, builtInProfile);
                    setSession(res.session);
                    setToolResult(null);
                    if (res.session.tools.length > 0) {
                      setSelectedTool(res.session.tools[0]);
                      setToolArgsJson(seedArgsFromSchema(res.session.tools[0].inputSchema));
                    }
                    const logRes = await api.getMcpLogs(res.session.sessionId);
                    setLogs(logRes.logs);
                    notify(`Connected to DevForgeWorkbench MCP (${res.session.tools.length} tools)!`, 'success');
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'DevForgeWorkbench MCP connection failed';
                    setError(msg);
                    notify(msg, 'error');
                  } finally {
                    setConnecting(false);
                  }
                }}
                className="flex-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                Connect DFW MCP
              </button>
              <button
                type="button"
                title="Start & connect built-in Dummy test server on :4312"
                onClick={async () => {
                  setConnecting(true);
                  setError('');
                  try {
                    const st = await api.startDummyMcp(4312);
                    setDummyStatus(st);
                    let demoProfile = profiles.find((p) => p.url === st.url);
                    if (!demoProfile) {
                      demoProfile = {
                        id: crypto.randomUUID(),
                        name: 'DevForgeWorkbench Dummy MCP',
                        transport: 'http',
                        url: st.url,
                        headers: [],
                      };
                      const next = [...profiles, demoProfile];
                      setProfiles(next);
                      await api.saveMcpProfiles(folderPath, next);
                    }
                    setSelectedId(demoProfile.id);
                    if (session) {
                      await api.disconnectMcp(session.sessionId);
                    }
                    const res = await api.connectMcp(folderPath, demoProfile);
                    setSession(res.session);
                    setToolResult(null);
                    if (res.session.tools.length > 0) {
                      setSelectedTool(res.session.tools[0]);
                      setToolArgsJson(seedArgsFromSchema(res.session.tools[0].inputSchema));
                    }
                    const logRes = await api.getMcpLogs(res.session.sessionId);
                    setLogs(logRes.logs);
                    notify('Started & connected to Dummy MCP!', 'success');
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Dummy MCP failed';
                    setError(msg);
                    notify(msg, 'error');
                  } finally {
                    setConnecting(false);
                  }
                }}
                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
              >
                Demo
              </button>
              {dummyStatus?.running && (
                <button
                  type="button"
                  onClick={async () => {
                    const st = await api.stopDummyMcp();
                    setDummyStatus(st);
                    notify('Stopped Dummy MCP server', 'info');
                  }}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  Stop
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="border-b border-zinc-800 p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={serverFilter}
              onChange={(e) => setServerFilter(e.target.value)}
              placeholder="Filter MCP servers..."
              className="w-full rounded border border-zinc-800 bg-zinc-900/60 py-1.5 pl-7 pr-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5">
          {(() => {
            const filtered = profiles.filter(
              (p) =>
                !serverFilter.trim() ||
                p.name.toLowerCase().includes(serverFilter.trim().toLowerCase()) ||
                (p.folderPath ?? '').toLowerCase().includes(serverFilter.trim().toLowerCase())
            );
            const allFolders = Array.from(
              new Set([
                ...customFolders,
                ...folderEnvsList.map((fe) => fe.folderPath.trim()).filter(Boolean),
                ...filtered.map((p) => (p.folderPath ?? '').trim()).filter(Boolean),
              ])
            ).sort();
            const rootServers = filtered.filter((p) => !(p.folderPath ?? '').trim());
            const toggleServerSelect = (id: string) => {
              setSelectedIds((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
              );
            };

            const renderServerRow = (p: McpServerProfile, indentPx = 0) => {
              const active = p.id === selectedId;
              const connected = session?.profileId === p.id;
              const isChecked = selectedIds.includes(p.id);
              return (
                <div
                  key={p.id}
                  style={{ marginLeft: indentPx }}
                  onContextMenu={(e) =>
                    openCustomMenu(e, [
                      {
                        title: `MCP Server: ${p.name}`,
                        items: [
                          {
                            id: 'mcp-srv-select',
                            label: 'Open / Edit',
                            onClick: () => {
                              setSelectedId(p.id);
                              setError('');
                            },
                          },
                          {
                            id: 'mcp-srv-dup',
                            label: 'Duplicate / Copy Server',
                            onClick: () => {
                              const copy: McpServerProfile = {
                                ...structuredClone(p),
                                id: crypto.randomUUID(),
                                name: `${p.name} Copy`,
                              };
                              const next = [...profiles, copy];
                              setProfiles(next);
                              setSelectedId(copy.id);
                              void api.saveMcpProfiles(folderPath, next);
                            },
                          },
                          ...allFolders.map((f) => ({
                            id: `mcp-srv-move-${f}`,
                            label: `Move to "${f}"`,
                            onClick: () => {
                              const next = profiles.map((x) =>
                                x.id === p.id ? { ...x, folderPath: f } : x
                              );
                              setProfiles(next);
                              void api.saveMcpProfiles(folderPath, next);
                            },
                          })),
                          ...(p.folderPath
                            ? [
                              {
                                id: 'mcp-srv-root',
                                label: 'Move to Root',
                                onClick: () => {
                                  const next = profiles.map((x) =>
                                    x.id === p.id ? { ...x, folderPath: undefined } : x
                                  );
                                  setProfiles(next);
                                  void api.saveMcpProfiles(folderPath, next);
                                },
                              },
                            ]
                            : []),
                          ...(profiles.length > 1
                            ? [
                              {
                                id: 'mcp-srv-del',
                                label: 'Delete Server',
                                danger: true,
                                onClick: () => {
                                  const next = profiles.filter((x) => x.id !== p.id);
                                  setProfiles(next);
                                  if (selectedId === p.id) setSelectedId(next[0]?.id ?? null);
                                  void api.saveMcpProfiles(folderPath, next);
                                },
                              },
                            ]
                            : []),
                        ],
                      },
                    ])
                  }
                  className={`group mb-1 flex items-center justify-between rounded px-2 py-1.5 ${
                    isChecked
                      ? 'bg-indigo-500/20 text-zinc-100 ring-1 ring-indigo-500/50'
                      : active
                        ? 'bg-indigo-500/15 text-zinc-100 ring-1 ring-indigo-500/40'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      if (multiSelect || e.ctrlKey || e.metaKey) {
                        if (!multiSelect) setMultiSelect(true);
                        toggleServerSelect(p.id);
                        return;
                      }
                      setSelectedId(p.id);
                      setError('');
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {multiSelect && (
                      <span className="shrink-0 text-indigo-400">
                        {isChecked ? (
                          <CheckSquare className="h-3.5 w-3.5" />
                        ) : (
                          <Square className="h-3.5 w-3.5 text-zinc-500" />
                        )}
                      </span>
                    )}
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${connected ? 'bg-emerald-400' : 'bg-zinc-600'
                        }`}
                    />
                    <span className="truncate font-medium">{p.name}</span>
                    <span className="ml-auto rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
                      {p.transport}
                    </span>
                  </button>
                  {!multiSelect && (
                    <button
                      type="button"
                      title="Duplicate Server"
                      onClick={() => {
                        const copy: McpServerProfile = {
                          ...structuredClone(p),
                          id: crypto.randomUUID(),
                          name: `${p.name} Copy`,
                        };
                        const next = [...profiles, copy];
                        setProfiles(next);
                        setSelectedId(copy.id);
                        void api.saveMcpProfiles(folderPath, next);
                      }}
                      className="ml-1 hidden rounded p-0.5 text-zinc-500 hover:text-indigo-400 group-hover:block"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  )}
                  {!multiSelect && profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = profiles.filter((x) => x.id !== p.id);
                        setProfiles(next);
                        if (selectedId === p.id) setSelectedId(next[0]?.id ?? null);
                        api.saveMcpProfiles(folderPath, next);
                      }}
                      className="ml-1 hidden rounded p-0.5 text-zinc-500 hover:text-rose-400 group-hover:block"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            };

            return (
              <>
                {multiSelect && (
                  <div className="mb-2 space-y-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2 text-[11px]">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedIds(
                            selectedIds.length === filtered.length
                              ? []
                              : filtered.map((p) => p.id)
                          )
                        }
                        className="font-medium text-indigo-300 hover:underline"
                      >
                        {selectedIds.length === filtered.length ? 'Clear All' : 'Select All'}
                      </button>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {selectedIds.length} selected
                      </span>
                    </div>
                    {selectedIds.length > 0 && (
                      <>
                        <div className="flex items-center gap-1">
                          <select
                            aria-label="Move servers to folder"
                            value={moveTargetFolder}
                            onChange={(e) => setMoveTargetFolder(e.target.value)}
                            className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                          >
                            <option value="">Root (No Folder)</option>
                            {allFolders.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const next = profiles.map((p) =>
                                selectedIds.includes(p.id)
                                  ? { ...p, folderPath: moveTargetFolder || undefined }
                                  : p
                              );
                              setProfiles(next);
                              void api.saveMcpProfiles(folderPath, next);
                              notify(`Moved ${selectedIds.length} server(s)`, 'success');
                            }}
                            className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                          >
                            <FolderInput className="h-3 w-3" />
                            Move
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const copies = profiles
                                .filter((p) => selectedIds.includes(p.id))
                                .map((p) => ({
                                  ...structuredClone(p),
                                  id: crypto.randomUUID(),
                                  name: `${p.name} Copy`,
                                }));
                              const next = [...profiles, ...copies];
                              setProfiles(next);
                              void api.saveMcpProfiles(folderPath, next);
                              notify(`Copied ${copies.length} server(s)`, 'success');
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                          >
                            <Copy className="h-3 w-3" />
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const remaining = profiles.filter((p) => !selectedIds.includes(p.id));
                              const next = remaining.length > 0 ? remaining : [makeBlankProfile(1)];
                              setProfiles(next);
                              if (!next.some((p) => p.id === selectedId)) {
                                setSelectedId(next[0]?.id ?? null);
                              }
                              setSelectedIds([]);
                              void api.saveMcpProfiles(folderPath, next);
                              notify('Deleted selected server(s)', 'info');
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/25"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
                {allFolders.map((folder) => {
                  const depth = folder.split('/').filter(Boolean).length - 1;
                  const collapsed = Boolean(collapsedFolders[folder]);
                  const members = filtered.filter((p) => (p.folderPath ?? '').trim() === folder);
                  const displayName = folder.split('/').filter(Boolean).pop() ?? folder;
                  return (
                    <div key={folder} className="mb-1">
                      <div
                        style={{ paddingLeft: depth * 12 + 6 }}
                        onContextMenu={(e) =>
                          openCustomMenu(e, [
                            {
                              title: `Folder: ${folder}`,
                              items: [
                                {
                                  id: 'mcp-fld-env',
                                  label: 'Folder Environments',
                                  onClick: () => setEditingEnvFolder(folder),
                                },
                                {
                                  id: 'mcp-fld-sub',
                                  label: 'New Subfolder',
                                  onClick: () => {
                                    setNewFolderPath(`${folder}/`);
                                    setShowNewFolderInput(true);
                                  },
                                },
                                {
                                  id: 'mcp-fld-add-srv',
                                  label: 'New Server Here',
                                  onClick: () => {
                                    const blank = {
                                      ...makeBlankProfile(profiles.length + 1),
                                      folderPath: folder,
                                    };
                                    const next = [...profiles, blank];
                                    setProfiles(next);
                                    setSelectedId(blank.id);
                                    void api.saveMcpProfiles(folderPath, next);
                                  },
                                },
                                {
                                  id: 'mcp-fld-del',
                                  label: 'Delete Folder',
                                  danger: true,
                                  onClick: () => {
                                    const updatedProfiles = profiles.map((p) =>
                                      (p.folderPath ?? '').trim() === folder ||
                                        (p.folderPath ?? '').trim().startsWith(`${folder}/`)
                                        ? { ...p, folderPath: undefined }
                                        : p
                                    );
                                    setProfiles(updatedProfiles);
                                    void api.saveMcpProfiles(folderPath, updatedProfiles);
                                    setCustomFolders((prev) =>
                                      prev.filter((f) => f !== folder && !f.startsWith(`${folder}/`))
                                    );
                                    void persistFolderEnvs(
                                      folderEnvsList.filter(
                                        (fe) =>
                                          fe.folderPath !== folder &&
                                          !fe.folderPath.startsWith(`${folder}/`)
                                      )
                                    );
                                  },
                                },
                              ],
                            },
                          ])
                        }
                        className="group flex items-center justify-between rounded py-1 pr-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-900"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }))
                          }
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          {collapsed ? (
                            <ChevronRight className="h-3 w-3 shrink-0 text-zinc-500" />
                          ) : (
                            <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" />
                          )}
                          <Folder className="h-3 w-3 shrink-0 text-amber-400" />
                          <span className="truncate">{displayName}</span>
                          <span className="text-[10px] text-zinc-500">({members.length})</span>
                        </button>
                        <button
                          type="button"
                          title={`Manage Environments for ${folder}`}
                          onClick={() => setEditingEnvFolder(folder)}
                          className="hidden rounded p-0.5 text-zinc-500 hover:text-emerald-300 group-hover:block"
                        >
                          <Globe className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title={`Add Subfolder inside ${folder}`}
                          onClick={() => {
                            setNewFolderPath(`${folder}/`);
                            setShowNewFolderInput(true);
                          }}
                          className="hidden rounded p-0.5 text-zinc-500 hover:text-amber-300 group-hover:block"
                        >
                          <FolderPlus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title={`Delete Folder ${folder}`}
                          onClick={() => {
                            const updatedProfiles = profiles.map((p) =>
                              (p.folderPath ?? '').trim() === folder ||
                                (p.folderPath ?? '').trim().startsWith(`${folder}/`)
                                ? { ...p, folderPath: undefined }
                                : p
                            );
                            setProfiles(updatedProfiles);
                            void api.saveMcpProfiles(folderPath, updatedProfiles);
                            setCustomFolders((prev) =>
                              prev.filter((f) => f !== folder && !f.startsWith(`${folder}/`))
                            );
                            void persistFolderEnvs(
                              folderEnvsList.filter(
                                (fe) =>
                                  fe.folderPath !== folder &&
                                  !fe.folderPath.startsWith(`${folder}/`)
                              )
                            );
                          }}
                          className="hidden rounded p-0.5 text-zinc-500 hover:text-rose-400 group-hover:block"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      {!collapsed && members.map((p) => renderServerRow(p, depth * 12 + 12))}
                    </div>
                  );
                })}
                {rootServers.map((p) => renderServerRow(p, 0))}
              </>
            );
          })()}
        </div>
      </CollapsibleSidePanel>

      {/* Main MCP Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {activeProfile && (
          <div className="border-b border-zinc-800 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={activeProfile.name}
                onChange={(e) => updateProfile({ name: e.target.value })}
                className="w-48 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-semibold text-zinc-100 focus:border-indigo-500 focus:outline-none"
                placeholder="Server Name"
              />
              <select
                value={activeProfile.transport}
                onChange={(e) =>
                  updateProfile({ transport: e.target.value as 'stdio' | 'http' })
                }
                className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="stdio">Stdio (Local Process)</option>
                <option value="http">Streamable HTTP / SSE</option>
              </select>

              <input
                type="text"
                list="mcp-folder-options"
                value={activeProfile.folderPath ?? ''}
                onChange={(e) => updateProfile({ folderPath: e.target.value })}
                placeholder="Folder (e.g. Prod/Auth)"
                title="Assign folder or subfolder (separate with /)"
                className="w-40 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-200 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <datalist id="mcp-folder-options">
                {Array.from(
                  new Set([
                    ...customFolders,
                    ...profiles.map((p) => (p.folderPath ?? '').trim()).filter(Boolean),
                  ])
                ).map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>

              {/* Folder-Specific Environment Selector & Manager */}
              {(() => {
                const targetFolder = (activeProfile.folderPath ?? '').trim();
                const cfg = targetFolder
                  ? folderEnvsList.find((fe) => fe.folderPath === targetFolder)
                  : undefined;
                if (!targetFolder) {
                  return (
                    <span className="rounded border border-zinc-800/70 bg-zinc-900/40 px-2 py-1 text-[11px] text-zinc-500">
                      Assign folder for Folder Envs
                    </span>
                  );
                }
                return (
                  <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300">
                    <Globe className="h-3 w-3 text-emerald-400" />
                    <select
                      aria-label={`Environment for ${targetFolder}`}
                      value={cfg?.activeEnvironmentId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        const exists = folderEnvsList.some((fe) => fe.folderPath === targetFolder);
                        const next = exists
                          ? folderEnvsList.map((fe) =>
                            fe.folderPath === targetFolder
                              ? { ...fe, activeEnvironmentId: val }
                              : fe
                          )
                          : [
                            ...folderEnvsList,
                            { folderPath: targetFolder, environments: [], activeEnvironmentId: val },
                          ];
                        void persistFolderEnvs(next);
                      }}
                      className="bg-transparent text-zinc-200 focus:outline-none"
                    >
                      <option value="" className="bg-zinc-900">
                        {targetFolder}: No Env
                      </option>
                      {(cfg?.environments ?? []).map((env) => (
                        <option key={env.id} value={env.id} className="bg-zinc-900">
                          {targetFolder} / {env.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setEditingEnvFolder(targetFolder)}
                      className="ml-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-zinc-800"
                    >
                      Envs
                    </button>
                  </div>
                );
              })()}

              <button
                type="button"
                onClick={saveAllProfiles}
                className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>

              {!session || session.profileId !== activeProfile.id ? (
                <button
                  type="button"
                  disabled={connecting}
                  onClick={handleConnect}
                  className="ml-auto inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {connecting ? 'Connecting...' : 'Connect'}
                </button>
              ) : (
                <div className="ml-auto flex items-center gap-2">
                  <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] text-emerald-400">
                    Connected: {session.serverName} ({session.serverVersion})
                  </span>
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={handleConnect}
                    className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-zinc-200 hover:bg-zinc-700"
                    title="Restart MCP Server"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-1 rounded bg-rose-600/80 px-3 py-1.5 font-medium text-white hover:bg-rose-500"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    Disconnect
                  </button>
                </div>
              )}
            </div>

            {/* Transport Config */}
            {activeProfile.transport === 'stdio' ? (
              <div className="mt-3 grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={activeProfile.command ?? ''}
                  onChange={(e) => updateProfile({ command: e.target.value })}
                  placeholder="Command (e.g., node, python, npx)"
                  className="rounded border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={activeProfile.args ?? ''}
                  onChange={(e) => updateProfile({ args: e.target.value })}
                  placeholder="Args (e.g., dist/index.js --port 3000)"
                  className="rounded border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={activeProfile.cwd ?? ''}
                  onChange={(e) => updateProfile({ cwd: e.target.value })}
                  placeholder="Working Directory (optional)"
                  className="rounded border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
                <div className="col-span-3">
                  <AppCollapsible title={`Environment Variables (${activeProfile.env?.length ?? 0})`}>
                    <KeyValueEditor
                      items={activeProfile.env ?? []}
                      onChange={(env) => updateProfile({ env })}
                      keyPlaceholder="ENV_VAR"
                      valuePlaceholder="Value"
                      showSecretToggle
                    />
                  </AppCollapsible>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                <Input
                  mono
                  type="text"
                  value={activeProfile.url ?? ''}
                  onChange={(e) => updateProfile({ url: e.target.value })}
                  placeholder="https://10.0.0.5:3000/mcp or http://localhost:3000/sse"
                />
                <Checkbox
                  label="Verify SSL certificates (disabled by default for VM IPs & self-signed certs)"
                  checked={activeProfile.validateSsl === true}
                  onCheckedChange={(checked) => updateProfile({ validateSsl: checked === true })}
                />
                <AppCollapsible title={`HTTP Headers (${activeProfile.headers?.length ?? 0})`}>
                  <KeyValueEditor
                    items={activeProfile.headers ?? []}
                    onChange={(headers) => updateProfile({ headers })}
                    keyPlaceholder="Header"
                    valuePlaceholder="Value"
                  />
                </AppCollapsible>
              </div>
            )}

            {error && (
              <div className="mt-2 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-mono text-rose-300">
                {error}
              </div>
            )}
          </div>
        )}

        {/* Connected MCP Inspector */}
        {!session ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 text-zinc-500">
            <Terminal className="mb-1 h-7 w-7 text-zinc-700" />
            <p>Configure a Stdio or Streamable HTTP/SSE MCP server above and click Connect.</p>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-1 border-b border-zinc-800 px-3">
              {(
                [
                  ['tools', `Tools (${session.tools.length})`],
                  ['resources', `Resources (${session.resources.length})`],
                  ['prompts', `Prompts (${session.prompts.length})`],
                  ['logs', `Logs & Stderr (${logs.length})`],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={async () => {
                    setTab(k);
                    if (k === 'logs') {
                      const res = await api.getMcpLogs(session.sessionId);
                      setLogs(res.logs);
                    }
                  }}
                  className={`border-b-2 px-3 py-2 font-medium ${tab === k
                    ? 'border-indigo-500 text-zinc-100'
                    : 'border-transparent text-zinc-500 hover:text-zinc-300'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'tools' && (
              <div className="flex flex-1 overflow-hidden">
                {/* Tools List */}
                <div className="flex w-64 shrink-0 flex-col border-r border-zinc-800">
                  <div className="border-b border-zinc-800 p-2">
                    <input
                      type="text"
                      value={toolFilter}
                      onChange={(e) => setToolFilter(e.target.value)}
                      placeholder="Filter tools..."
                      className="w-full rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto p-2">
                    {session.tools.length === 0 ? (
                      <div className="p-3 text-zinc-500">No tools exposed.</div>
                    ) : (
                      session.tools
                        .filter(
                          (t) =>
                            !toolFilter.trim() ||
                            t.name.toLowerCase().includes(toolFilter.trim().toLowerCase()) ||
                            (t.description ?? '')
                              .toLowerCase()
                              .includes(toolFilter.trim().toLowerCase())
                        )
                        .map((t) => (
                          <button
                            key={t.name}
                            type="button"
                            onClick={() => {
                              setSelectedTool(t);
                              setToolArgsJson(
                                activeProfile?.savedToolArgs?.[t.name] ??
                                seedArgsFromSchema(t.inputSchema)
                              );
                              setToolResult(null);
                              setLtResult(null);
                            }}
                            className={`mb-1 w-full rounded px-2.5 py-2 text-left ${selectedTool?.name === t.name
                              ? 'bg-indigo-500/15 text-zinc-100 ring-1 ring-indigo-500/40'
                              : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                              }`}
                          >
                            <div className="font-mono font-semibold text-zinc-200">
                              {t.name}
                            </div>
                            {t.description && (
                              <div className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500">
                                {t.description}
                              </div>
                            )}
                          </button>
                        ))
                    )}
                  </div>
                </div>

                {/* Tool Runner & Load Tester */}
                <div className="flex flex-1 flex-col overflow-y-auto p-3">
                  {selectedTool ? (
                    <div className="flex flex-col gap-3">
                      <div>
                        <div className="font-mono text-sm font-semibold text-zinc-100">
                          {selectedTool.name}
                        </div>
                        {selectedTool.description && (
                          <p className="mt-0.5 text-zinc-400">
                            {selectedTool.description}
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-zinc-400">
                          <div className="flex items-center gap-2">
                            <span>Arguments</span>
                            <div className="inline-flex overflow-hidden rounded border border-zinc-800 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setArgsMode('form')}
                                className={`px-2 py-0.5 ${argsMode === 'form'
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-zinc-900 text-zinc-400'
                                  }`}
                              >
                                Form (Schema)
                              </button>
                              <button
                                type="button"
                                onClick={() => setArgsMode('raw')}
                                className={`px-2 py-0.5 ${argsMode === 'raw'
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-zinc-900 text-zinc-400'
                                  }`}
                              >
                                Raw JSON
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={runningTool}
                            onClick={handleRunTool}
                            className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            {runningTool ? 'Running...' : 'Run Tool'}
                          </button>
                        </div>
                        {argsMode === 'form' ? (
                          <SchemaForm
                            schema={selectedTool.inputSchema}
                            argsJson={toolArgsJson}
                            onChangeJson={setToolArgsJson}
                          />
                        ) : (
                          <textarea
                            rows={7}
                            value={toolArgsJson}
                            onChange={(e) => setToolArgsJson(e.target.value)}
                            className="w-full rounded border border-zinc-800 bg-zinc-900/70 p-2.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                          />
                        )}
                      </div>
                      {runningTool && (
                        <div className="mb-2">
                          <LoadingSpinner showTimer label={`Executing ${selectedTool.name}...`} />
                        </div>
                      )}


                      {!runningTool &&
                        /* Tool Load Test Strip */
                        <div className="flex flex-wrap items-center gap-2 rounded border border-zinc-800 bg-zinc-900/40 px-3 py-2">
                          <Gauge className="h-3.5 w-3.5 text-amber-400" />
                          <span className="font-medium text-zinc-300">Load Test Tool:</span>
                          <label className="flex items-center gap-1 text-zinc-400">
                            Concurrency
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={ltConcurrency}
                              onChange={(e) => setLtConcurrency(Number(e.target.value) || 1)}
                              className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-zinc-100"
                            />
                          </label>
                          <label className="flex items-center gap-1 text-zinc-400">
                            Calls
                            <input
                              type="number"
                              min={1}
                              max={5000}
                              value={ltCount}
                              onChange={(e) => setLtCount(Number(e.target.value) || 1)}
                              className="w-16 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-zinc-100"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={ltRunning}
                            onClick={handleLoadTestTool}
                            className="ml-auto rounded bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                          >
                            {ltRunning ? 'Testing...' : 'Run Load Test'}
                          </button>
                        </div>
                      }

                      {ltResult && !runningTool && (
                        <div className="rounded border border-zinc-800 bg-zinc-900/60 p-2.5 font-mono text-[11px] text-zinc-200">
                          {ltResult.succeeded}/{ltResult.totalRequests} OK ·{' '}
                          <span className="text-indigo-400">{ltResult.rps} calls/s</span> · avg{' '}
                          {ltResult.avgMs}ms · p95{' '}
                          <span className="text-amber-400">{ltResult.p95Ms}ms</span> · p99{' '}
                          <span className="text-rose-400">{ltResult.p99Ms}ms</span>
                        </div>
                      )}

                      {toolResult && !runningTool && !ltRunning && (
                        <div>
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-zinc-400">
                            <span>Result ({toolResult.durationMs} ms)</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPinnedBaseline({
                                    serverName: session.serverName,
                                    toolName: selectedTool.name,
                                    durationMs: toolResult.durationMs,
                                    payload: unwrapMcpPayload(toolResult.result),
                                  });
                                  notify(`Pinned "${selectedTool.name}" result as compare baseline`, 'success');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-zinc-800"
                              >
                                <Pin className="h-3 w-3" />
                                Pin Baseline
                              </button>
                              {pinnedBaseline && (
                                <button
                                  type="button"
                                  onClick={() => setShowCompare((v) => !v)}
                                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition ${showCompare
                                    ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300'
                                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                                    }`}
                                >
                                  <GitCompare className="h-3 w-3" />
                                  {showCompare ? 'Hide Compare' : `Compare vs ${pinnedBaseline.toolName}`}
                                </button>
                              )}
                            </div>
                          </div>

                          {showCompare && pinnedBaseline ? (() => {
                            const currentPayload = unwrapMcpPayload(toolResult.result);
                            const jsonDiffs = computeJsonDiffEntries(pinnedBaseline.payload, currentPayload);
                            const leftText =
                              typeof pinnedBaseline.payload === 'string'
                                ? pinnedBaseline.payload
                                : JSON.stringify(pinnedBaseline.payload ?? null, null, 2);
                            const rightText =
                              typeof currentPayload === 'string'
                                ? currentPayload
                                : JSON.stringify(currentPayload ?? null, null, 2);
                            const unifiedDiff = buildUnifiedDiff(
                              leftText,
                              rightText,
                              `${pinnedBaseline.toolName}-vs-${selectedTool.name}.json`
                            );
                            const deltaMs = toolResult.durationMs - pinnedBaseline.durationMs;
                            const changedCount = jsonDiffs.filter((d) => d.kind === 'changed').length;
                            const addedCount = jsonDiffs.filter((d) => d.kind === 'added').length;
                            const removedCount = jsonDiffs.filter((d) => d.kind === 'removed').length;

                            return (
                              <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-900/50 px-2.5 py-1.5 text-[11px]">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-amber-300">
                                      Baseline: {pinnedBaseline.serverName} / {pinnedBaseline.toolName} ({pinnedBaseline.durationMs} ms)
                                    </span>
                                    <span className="text-zinc-500">vs</span>
                                    <span className="font-semibold text-indigo-300">
                                      Current: {session.serverName} / {selectedTool.name} ({toolResult.durationMs} ms)
                                    </span>
                                    <span
                                      className={`font-mono ${deltaMs > 0 ? 'text-rose-400' : deltaMs < 0 ? 'text-emerald-400' : 'text-zinc-400'
                                        }`}
                                    >
                                      ({deltaMs >= 0 ? `+${deltaMs}` : deltaMs} ms)
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                    {unifiedDiff === '' ? (
                                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                                        Identical
                                      </span>
                                    ) : (
                                      <>
                                        {changedCount > 0 && (
                                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                                            ~{changedCount} changed
                                          </span>
                                        )}
                                        {addedCount > 0 && (
                                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                                            +{addedCount} added
                                          </span>
                                        )}
                                        {removedCount > 0 && (
                                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
                                            -{removedCount} removed
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>

                                {jsonDiffs.length > 0 && (
                                  <div className="max-h-40 overflow-auto rounded border border-zinc-800 bg-zinc-950/70 p-2 font-mono text-[11px]">
                                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                                      Exact Field Differences ({jsonDiffs.length})
                                    </div>
                                    <div className="space-y-1">
                                      {jsonDiffs.map((entry, idx) => (
                                        <div key={`${entry.path}-${idx}`} className="flex flex-wrap items-baseline gap-1.5">
                                          <span
                                            className={`rounded px-1 text-[10px] uppercase ${entry.kind === 'added'
                                              ? 'bg-emerald-500/15 text-emerald-300'
                                              : entry.kind === 'removed'
                                                ? 'bg-rose-500/15 text-rose-300'
                                                : 'bg-amber-500/15 text-amber-300'
                                              }`}
                                          >
                                            {entry.kind}
                                          </span>
                                          <span className="font-semibold text-zinc-200">{entry.path}</span>
                                          {entry.kind !== 'added' && (
                                            <span className="text-rose-300 line-through">
                                              {JSON.stringify(entry.before)}
                                            </span>
                                          )}
                                          {entry.kind === 'changed' && <span className="text-zinc-500">→</span>}
                                          {entry.kind !== 'removed' && (
                                            <span className="text-emerald-300">
                                              {JSON.stringify(entry.after)}
                                            </span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                <DiffViewer
                                  diffText={unifiedDiff}
                                  emptyMessage="No differences — payloads are identical."
                                />
                              </div>
                            );
                          })() : (
                            <RichJsonViewer
                              data={unwrapMcpPayload(toolResult.result)}
                              maxHeightClass="max-h-96"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-zinc-500">Select a tool to test.</div>
                  )}
                </div>
              </div>
            )}

            {tab === 'resources' && (
              <div className="flex flex-1 overflow-hidden">
                <div className="flex w-72 shrink-0 flex-col border-r border-zinc-800">
                  <div className="border-b border-zinc-800 p-2">
                    <input
                      type="text"
                      value={resourceFilter}
                      onChange={(e) => setResourceFilter(e.target.value)}
                      placeholder="Filter resources..."
                      className="w-full rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 text-xs text-zinc-200 placeholder:text-zinc-600"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto p-2">
                    {session.resources.length === 0 ? (
                      <div className="p-3 text-zinc-500">No resources exposed by this server.</div>
                    ) : (
                      session.resources
                        .filter(
                          (r) =>
                            !resourceFilter.trim() ||
                            r.name.toLowerCase().includes(resourceFilter.trim().toLowerCase()) ||
                            r.uri.toLowerCase().includes(resourceFilter.trim().toLowerCase())
                        )
                        .map((r) => (
                          <button
                            key={r.uri}
                            type="button"
                            onClick={async () => {
                              setError('');
                              try {
                                const res = await api.readMcpResource(session.sessionId, r.uri);
                                setResourceResult(res.result);
                              } catch (err) {
                                const msg = err instanceof Error ? err.message : 'Failed to read resource';
                                setError(msg);
                                notify(msg, 'error');
                              }
                            }}
                            className="mb-1 w-full rounded px-2.5 py-2 text-left text-zinc-300 hover:bg-zinc-900"
                          >
                            <div className="font-semibold">{r.name}</div>
                            <div className="truncate font-mono text-[10px] text-zinc-500">
                              {r.uri}
                            </div>
                          </button>
                        ))
                    )}
                  </div>
                </div>
                <div className="flex-1 overflow-auto p-3">
                  <RichJsonViewer
                    data={resourceResult}
                    maxHeightClass="max-h-[60vh]"
                    emptyText="Click a resource to read its contents."
                  />
                </div>
              </div>
            )}

            {tab === 'prompts' && (
              <div className="flex flex-1 overflow-hidden">
                <div className="flex w-64 shrink-0 flex-col border-r border-zinc-800">
                  <div className="border-b border-zinc-800 p-2">
                    <input
                      type="text"
                      value={promptFilter}
                      onChange={(e) => setPromptFilter(e.target.value)}
                      placeholder="Filter prompts..."
                      className="w-full rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 text-xs text-zinc-200 placeholder:text-zinc-600"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto p-2">
                    {session.prompts.length === 0 ? (
                      <div className="p-3 text-zinc-500">No prompts exposed.</div>
                    ) : (
                      session.prompts
                        .filter(
                          (p) =>
                            !promptFilter.trim() ||
                            p.name.toLowerCase().includes(promptFilter.trim().toLowerCase())
                        )
                        .map((p) => (
                          <button
                            key={p.name}
                            type="button"
                            onClick={async () => {
                              setError('');
                              try {
                                const res = await api.getMcpPrompt(
                                  session.sessionId,
                                  p.name,
                                  promptArgsJson
                                );
                                setPromptResult(res.result);
                              } catch (err) {
                                const msg = err instanceof Error ? err.message : 'Failed to get prompt';
                                setError(msg);
                                notify(msg, 'error');
                              }
                            }}
                            className="mb-1 w-full rounded px-2.5 py-2 text-left text-zinc-300 hover:bg-zinc-900"
                          >
                            <div className="font-mono font-semibold">{p.name}</div>
                            {p.description && (
                              <div className="text-[11px] text-zinc-500">{p.description}</div>
                            )}
                          </button>
                        ))
                    )}
                  </div>
                </div>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <textarea
                    rows={4}
                    value={promptArgsJson}
                    onChange={(e) => setPromptArgsJson(e.target.value)}
                    placeholder='Prompt arguments JSON, e.g. {"topic":"rust"}'
                    className="rounded border border-zinc-800 bg-zinc-900/70 p-2 font-mono text-zinc-100"
                  />
                  <div className="flex-1 overflow-auto">
                    <RichJsonViewer
                      data={promptResult}
                      maxHeightClass="max-h-[50vh]"
                      emptyText="Click a prompt to render it."
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === 'logs' && (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={logLevel}
                      onChange={(e) =>
                        setLogLevel(e.target.value as typeof logLevel)
                      }
                      className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300"
                    >
                      <option value="all">All Levels</option>
                      <option value="stderr">stderr</option>
                      <option value="rpc">rpc</option>
                      <option value="info">info</option>
                      <option value="error">error</option>
                    </select>
                    <input
                      type="text"
                      value={logFilter}
                      onChange={(e) => setLogFilter(e.target.value)}
                      placeholder="Filter logs..."
                      className="w-48 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await api.getMcpLogs(session.sessionId);
                        setLogs(res.logs);
                      }}
                      className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                    >
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogs([])}
                      className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 hover:text-rose-400"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-auto p-3 font-mono text-[11px]">
                  {logs
                    .filter((l) => {
                      if (logLevel !== 'all' && l.level !== logLevel) return false;
                      if (!logFilter.trim()) return true;
                      return l.message.toLowerCase().includes(logFilter.trim().toLowerCase());
                    })
                    .map((l, idx) => (
                      <div key={idx} className="mb-1 flex gap-2">
                        <span className="text-zinc-600">{l.timestamp.slice(11, 19)}</span>
                        <span
                          className={
                            l.level === 'stderr' || l.level === 'error'
                              ? 'text-rose-400'
                              : l.level === 'rpc'
                                ? 'text-indigo-400'
                                : 'text-emerald-400'
                          }
                        >
                          [{l.level}]
                        </span>
                        <span className="whitespace-pre-wrap text-zinc-300">{l.message}</span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Folder-Specific Environments Modal */}
      {editingEnvFolder && (() => {
        const cfg: McpFolderEnvs = folderEnvsList.find((fe) => fe.folderPath === editingEnvFolder) ?? {
          folderPath: editingEnvFolder,
          environments: [],
          activeEnvironmentId: null,
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl">
              <div className="mb-3 flex items-center justify-between border-b border-zinc-800 pb-2.5">
                <div className="text-sm font-semibold text-zinc-100">
                  Folder Environments —{' '}
                  <span className="font-mono text-amber-400">{editingEnvFolder}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingEnvFolder(null)}
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  Done
                </button>
              </div>
              <div className="max-h-[70vh] overflow-y-auto">
                <ScopedEnvManager
                  title={`Scoped Environments (${editingEnvFolder})`}
                  subtitle={`Variables scoped to MCP servers inside ${editingEnvFolder} (inherited by subfolders).`}
                  environments={cfg.environments}
                  activeEnvironmentId={cfg.activeEnvironmentId}
                  availableVars={getFolderEnvMap(editingEnvFolder)}
                  onChange={(environments, activeEnvironmentId) => {
                    const updated: McpFolderEnvs = {
                      folderPath: editingEnvFolder,
                      environments,
                      activeEnvironmentId,
                    };
                    const exists = folderEnvsList.some((fe) => fe.folderPath === editingEnvFolder);
                    const next = exists
                      ? folderEnvsList.map((fe) =>
                        fe.folderPath === editingEnvFolder ? updated : fe
                      )
                      : [...folderEnvsList, updated];
                    void persistFolderEnvs(next);
                  }}
                />
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
