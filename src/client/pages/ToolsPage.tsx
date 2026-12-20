import {
  Activity,
  ArrowUpRight,
  Braces,
  Chrome,
  Code2,
  Eye,
  FileText,
  FolderSearch,
  GitCompare,
  GitCompareArrows,
  Inbox,
  KeyRound,
  Layers,
  LayoutGrid,
  Link2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Regex,
  Search,
  ShieldAlert,
  Star,
  Table2,
  Workflow,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { HttpRequestItem, ProjectData } from '../../shared/types';
import type { ToolsSeed, WorkbenchTabId } from '../../shared/workbenchTypes';
import { useToast } from '../components/ToastProvider';
import { CollapsibleSidePanel } from '../components/shared/CollapsibleSidePanel';

const DevToolboxModal = lazy(() =>
  import('../components/DevToolboxModal').then((m) => ({ default: m.DevToolboxModal }))
);
const ContractGuardPanel = lazy(() =>
  import('../tools/workbench/components/ContractGuardPanel').then((m) => ({
    default: m.ContractGuardPanel,
  }))
);
const BrowserRecorderPanel = lazy(() =>
  import('../tools/workbench/components/BrowserRecorderPanel').then((m) => ({
    default: m.BrowserRecorderPanel,
  }))
);
const DataFormatLab = lazy(() =>
  import('../tools/workbench/components/DataFormatLab').then((m) => ({
    default: m.DataFormatLab,
  }))
);
const DeepDiffStudio = lazy(() =>
  import('../tools/workbench/components/DeepDiffStudio').then((m) => ({
    default: m.DeepDiffStudio,
  }))
);
const DiagramStudio = lazy(() =>
  import('../tools/workbench/components/DiagramStudio').then((m) => ({
    default: m.DiagramStudio,
  }))
);
const ArchitectureDesigner = lazy(() =>
  import('../tools/workbench/components/ArchitectureDesigner').then((m) => ({
    default: m.ArchitectureDesigner,
  }))
);
const ServiceBusEmulator = lazy(() =>
  import('../tools/workbench/components/ServiceBusEmulator').then((m) => ({
    default: m.ServiceBusEmulator,
  }))
);
const FolderComparePanel = lazy(() =>
  import('../tools/workbench/components/FolderComparePanel').then((m) => ({
    default: m.FolderComparePanel,
  }))
);
const JsonExplorer = lazy(() =>
  import('../tools/workbench/components/JsonExplorer').then((m) => ({
    default: m.JsonExplorer,
  }))
);
const JsonPreviewPanel = lazy(() =>
  import('../tools/workbench/components/JsonPreviewPanel').then((m) => ({
    default: m.JsonPreviewPanel,
  }))
);
const JsonQueryPanel = lazy(() =>
  import('../tools/workbench/components/JsonQueryPanel').then((m) => ({
    default: m.JsonQueryPanel,
  }))
);
const LiveSequencePanel = lazy(() =>
  import('../tools/workbench/components/LiveSequencePanel').then((m) => ({
    default: m.LiveSequencePanel,
  }))
);
const MarkdownPreviewPanel = lazy(() =>
  import('../tools/workbench/components/MarkdownPreviewPanel').then((m) => ({
    default: m.MarkdownPreviewPanel,
  }))
);
const RegexCronLab = lazy(() =>
  import('../tools/workbench/components/RegexCronLab').then((m) => ({
    default: m.RegexCronLab,
  }))
);
const ShadowReplayPanel = lazy(() =>
  import('../tools/workbench/components/ShadowReplayPanel').then((m) => ({
    default: m.ShadowReplayPanel,
  }))
);

type ToolSidebarItemId =
  | WorkbenchTabId
  | 'browser-recorder'
  | 'architecture-designer'
  | 'service-bus-emulator'
  | 'shadow-replay'
  | 'live-sequence'
  | 'contract-guard'
  | 'json-preview'
  | 'md-preview'
  | 'regex-cron'
  | 'data-format'
  | 'toolbox-jwt'
  | 'toolbox-conv';

interface ToolCategory {
  title: string;
  items: Array<{
    id: ToolSidebarItemId;
    label: string;
    desc: string;
    icon: typeof Workflow;
  }>;
}

const CATEGORIES: ToolCategory[] = [
  {
    title: 'Traffic & Replay',
    items: [
      {
        id: 'browser-recorder',
        label: 'Browser Tab Recorder',
        desc: 'Record tab APIs & timings -> Collection',
        icon: Chrome,
      },
      {
        id: 'shadow-replay',
        label: 'Shadow Traffic Replay',
        desc: 'Dual-target parity & drift diff',
        icon: GitCompareArrows,
      },
      {
        id: 'live-sequence',
        label: 'Live Sequence & Flow Gen',
        desc: 'Capture traffic -> Diagram & Flow',
        icon: Activity,
      },
      {
        id: 'contract-guard',
        label: 'Contract Drift Guard',
        desc: 'Breaking schema change gate',
        icon: ShieldAlert,
      },
    ],
  },
  {
    title: 'Cloud & Messaging',
    items: [
      {
        id: 'service-bus-emulator',
        label: 'Service Bus Emulator',
        desc: 'Local Azure AMQP 1.0 broker',
        icon: Inbox,
      },
    ],
  },
  {
    title: 'Architecture & Docs',
    items: [
      {
        id: 'architecture-designer',
        label: 'Architecture Designer',
        desc: 'Visual drag & drop system canvas',
        icon: Layers,
      },
      {
        id: 'diagrams',
        label: 'Diagrams (Mermaid)',
        desc: 'Sequence, Flowchart, ERD & State',
        icon: Workflow,
      },
      {
        id: 'md-preview',
        label: 'Markdown Preview',
        desc: 'GFM tables, code & PDF export',
        icon: FileText,
      },
    ],
  },
  {
    title: 'JSON & Code',
    items: [
      {
        id: 'json-preview',
        label: 'JSON Preview',
        desc: 'Tree viewer, search & copy path',
        icon: Eye,
      },
      {
        id: 'json-query',
        label: 'JSON Query',
        desc: 'SQL & JSONPath over JSON',
        icon: Braces,
      },
      {
        id: 'json',
        label: 'JSON → Code (C# / TS / Py / Go / Java / SQL / YAML)',
        desc: 'Code & schema generator',
        icon: Code2,
      },
      {
        id: 'diff',
        label: 'Deep Diff',
        desc: 'JSON, .env & text compare',
        icon: GitCompare,
      },
      {
        id: 'folder-compare',
        label: 'Folder Compare',
        desc: 'WinMerge-style directory diff & sync',
        icon: FolderSearch,
      },
      {
        id: 'data-format',
        label: 'CSV / JSON / MD / SQL',
        desc: 'Table converters & SQL format',
        icon: Table2,
      },
    ],
  },
  {
    title: 'Patterns & Security',
    items: [
      {
        id: 'regex-cron',
        label: 'Regex & Cron Lab',
        desc: 'Pattern tester & cron next runs',
        icon: Regex,
      },
      {
        id: 'toolbox-jwt',
        label: 'JWT Decoder',
        desc: 'Claims & expiry inspector',
        icon: KeyRound,
      },
      {
        id: 'toolbox-conv',
        label: 'Quick Converters',
        desc: 'Base64, URL, UUID & Epoch',
        icon: RefreshCw,
      },
    ],
  },
];

export function ToolsPage({
  project,
  seed,
  activeRequest,
  isFullscreen = false,
  onToggleFullscreen,
}: {
  project: ProjectData;
  seed?: ToolsSeed | null;
  activeRequest?: HttpRequestItem | null;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}) {
  const { notify } = useToast();
  const [hubQuery, setHubQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('localpost.tools.favorites');
      return raw ? (JSON.parse(raw) as string[]) : ['folder-compare', 'diff', 'json-query'];
    } catch {
      return [];
    }
  });
  const [recentTools, setRecentTools] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('localpost.tools.recent');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const allItems = useMemo(() => CATEGORIES.flatMap((c) => c.items), []);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem('localpost.tools.favorites', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const validToolIds = useMemo(
    () => new Set<string>(CATEGORIES.flatMap((c) => c.items.map((i) => i.id))),
    []
  );

  const getToolFromHash = useCallback((): ToolSidebarItemId | 'hub' => {
    const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
    if (h.startsWith('tools/')) {
      const sub = h.slice('tools/'.length);
      if (validToolIds.has(sub)) return sub as ToolSidebarItemId;
    }
    return 'hub';
  }, [validToolIds]);

  const [selected, setSelected] = useState<ToolSidebarItemId | 'hub'>(() => {
    if (seed?.tab) {
      return seed.tab === 'toolbox' ? 'toolbox-jwt' : seed.tab;
    }
    return getToolFromHash();
  });

  const activeToolMeta = useMemo(
    () =>
      CATEGORIES.flatMap((c) => c.items).find((i) => i.id === selected) ?? null,
    [selected]
  );

  const selectTool = useCallback((id: ToolSidebarItemId | 'hub') => {
    setSelected(id);
    window.location.hash = id === 'hub' ? '#/tools' : `#/tools/${id}`;
    if (id !== 'hub') {
      setRecentTools((prev) => {
        const next = [id, ...prev.filter((x) => x !== id)].slice(0, 6);
        try {
          localStorage.setItem('localpost.tools.recent', JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  }, []);

  const [diffSeed, setDiffSeed] = useState<{
    left?: string;
    right?: string;
    key?: number;
  }>({});

  useEffect(() => {
    const onHash = () => {
      setSelected(getToolFromHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [getToolFromHash]);

  useEffect(() => {
    if (seed?.tab) {
      const target: ToolSidebarItemId =
        seed.tab === 'toolbox' ? 'toolbox-jwt' : seed.tab;
      selectTool(target);
    }
  }, [seed?.key, seed?.tab, selectTool]);

  const filteredCategories = useMemo(() => {
    const q = hubQuery.trim().toLowerCase();
    if (!q) return CATEGORIES;
    return CATEGORIES.map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          i.desc.toLowerCase().includes(q) ||
          i.id.toLowerCase().includes(q)
      ),
    })).filter((cat) => cat.items.length > 0);
  }, [hubQuery]);

  const copyShortcutUrl = (id: ToolSidebarItemId) => {
    const url = `${window.location.origin}${window.location.pathname}#/tools/${id}`;
    void navigator.clipboard.writeText(url);
    notify(`Copied shortcut URL: #/tools/${id}`, 'success');
  };

  return (
    <div className="flex flex-1 overflow-hidden bg-zinc-950">
      {!isFullscreen && (
      <CollapsibleSidePanel title="Developer Tools" widthClass="w-60">
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          <button
            type="button"
            onClick={() => selectTool('hub')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
              selected === 'hub'
                ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium">All Tools</div>
              <div className="truncate text-[10px] text-zinc-500">
                Dashboard & shortcuts
              </div>
            </div>
          </button>

          {favorites.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                <Star className="h-3 w-3 fill-amber-400" />
                <span>Pinned</span>
              </div>
              <div className="space-y-1">
                {allItems
                  .filter((i) => favorites.includes(i.id))
                  .map((item) => {
                    const Icon = item.icon;
                    const active = selected === item.id;
                    return (
                      <button
                        key={`pin-${item.id}`}
                        type="button"
                        onClick={() => selectTool(item.id)}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                          active
                            ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                            : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {CATEGORIES.map((cat) => (
            <div key={cat.title}>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {cat.title}
              </div>
              <div className="space-y-1">
                {cat.items.map((item) => {
                  const Icon = item.icon;
                  const active = selected === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTool(item.id)}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                        active
                          ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                          : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">
                          {item.label}
                        </div>
                        <div className="truncate text-[10px] text-zinc-500">
                          {item.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </CollapsibleSidePanel>
      )}

      <div className="flex flex-1 flex-col overflow-hidden">
        {selected !== 'hub' && activeToolMeta && (
          <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950 px-4 py-1.5">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => selectTool('hub')}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Tools</span>
              </button>
              <span className="text-zinc-600">/</span>
              <span className="font-semibold text-zinc-100">
                {activeToolMeta.label}
              </span>
              <span className="hidden font-mono text-[10px] text-zinc-500 sm:inline">
                #/tools/{activeToolMeta.id}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyShortcutUrl(activeToolMeta.id)}
                data-tooltip="Copy direct shortcut URL"
                className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <Link2 className="h-3 w-3" />
                Copy Link
              </button>
              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  data-tooltip="Toggle Full Screen (Alt+F)"
                  className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition ${
                    isFullscreen
                      ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="h-3 w-3" />
                      Exit Full Screen
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3 w-3" />
                      Full Screen
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
        {selected === 'hub' && (
          <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto max-w-5xl space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-zinc-100">
                    Developer Tools Dashboard
                  </h1>
                  <p className="text-xs text-zinc-400">
                    Launch any tool or copy its direct <code className="text-indigo-400">#/tools/&lt;name&gt;</code> shortcut URL for browser bookmarks.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={hubQuery}
                      onChange={(e) => setHubQuery(e.target.value)}
                      placeholder="Search tools..."
                      className="w-60 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  {onToggleFullscreen && (
                    <button
                      type="button"
                      onClick={onToggleFullscreen}
                      data-tooltip="Toggle Full Screen (Alt+F)"
                      className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="h-3.5 w-3.5" />
                      ) : (
                        <Maximize2 className="h-3.5 w-3.5" />
                      )}
                      <span>{isFullscreen ? 'Exit Full' : 'Full Screen'}</span>
                    </button>
                  )}
                </div>
              </div>

              {!hubQuery.trim() && (favorites.length > 0 || recentTools.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
                  {favorites.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                        <Star className="h-3 w-3 fill-amber-400" />
                        Pinned:
                      </span>
                      {allItems
                        .filter((i) => favorites.includes(i.id))
                        .map((item) => (
                          <button
                            key={`fav-chip-${item.id}`}
                            type="button"
                            onClick={() => selectTool(item.id)}
                            className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200 [html.light_&]:text-amber-800 hover:bg-amber-500/20"
                          >
                            {item.label}
                          </button>
                        ))}
                    </div>
                  )}
                  {recentTools.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Recent:
                      </span>
                      {recentTools
                        .map((id) => allItems.find((i) => i.id === id))
                        .filter((x): x is NonNullable<typeof x> => Boolean(x))
                        .slice(0, 4)
                        .map((item) => (
                          <button
                            key={`rec-chip-${item.id}`}
                            type="button"
                            onClick={() => selectTool(item.id)}
                            className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300 hover:border-indigo-500/40 hover:text-indigo-300"
                          >
                            {item.label}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {filteredCategories.map((cat) => (
                <div key={cat.title} className="space-y-2.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    {cat.title}
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {cat.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.id}
                          onClick={() => selectTool(item.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              selectTool(item.id);
                            }
                          }}
                          className="group flex cursor-pointer flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 transition hover:border-indigo-500/50 hover:bg-zinc-900"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div className="rounded-lg bg-indigo-500/15 p-2 text-indigo-400">
                                <Icon className="h-4 w-4" />
                              </div>
                              <div>
                                <div className="text-xs font-semibold text-zinc-100 group-hover:text-indigo-300">
                                  {item.label}
                                </div>
                                <div className="text-[11px] text-zinc-400">
                                  {item.desc}
                                </div>
                              </div>
                            </div>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 opacity-0 transition group-hover:opacity-100" />
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-2.5">
                            <span className="font-mono text-[10px] text-zinc-500">
                              #/tools/{item.id}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleFavorite(item.id);
                                }}
                                data-tooltip={
                                  favorites.includes(item.id)
                                    ? 'Unpin from Favorites'
                                    : 'Pin to Favorites'
                                }
                                className={`rounded border p-1 transition ${
                                  favorites.includes(item.id)
                                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                                    : 'border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-amber-400'
                                }`}
                              >
                                <Star
                                  className={`h-3 w-3 ${
                                    favorites.includes(item.id) ? 'fill-amber-400' : ''
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyShortcutUrl(item.id);
                                }}
                                data-tooltip="Copy direct shortcut URL"
                                className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-indigo-500/40 hover:text-indigo-300"
                              >
                                <Link2 className="h-3 w-3" />
                                Copy Link
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center bg-zinc-950 text-xs text-zinc-400">
              Loading tool...
            </div>
          }
        >
        {selected === 'browser-recorder' && (
          <BrowserRecorderPanel project={project} />
        )}
        {selected === 'shadow-replay' && (
          <ShadowReplayPanel
            project={project}
            onOpenDeepDiff={(leftText, rightText) => {
              setDiffSeed({ left: leftText, right: rightText, key: Date.now() });
              selectTool('diff');
            }}
          />
        )}
        {selected === 'live-sequence' && <LiveSequencePanel project={project} />}
        {selected === 'contract-guard' && <ContractGuardPanel />}
        {selected === 'architecture-designer' && (
          <ArchitectureDesigner project={project} />
        )}
        {selected === 'service-bus-emulator' && <ServiceBusEmulator />}
        {selected === 'diagrams' && (
          <DiagramStudio
            project={project}
            initialFlowId={seed?.flowId}
            seedKey={seed?.key}
          />
        )}
        {selected === 'md-preview' && <MarkdownPreviewPanel />}
        {selected === 'json-preview' && <JsonPreviewPanel />}
        {selected === 'json-query' && (
          <JsonQueryPanel initialJson={seed?.jsonText} seedKey={seed?.key} />
        )}
        {selected === 'diff' && (
          <DeepDiffStudio
            initialLeft={diffSeed.left ?? seed?.diffLeft}
            initialRight={diffSeed.right ?? seed?.diffRight}
            seedKey={diffSeed.key ?? seed?.key}
          />
        )}
        {selected === 'folder-compare' && (
          <FolderComparePanel
            defaultLeftPath={project.folderPath}
            onOpenDeepDiff={(leftText, rightText) => {
              setDiffSeed({ left: leftText, right: rightText, key: Date.now() });
              selectTool('diff');
            }}
          />
        )}
        {selected === 'json' && (
          <JsonExplorer initialJson={seed?.jsonText} seedKey={seed?.key} />
        )}
        {selected === 'data-format' && <DataFormatLab />}
        {selected === 'regex-cron' && <RegexCronLab />}
        {(selected === 'toolbox' ||
          selected === 'toolbox-jwt' ||
          selected === 'toolbox-conv') && (
          <DevToolboxModal
            inline
            activeRequest={activeRequest}
            initialTab={selected === 'toolbox-conv' ? 'converters' : 'jwt'}
          />
        )}
        </Suspense>
      </div>
    </div>
  );
}
