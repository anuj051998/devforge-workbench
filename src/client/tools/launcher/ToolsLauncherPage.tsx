import {
  ArrowRight,
  Database,
  FolderGit2,
  KeyRound,
  LayoutGrid,
  Pin,
  PinOff,
  Search,
  Send,
  Settings,
  Workflow,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ProjectData } from '../../../shared/types';
import type { WorkbenchTabId } from '../../../shared/workbenchTypes';

export type ActiveToolId = 'launcher' | 'localpost' | 'workbench' | 'data-studio';

interface TopToolCard {
  id: Exclude<ActiveToolId, 'launcher'>;
  title: string;
  tagline: string;
  description: string;
  shortcut: string;
  icon: typeof Send;
  accent: string;
  highlights: Array<{ label: string; subTarget?: string }>;
}

const PINNED_KEY = 'localpost.pinnedTopTools.v1';

function loadPinned(): string[] {
  try {
    const raw = localStorage.getItem(PINNED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : ['localpost', 'workbench', 'data-studio'];
  } catch {
    return ['localpost', 'workbench', 'data-studio'];
  }
}

const TOP_TOOLS: TopToolCard[] = [
  {
    id: 'localpost',
    title: 'LocalPost',
    tagline: 'API, Flows, MCP & Mock Studio',
    description:
      'Complete offline API client: REST/HTTP, API Flows, MCP Studio, WebSocket/SSE, gRPC, Stateful Mock Server, Collection Runner, and Load/Security Fuzzer.',
    shortcut: 'Alt+2',
    icon: Send,
    accent: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30',
    highlights: [
      { label: 'HTTP / REST', subTarget: 'http' },
      { label: 'API Flows', subTarget: 'flows' },
      { label: 'MCP Studio', subTarget: 'mcp' },
      { label: 'Mock Server', subTarget: 'mock' },
      { label: 'Load & Fuzz', subTarget: 'load-test' },
    ],
  },
  {
    id: 'workbench',
    title: 'Dev Workbench',
    tagline: 'Air-Gapped Diagrams, Diff & Crypto',
    description:
      'Offline replacement for cloud dev tools: Mermaid Diagram Studio (Flowchart, Sequence, ERD), Deep JSON/.env Diff, JSON/YAML Explorer, Regex & Cron Lab, and X.509 Cert Inspector.',
    shortcut: 'Alt+3',
    icon: Workflow,
    accent: 'text-fuchsia-400 bg-fuchsia-500/15 border-fuchsia-500/30',
    highlights: [
      { label: 'Diagram Studio', subTarget: 'diagrams' },
      { label: 'Deep Diff', subTarget: 'diff' },
      { label: 'JSON / YAML', subTarget: 'json' },
      { label: 'Regex & Cron', subTarget: 'regex-cron' },
      { label: 'X.509 Certs', subTarget: 'cert' },
    ],
  },
  {
    id: 'data-studio',
    title: 'Data Studio',
    tagline: 'Zero-Admin SQLite, CSV & JSON Workbench',
    description:
      'Lightweight local database & file query studio: open SQLite files or drop CSV/JSON data, run SQL queries with built-in SQLite, browse schemas, and export anonymized rows.',
    shortcut: 'Alt+4',
    icon: Database,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
    highlights: [
      { label: 'SQL Query Editor' },
      { label: 'SQLite Browser' },
      { label: 'CSV / JSON to SQL' },
      { label: 'Anonymized Export' },
    ],
  },
];

export function ToolsLauncherPage({
  project,
  onOpenTool,
  onOpenLocalPostSubPage,
  onOpenCommandPalette,
}: {
  project: ProjectData;
  onOpenTool: (tool: Exclude<ActiveToolId, 'launcher'>, workbenchTab?: WorkbenchTabId) => void;
  onOpenLocalPostSubPage: (
    subPage: 'http' | 'flows' | 'mcp' | 'mock' | 'load-test' | 'projects' | 'settings'
  ) => void;
  onOpenCommandPalette: () => void;
}) {
  const [query, setQuery] = useState('');
  const [pinned, setPinned] = useState<string[]>(loadPinned);

  const togglePin = (id: string) => {
    setPinned((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(PINNED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOP_TOOLS;
    return TOP_TOOLS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.tagline.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.highlights.some((h) => h.label.toLowerCase().includes(q))
    );
  }, [query]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-y-auto bg-zinc-950 text-zinc-100">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/80 bg-zinc-950/90 px-8 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 shadow-sm">
            <LayoutGrid className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold text-zinc-100">
                VDI Developer Cockpit
              </h1>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                100% Offline
              </span>
            </div>
            <p className="text-xs text-zinc-500">
              Workspace: <span className="text-zinc-300">{project.name}</span> ·{' '}
              <span className="font-mono">{project.folderPath}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools..."
              className="w-56 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
            <span>Quick Jump</span>
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              Ctrl+K
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => onOpenLocalPostSubPage('projects')}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            <FolderGit2 className="h-3.5 w-3.5" />
            <span>Projects</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenLocalPostSubPage('settings')}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* Main Tool Cards */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-8 p-8">
        <div>
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Installed Tools — Click a tool to open its isolated workspace
          </h2>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {filtered.map((tool) => {
              const Icon = tool.icon;
              const isPinned = pinned.includes(tool.id);
              return (
                <div
                  key={tool.id}
                  onClick={() => onOpenTool(tool.id)}
                  className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6 transition hover:border-indigo-500/50 hover:bg-zinc-900/80"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <div
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${tool.accent}`}
                        >
                          <Icon className="h-6 w-6" />
                        </div>
                        <div>
                          <h3 className="text-base font-semibold text-zinc-100">
                            {tool.title}
                          </h3>
                          <p className="text-xs text-zinc-400">{tool.tagline}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePin(tool.id);
                        }}
                        title={isPinned ? 'Unpin' : 'Pin'}
                        className={`rounded p-1.5 transition ${
                          isPinned
                            ? 'text-indigo-400 hover:bg-zinc-800'
                            : 'text-zinc-600 opacity-0 hover:bg-zinc-800 group-hover:opacity-100'
                        }`}
                      >
                        {isPinned ? (
                          <PinOff className="h-4 w-4" />
                        ) : (
                          <Pin className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <p className="mt-4 text-xs leading-relaxed text-zinc-400">
                      {tool.description}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {tool.highlights.map((h) => (
                        <button
                          key={h.label}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (tool.id === 'localpost' && h.subTarget) {
                              onOpenLocalPostSubPage(
                                h.subTarget as
                                  | 'http'
                                  | 'flows'
                                  | 'mcp'
                                  | 'mock'
                                  | 'load-test'
                              );
                            } else if (tool.id === 'workbench' && h.subTarget) {
                              onOpenTool('workbench', h.subTarget as WorkbenchTabId);
                            } else {
                              onOpenTool(tool.id);
                            }
                          }}
                          className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 transition hover:border-indigo-500/50 hover:text-white"
                        >
                          {h.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-zinc-800/80 pt-4 text-xs">
                    <kbd className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                      {tool.shortcut}
                    </kbd>
                    <span className="flex items-center gap-1.5 font-medium text-indigo-400 transition group-hover:translate-x-0.5">
                      Open {tool.title} <ArrowRight className="h-4 w-4" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Shortcut Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/30 px-5 py-3 text-xs text-zinc-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium text-zinc-400">Shortcuts:</span>
            <span>
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                Alt+1
              </kbd>{' '}
              All Tools
            </span>
            <span>
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                Alt+2
              </kbd>{' '}
              LocalPost
            </span>
            <span>
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                Alt+3
              </kbd>{' '}
              Dev Workbench
            </span>
            <span>
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                Alt+4
              </kbd>{' '}
              Data Studio
            </span>
          </div>
          <span>
            {project.collections.length} API collections ·{' '}
            {project.environments.length} environments
          </span>
        </div>
      </main>
    </div>
  );
}
