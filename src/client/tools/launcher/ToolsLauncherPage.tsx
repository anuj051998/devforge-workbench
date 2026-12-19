import {
  Activity,
  ArrowRight,
  Braces,
  Clock,
  Cpu,
  FileCode2,
  FolderGit2,
  Gauge,
  GitBranch,
  GitCompare,
  Globe,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Pin,
  PinOff,
  Radio,
  Regex,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FeatureToggles, ProjectData } from '../../../shared/types';
import type { WorkbenchTabId } from '../../../shared/workbenchTypes';

export type LauncherTargetPage =
  | 'launcher'
  | 'http'
  | 'flows'
  | 'mcp'
  | 'ws'
  | 'grpc'
  | 'runner'
  | 'monitors'
  | 'mock'
  | 'load-test'
  | 'environments'
  | 'projects'
  | 'settings'
  | 'workbench';

interface ToolCardItem {
  id: string;
  title: string;
  description: string;
  category: 'api' | 'testing' | 'workbench' | 'workspace';
  page: LauncherTargetPage;
  workbenchTab?: WorkbenchTabId;
  shortcut?: string;
  featureKey?: keyof FeatureToggles;
  icon: typeof Send;
  accent: string;
  tags: string[];
}

const PINNED_STORAGE_KEY = 'localpost.pinnedTools.v1';

function loadPinned(): string[] {
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return ['http', 'workbench-diagrams', 'workbench-diff', 'flows', 'mcp'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return ['http', 'workbench-diagrams', 'workbench-diff', 'flows', 'mcp'];
  }
}

