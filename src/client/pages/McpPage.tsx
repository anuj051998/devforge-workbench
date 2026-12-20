import {
  Cpu,
  Gauge,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  LoadTestResult,
  McpLogEntry,
  McpServerProfile,
  McpSessionInfo,
  McpToolInfo,
  ProjectData,
} from '../../shared/types';
import { api } from '../api';
import { CollapsibleSidePanel } from '../components/shared/CollapsibleSidePanel';
import { JsonHighlight } from '../components/JsonHighlight';
import { KeyValueEditor } from '../components/KeyValueEditor';
import { RichJsonViewer } from '../components/RichJsonViewer';
import { SchemaForm } from '../components/SchemaForm';
import { useToast } from '../components/ToastProvider';
import { useRealtimeEvent } from '../realtime';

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
  project,
  onSelectEnvironment,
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
  const { notify } = useToast();

  useEffect(() => {
    void api.getDummyMcpStatus().then(setDummyStatus).catch(() => {});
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
      const res = await api.connectMcp(folderPath, activeProfile);
      setSession(res.session);
      setToolResult(null);
      setLtResult(null);
      if (res.session.tools.length > 0) {
        setSelectedTool(res.session.tools[0]);
        setToolArgsJson(seedArgsFromSchema(res.session.tools[0].inputSchema));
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
      const res = await api.callMcpTool(
        folderPath,
        session.sessionId,
        selectedTool.name,
        toolArgsJson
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

        <div className="border-b border-zinc-800 p-2">
          <div className="flex flex-col gap-1.5 rounded-md border border-indigo-500/30 bg-indigo-500/5 p-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-indigo-300">LocalPost Built-in MCP</span>
              <span className="font-mono text-[10px] text-emerald-400">
                /mcp READY
              </span>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  setConnecting(true);
                  setError('');
                  try {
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
                        p.name === 'LocalPost Built-in MCP' ||
                        p.url?.endsWith('/mcp')
                    );
                    if (!builtInProfile) {
                      builtInProfile = {
                        id: crypto.randomUUID(),
                        name: 'LocalPost Built-in MCP',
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
                    notify(`Connected to LocalPost MCP (${res.session.tools.length} tools)!`, 'success');
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'LocalPost MCP connection failed';
                    setError(msg);
                    notify(msg, 'error');
                  } finally {
                    setConnecting(false);
                  }
                }}
                className="flex-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                Connect LocalPost MCP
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
                        name: 'LocalPost Dummy MCP',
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
          {profiles
            .filter(
              (p) =>
                !serverFilter.trim() ||
                p.name.toLowerCase().includes(serverFilter.trim().toLowerCase())
            )
            .map((p) => {
            const active = p.id === selectedId;
            const connected = session?.profileId === p.id;
            return (
              <div
                key={p.id}
                className={`group mb-1 flex items-center justify-between rounded px-2 py-1.5 ${
                  active
                    ? 'bg-indigo-500/15 text-zinc-100 ring-1 ring-indigo-500/40'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(p.id);
                    setError('');
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      connected ? 'bg-emerald-400' : 'bg-zinc-600'
                    }`}
                  />
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="ml-auto rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
                    {p.transport}
                  </span>
                </button>
                {profiles.length > 1 && (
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
          })}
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

              {project && project.collections.some((c) => (c.environments?.length ?? 0) > 0) && (
                <div className="rounded border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  Active Collection Envs:{' '}
                  {project.collections
                    .filter((c) => c.activeEnvironmentId)
                    .map((c) => {
                      const ce = (c.environments ?? []).find(
                        (e) => e.id === c.activeEnvironmentId
                      );
                      return ce ? `${c.name}/${ce.name}` : null;
                    })
                    .filter(Boolean)
                    .join(', ') || 'None'}
                </div>
              )}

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
                  <details className="rounded border border-zinc-800/80 bg-zinc-900/30 p-2">
                    <summary className="cursor-pointer text-[11px] font-medium text-zinc-400">
                      Environment Variables ({activeProfile.env?.length ?? 0})
                    </summary>
                    <div className="mt-2">
                      <KeyValueEditor
                        items={activeProfile.env ?? []}
                        onChange={(env) => updateProfile({ env })}
                        keyPlaceholder="ENV_VAR"
                        valuePlaceholder="Value"
                        showSecretToggle
                      />
                    </div>
                  </details>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                <input
                  type="text"
                  value={activeProfile.url ?? ''}
                  onChange={(e) => updateProfile({ url: e.target.value })}
                  placeholder="https://example.com/mcp or http://localhost:3000/sse"
                  className="rounded border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
                <details className="rounded border border-zinc-800/80 bg-zinc-900/30 p-2">
                  <summary className="cursor-pointer text-[11px] font-medium text-zinc-400">
                    HTTP Headers ({activeProfile.headers?.length ?? 0})
                  </summary>
                  <div className="mt-2">
                    <KeyValueEditor
                      items={activeProfile.headers ?? []}
                      onChange={(headers) => updateProfile({ headers })}
                      keyPlaceholder="Header"
                      valuePlaceholder="Value"
                    />
                  </div>
                </details>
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
                  className={`border-b-2 px-3 py-2 font-medium ${
                    tab === k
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
                              setToolArgsJson(seedArgsFromSchema(t.inputSchema));
                              setToolResult(null);
                              setLtResult(null);
                            }}
                            className={`mb-1 w-full rounded px-2.5 py-2 text-left ${
                              selectedTool?.name === t.name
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
                                className={`px-2 py-0.5 ${
                                  argsMode === 'form'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-zinc-900 text-zinc-400'
                                }`}
                              >
                                Form (Schema)
                              </button>
                              <button
                                type="button"
                                onClick={() => setArgsMode('raw')}
                                className={`px-2 py-0.5 ${
                                  argsMode === 'raw'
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

                      {/* Tool Load Test Strip */}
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

                      {ltResult && (
                        <div className="rounded border border-zinc-800 bg-zinc-900/60 p-2.5 font-mono text-[11px] text-zinc-200">
                          {ltResult.succeeded}/{ltResult.totalRequests} OK ·{' '}
                          <span className="text-indigo-400">{ltResult.rps} calls/s</span> · avg{' '}
                          {ltResult.avgMs}ms · p95{' '}
                          <span className="text-amber-400">{ltResult.p95Ms}ms</span> · p99{' '}
                          <span className="text-rose-400">{ltResult.p99Ms}ms</span>
                        </div>
                      )}

                      {toolResult && (
                        <div>
                          <div className="mb-1 text-zinc-400">
                            Result ({toolResult.durationMs} ms)
                          </div>
                          <RichJsonViewer
                            data={unwrapMcpPayload(toolResult.result)}
                            maxHeightClass="max-h-96"
                          />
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
    </div>
  );
}