const TOOL_CATALOG: ToolCardItem[] = [
  {
    id: 'http',
    title: 'HTTP / REST Studio',
    description: 'Send requests, inspect responses, run pre/post scripts, cookies, and save examples.',
    category: 'api',
    page: 'http',
    shortcut: 'Alt+2',
    featureKey: 'http',
    icon: Send,
    accent: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30',
    tags: ['rest', 'api', 'curl', 'http', 'headers'],
  },
  {
    id: 'flows',
    title: 'API Flows Builder',
    description: 'Chain multi-step API calls with variable extraction, loops, and auto-wiring.',
    category: 'api',
    page: 'flows',
    shortcut: 'Alt+4',
    featureKey: 'flows',
    icon: GitBranch,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    tags: ['sequence', 'workflow', 'chain', 'extract'],
  },
  {
    id: 'mcp',
    title: 'MCP Studio',
    description: 'Connect to Model Context Protocol servers, test tools, prompts, and resources.',
    category: 'api',
    page: 'mcp',
    shortcut: 'Alt+5',
    featureKey: 'mcp',
    icon: Cpu,
    accent: 'text-violet-400 bg-violet-500/15 border-violet-500/30',
    tags: ['ai', 'agent', 'tools', 'stdio', 'sse'],
  },
  {
    id: 'ws',
    title: 'WebSocket & SSE Tester',
    description: 'Stream live WebSocket frames and Server-Sent Events with message history.',
    category: 'api',
    page: 'ws',
    featureKey: 'ws',
    icon: Radio,
    accent: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
    tags: ['socket', 'stream', 'realtime', 'events'],
  },
  {
    id: 'grpc',
    title: 'gRPC Studio',
    description: 'Load .proto files, inspect services, and invoke unary gRPC endpoints.',
    category: 'api',
    page: 'grpc',
    featureKey: 'grpc',
    icon: FileCode2,
    accent: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
    tags: ['proto', 'protobuf', 'rpc'],
  },
  {
    id: 'mock',
    title: 'Stateful Mock Server',
    description: 'Run local HTTP mocks with in-memory db, JS validation rules, and saved examples.',
    category: 'api',
    page: 'mock',
    featureKey: 'mock',
    icon: Sparkles,
    accent: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
    tags: ['stub', 'crud', 'sandbox', 'fake'],
  },
  {
    id: 'runner',
    title: 'Collection Runner & Stats',
    description: 'Execute full collections with live progress, assertions, and latency charts.',
    category: 'testing',
    page: 'runner',
    featureKey: 'runner',
    icon: ListChecks,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    tags: ['suite', 'test', 'report', 'pdf'],
  },
  {
    id: 'load-test',
    title: 'Load Tester & Security Fuzzer',
    description: 'Run concurrency benchmarks, race-condition barriers, and security boundary probes.',
    category: 'testing',
    page: 'load-test',
    featureKey: 'loadTest',
    icon: Gauge,
    accent: 'text-rose-400 bg-rose-500/15 border-rose-500/30',
    tags: ['perf', 'race', 'fuzz', 'sqli', 'latency'],
  },
  {
    id: 'monitors',
    title: 'Scheduled Monitors',
    description: 'Run periodic health checks against local or internal endpoints.',
    category: 'testing',
    page: 'monitors',
    featureKey: 'monitors',
    icon: Activity,
    accent: 'text-teal-400 bg-teal-500/15 border-teal-500/30',
    tags: ['cron', 'uptime', 'health'],
  },
  {
    id: 'workbench-diagrams',
    title: 'Diagram Studio (Mermaid)',
    description: 'Offline Flowchart, Sequence, ERD & State diagrams with PNG/SVG export & Flow import.',
    category: 'workbench',
    page: 'workbench',
    workbenchTab: 'diagrams',
    shortcut: 'Alt+3',
    featureKey: 'workbench',
    icon: Workflow,
    accent: 'text-fuchsia-400 bg-fuchsia-500/15 border-fuchsia-500/30',
    tags: ['mermaid', 'erd', 'sequence', 'flowchart', 'architecture'],
  },
  {
    id: 'workbench-diff',
    title: 'Deep Diff Studio',
    description: 'Compare JSON (ignore key order / timestamps), .env files, or plain text offline.',
    category: 'workbench',
    page: 'workbench',
    workbenchTab: 'diff',
    featureKey: 'workbench',
    icon: GitCompare,
    accent: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
    tags: ['compare', 'json', 'env', 'patch'],
  },
  {
    id: 'workbench-json',
    title: 'JSON / YAML Explorer & Types',
    description: 'Collapsible tree, JSONPath query filter, and TypeScript / JSON Schema generator.',
    category: 'workbench',
    page: 'workbench',
    workbenchTab: 'json',
    featureKey: 'workbench',
    icon: Braces,
    accent: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
    tags: ['jsonpath', 'yaml', 'typescript', 'schema'],
  },
  {
    id: 'workbench-regex',
    title: 'Regex & Cron Lab',
    description: 'Live regex match/group highlighter plus 5-field cron expression next-runs preview.',
    category: 'workbench',
    page: 'workbench',
    workbenchTab: 'regex-cron',
    featureKey: 'workbench',
    icon: Regex,
    accent: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30',
    tags: ['regex', 'cron', 'schedule', 'pattern'],
  },
  {
    id: 'workbench-cert',
    title: 'X.509 Cert & Crypto Inspector',
    description: 'Inspect PEM certificates (SANs, issuer, expiry) and run offline hashes/HMAC.',
    category: 'workbench',
    page: 'workbench',
    workbenchTab: 'cert',
    featureKey: 'workbench',
    icon: ShieldCheck,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    tags: ['ssl', 'tls', 'pem', 'x509', 'sha256'],
  },
  {
    id: 'environments',
    title: 'Environments & Variables',
    description: 'Manage project variables and collection-scoped DEV / UAT / PROD environments.',
    category: 'workspace',
    page: 'environments',
    featureKey: 'environments',
    icon: Globe,
    accent: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
    tags: ['env', 'secrets', 'variables'],
  },
  {
    id: 'projects',
    title: 'Projects & Git Folders',
    description: 'Switch local project folders, configure SSL/proxy/mTLS, and project-level scripts.',
    category: 'workspace',
    page: 'projects',
    icon: FolderGit2,
    accent: 'text-zinc-300 bg-zinc-800 border-zinc-700',
    tags: ['folder', 'git', 'mtls', 'proxy'],
  },
  {
    id: 'settings',
    title: 'Settings & Feature Toggles',
    description: 'Customize theme, editor font, timeouts, and enable/disable modules.',
    category: 'workspace',
    page: 'settings',
    icon: Settings,
    accent: 'text-zinc-300 bg-zinc-800 border-zinc-700',
    tags: ['theme', 'toggles', 'preferences'],
  },
];

const CATEGORY_LABELS: Record<ToolCardItem['category'], string> = {
  workbench: 'Air-Gapped Dev Workbench & Diagrams',
  api: 'API & Protocol Studios',
  testing: 'Testing, Load & Monitoring',
  workspace: 'Workspace & Configuration',
};

export function ToolsLauncherPage({
  project,
  features,
  onNavigate,
  onOpenCommandPalette,
}: {
  project: ProjectData;
  features?: FeatureToggles;
  onNavigate: (page: LauncherTargetPage, workbenchTab?: WorkbenchTabId) => void;
  onOpenCommandPalette: () => void;
}) {
  const [query, setQuery] = useState('');
  const [pinnedIds, setPinnedIds] = useState<string[]>(loadPinned);

  const togglePin = (id: string) => {
    setPinnedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const isEnabled = (item: ToolCardItem) => {
    if (!item.featureKey) return true;
    if (item.featureKey === 'workbench') return features?.workbench !== false;
    return features?.[item.featureKey] !== false;
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOL_CATALOG.filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((t) => t.includes(q))
      );
    });
  }, [query]);

  const pinnedTools = useMemo(
    () => TOOL_CATALOG.filter((t) => pinnedIds.includes(t.id)),
    [pinnedIds]
  );

  const categories: ToolCardItem['category'][] = [
    'workbench',
    'api',
    'testing',
    'workspace',
  ];

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-950 p-6">
      <div className="mx-auto w-full max-w-6xl space-y-6">
        {/* Hero Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div>
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-5 w-5 text-indigo-400" />
              <h1 className="text-lg font-semibold text-zinc-100">
                VDI Developer Cockpit
              </h1>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                100% Offline &amp; Local
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Active Workspace:{' '}
              <span className="font-medium text-zinc-200">{project.name}</span>{' '}
              <span className="text-zinc-600">•</span>{' '}
              <span className="font-mono text-[11px] text-zinc-500">
                {project.folderPath}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter tools (mermaid, diff, x509, rest...)"
                className="w-64 rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
              <span>Quick Jump</span>
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                Ctrl+K
              </kbd>
            </button>
          </div>
        </div>

        {/* Pinned Tools Strip */}
        {!query.trim() && pinnedTools.length > 0 && (
          <div>
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Pin className="h-3.5 w-3.5 text-indigo-400" />
              <span>Pinned Shortcuts</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {pinnedTools.map((tool) => {
                const Icon = tool.icon;
                const enabled = isEnabled(tool);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => onNavigate(tool.page, tool.workbenchTab)}
                    className={`group flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 text-left transition hover:border-indigo-500/50 hover:bg-zinc-900 ${
                      !enabled ? 'opacity-50' : ''
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${tool.accent}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-zinc-100">
                        {tool.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500">
                        {tool.shortcut ? (
                          <kbd className="rounded bg-zinc-800 px-1 py-0.2 font-mono text-zinc-400">
                            {tool.shortcut}
                          </kbd>
                        ) : (
                          <span>Click to open</span>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-indigo-400" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Categorized Tool Grid */}
        {categories.map((cat) => {
          const items = filtered.filter((i) => i.category === cat);
          if (items.length === 0) return null;
          return (
            <div key={cat}>
              <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {CATEGORY_LABELS[cat]}
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {items.map((tool) => {
                  const Icon = tool.icon;
                  const pinned = pinnedIds.includes(tool.id);
                  const enabled = isEnabled(tool);
                  return (
                    <div
                      key={tool.id}
                      onClick={() => onNavigate(tool.page, tool.workbenchTab)}
                      className={`group relative flex cursor-pointer flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 transition hover:border-indigo-500/50 hover:bg-zinc-900/80 ${
                        !enabled ? 'opacity-60' : ''
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${tool.accent}`}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div>
                              <h3 className="text-sm font-semibold text-zinc-100">
                                {tool.title}
                              </h3>
                              {!enabled && (
                                <span className="text-[10px] text-amber-400">
                                  Disabled in Settings (click to enable)
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePin(tool.id);
                            }}
                            title={pinned ? 'Unpin shortcut' : 'Pin shortcut'}
                            className={`rounded p-1 transition ${
                              pinned
                                ? 'text-indigo-400 hover:bg-zinc-800'
                                : 'text-zinc-600 opacity-0 hover:bg-zinc-800 hover:text-zinc-300 group-hover:opacity-100'
                            }`}
                          >
                            {pinned ? (
                              <PinOff className="h-3.5 w-3.5" />
                            ) : (
                              <Pin className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
                          {tool.description}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-zinc-800/70 pt-2.5 text-[11px] text-zinc-500">
                        <div className="flex items-center gap-1.5">
                          {tool.shortcut && (
                            <kbd className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                              {tool.shortcut}
                            </kbd>
                          )}
                          <span className="truncate font-mono text-[10px] text-zinc-600">
                            {tool.tags.slice(0, 3).join(' · ')}
                          </span>
                        </div>
                        <span className="flex items-center gap-1 font-medium text-indigo-400 opacity-0 transition group-hover:opacity-100">
                          Open <ArrowRight className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Shortcut Cheat Sheet Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/80 bg-zinc-900/30 px-4 py-2.5 text-[11px] text-zinc-500">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-zinc-500" />
            <span>Global Shortcuts:</span>
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">
              Alt+1
            </kbd>
            <span>Cockpit Home</span>
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">
              Alt+2
            </kbd>
            <span>HTTP</span>
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">
              Alt+3
            </kbd>
            <span>Workbench</span>
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">
              Alt+4
            </kbd>
            <span>Flows</span>
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">
              Alt+5
            </kbd>
            <span>MCP</span>
          </div>
          <span>
            {project.collections.length} collections · {project.environments.length}{' '}
            environments
          </span>
        </div>
      </div>
    </div>
  );
}
