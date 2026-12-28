import {
  Activity,
  ArrowUpRight,
  Braces,
  CheckSquare,
  Chrome,
  Code2,
  Database,
  Eye,
  FileCode2,
  FileText,
  FolderSearch,
  GitCompare,
  GitCompareArrows,
  ImageDown,
  Inbox,
  KeyRound,
  Layers,
  LayoutGrid,
  Link2,
  Mail,
  Maximize2,
  Minimize2,
  Network,
  Palette,
  QrCode,
  RefreshCw,
  Regex,
  ScrollText,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  StickyNote,
  Table,
  Table2,
  Type,
  Webhook,
  Workflow,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { HttpRequestItem, ProjectData } from '../../shared/types';
import type { ToolsSeed, WorkbenchTabId } from '../../shared/workbenchTypes';
import { api } from '../api';
import { useContextProvider } from '../components/ContextMenuProvider';
import { useToast } from '../components/ToastProvider';
import { CollapsibleSidePanel } from '../components/shared/CollapsibleSidePanel';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import {
  buildShareableToolUrl,
  hydrateToolStateFromHash,
} from '../state/toolStateStore';
import { UNIFIED_CATEGORIES, UNIFIED_TOOLS, usePinnedTools, type UnifiedToolDef } from '../toolRegistry';

const DevToolboxModal = lazy(() =>
  import('../tools/dev-toolbox').then((m) => ({ default: m.DevToolboxModal }))
);
const ContractGuardPanel = lazy(() =>
  import('../tools/contract-guard').then((m) => ({
    default: m.ContractGuardPanel,
  }))
);
const BrowserRecorderPanel = lazy(() =>
  import('../tools/browser-recorder').then((m) => ({
    default: m.BrowserRecorderPanel,
  }))
);
const DataFormatLab = lazy(() =>
  import('../tools/data-format').then((m) => ({
    default: m.DataFormatLab,
  }))
);
const CodeFormatter = lazy(() =>
  import('../tools/code-formatter').then((m) => ({
    default: m.CodeFormatter,
  }))
);
const SmtpCatcherPanel = lazy(() =>
  import('../tools/smtp-catcher').then((m) => ({
    default: m.SmtpCatcherPanel,
  }))
);
const WebhookCatcherPanel = lazy(() =>
  import('../tools/webhook-catcher').then((m) => ({
    default: m.WebhookCatcherPanel,
  }))
);
const FakeDataGenerator = lazy(() =>
  import('../tools/fake-data').then((m) => ({
    default: m.FakeDataGenerator,
  }))
);
const HarCurlAnalyzer = lazy(() =>
  import('../tools/har-curl-analyzer').then((m) => ({
    default: m.HarCurlAnalyzer,
  }))
);
const DeepDiffStudio = lazy(() =>
  import('../tools/deep-diff').then((m) => ({
    default: m.DeepDiffStudio,
  }))
);
const DiagramStudio = lazy(() =>
  import('../tools/diagrams').then((m) => ({
    default: m.DiagramStudio,
  }))
);
const ArchitectureDesigner = lazy(() =>
  import('../tools/architecture-designer').then((m) => ({
    default: m.ArchitectureDesigner,
  }))
);
const ServiceBusEmulator = lazy(() =>
  import('../tools/service-bus-emulator').then((m) => ({
    default: m.ServiceBusEmulator,
  }))
);
const FolderComparePanel = lazy(() =>
  import('../tools/folder-compare').then((m) => ({
    default: m.FolderComparePanel,
  }))
);
const JsonExplorer = lazy(() =>
  import('../tools/json-explorer').then((m) => ({
    default: m.JsonExplorer,
  }))
);
const JsonPreviewPanel = lazy(() =>
  import('../tools/json-preview').then((m) => ({
    default: m.JsonPreviewPanel,
  }))
);
const JsonQueryPanel = lazy(() =>
  import('../tools/json-query').then((m) => ({
    default: m.JsonQueryPanel,
  }))
);
const LiveSequencePanel = lazy(() =>
  import('../tools/live-sequence').then((m) => ({
    default: m.LiveSequencePanel,
  }))
);
const MarkdownPreviewPanel = lazy(() =>
  import('../tools/markdown-preview').then((m) => ({
    default: m.MarkdownPreviewPanel,
  }))
);
const RegexCronLab = lazy(() =>
  import('../tools/regex-cron').then((m) => ({
    default: m.RegexCronLab,
  }))
);
const ShadowReplayPanel = lazy(() =>
  import('../tools/shadow-replay').then((m) => ({
    default: m.ShadowReplayPanel,
  }))
);
const SvgColorStudio = lazy(() =>
  import('../tools/svg-color-studio').then((m) => ({
    default: m.SvgColorStudio,
  }))
);
const ImageCompressorPanel = lazy(() =>
  import('../tools/image-compressor').then((m) => ({
    default: m.ImageCompressorPanel,
  }))
);
const JsonToSqlPanel = lazy(() =>
  import('../tools/json-to-sql').then((m) => ({
    default: m.JsonToSqlPanel,
  }))
);
const StackTraceAnalyzerPanel = lazy(() =>
  import('../tools/stack-trace-analyzer').then((m) => ({
    default: m.StackTraceAnalyzerPanel,
  }))
);
const ImageColorPickerPanel = lazy(() =>
  import('../tools/image-color-picker').then((m) => ({
    default: m.ImageColorPickerPanel,
  }))
);
const TimezoneConverterPanel = lazy(() =>
  import('../tools/timezone-converter').then((m) => ({
    default: m.TimezoneConverterPanel,
  }))
);
const QrStudioPanel = lazy(() =>
  import('../tools/qr-studio').then((m) => ({
    default: m.QrStudioPanel,
  }))
);
const TextTransformerLab = lazy(() =>
  import('../tools/text-transformer').then((m) => ({
    default: m.TextTransformerLab,
  }))
);
const LogViewerPanel = lazy(() =>
  import('../tools/log-viewer').then((m) => ({
    default: m.LogViewerPanel,
  }))
);
const GitHelperTool = lazy(() =>
  import('../tools/git-helper').then((m) => ({
    default: m.GitHelperTool,
  }))
);
const SmartNotesPanel = lazy(() =>
  import('../tools/smart-notes').then((m) => ({
    default: m.SmartNotesPanel,
  }))
);
const ReleaseChecklistPanel = lazy(() =>
  import('../tools/release-checklist').then((m) => ({
    default: m.ReleaseChecklistPanel,
  }))
);
const TableDesignerPanel = lazy(() =>
  import('../tools/table-designer').then((m) => ({
    default: m.TableDesignerPanel,
  }))
);
const PortInspectorPanel = lazy(() =>
  import('../tools/port-inspector').then((m) => ({
    default: m.PortInspectorPanel,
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
  | 'code-formatter'
  | 'smtp-catcher'
  | 'webhook-catcher'
  | 'fake-data'
  | 'har-curl-analyzer'
  | 'table-designer'
  | 'smart-notes'
  | 'release-checklist'
  | 'port-inspector'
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
        label: 'JSON \u2192 Code (C# / TS / Py / Go / Java / SQL / YAML)',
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
        label: 'Data Converter',
        desc: 'Convert between JSON, CSV, MD Table, YAML & SQL',
        icon: Table2,
      },
      {
        id: 'code-formatter',
        label: 'Code & Data Formatter',
        desc: 'Format & minify JSON, SQL, XML/HTML, CSS & YAML',
        icon: Sparkles,
      },
      {
        id: 'smtp-catcher',
        label: 'SMTP / Email Catcher',
        desc: 'Local SMTP server to capture & preview emails',
        icon: Mail,
      },
      {
        id: 'webhook-catcher',
        label: 'Webhook & Callback Catcher',
        desc: 'Local RequestBin endpoints with HMAC verification & replay',
        icon: Webhook,
      },
      {
        id: 'fake-data',
        label: 'Fake Data & Seed Gen',
        desc: 'Generate realistic JSON, CSV & SQL seed datasets',
        icon: Database,
      },
      {
        id: 'har-curl-analyzer',
        label: 'HAR & cURL Analyzer',
        desc: 'Inspect HAR waterfalls & parse batch cURL commands',
        icon: FileCode2,
      },
    ],
  },
  {
    title: 'SQL & Database',
    items: [
      {
        id: 'table-designer',
        label: 'Database Table Designer',
        desc: 'Design SQL tables, relationships, JOIN queries & ER diagrams',
        icon: Table,
      },
      {
        id: 'json-to-sql',
        label: 'JSON to SQL Insert',
        desc: 'Map JSON arrays to multi-dialect SQL INSERTs & bulk dummy data',
        icon: Database,
      },
    ],
  },
  {
    title: 'Architecture & Docs',
    items: [
      {
        id: 'smart-notes',
        label: 'Smart Dev Notes & Runbooks',
        desc: 'Markdown notes, checklists, tags & runbooks',
        icon: StickyNote,
      },
      {
        id: 'release-checklist',
        label: 'Release & PR Checklist',
        desc: 'Workspace-scoped release checklists with priorities & progress',
        icon: CheckSquare,
      },
      {
        id: 'port-inspector',
        label: 'Local Port & Process Inspector',
        desc: 'Inspect active local ports/PIDs, ping TCP & stop processes',
        icon: Network,
      },
      {
        id: 'svg-color-studio',
        label: 'SVG, Base64 & Color',
        desc: 'SVG preview/JSX, image Base64 & WCAG contrast',
        icon: Palette,
      },
      {
        id: 'image-compressor',
        label: 'Image Size Reducer',
        desc: 'Compress & resize PNG, JPEG, WebP images locally in browser',
        icon: ImageDown,
      },
      {
        id: 'text-transformer',
        label: 'Text & Case Transformer',
        desc: 'Dedupe, sort, case convert, SQL IN & extractors',
        icon: Type,
      },
      {
        id: 'log-viewer',
        label: 'Log & NDJSON Viewer',
        desc: 'Filter logs by level, parse NDJSON & stack traces',
        icon: ScrollText,
      },
      {
        id: 'git-helper',
        label: 'Git Helper',
        desc: 'Draft commit messages, PR descriptions & release notes',
        icon: GitCompare,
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
      {
        id: 'stack-trace-analyzer',
        label: 'Stack Trace Analyzer',
        desc: 'Stack Trace Analyzer developer tool',
        icon: Sparkles,
      },
      {
        id: 'image-color-picker',
        label: 'Image Color Picker',
        desc: 'Image Color Picker developer tool',
        icon: Sparkles,
      },
      {
        id: 'timezone-converter',
        label: 'Timezone & Timestamp',
        desc: 'Timezone & Timestamp developer tool',
        icon: Sparkles,
      },
      {
        id: 'qr-studio',
        label: 'QR Code Studio',
        desc: 'Generate PNG/SVG QR codes & decode QR images locally',
        icon: QrCode,
      },
    ],
  },
];

export function ToolsPage({
  project,
  seed,
  activeRequest,
  isFullscreen = false,
}: {
  project: ProjectData;
  seed?: ToolsSeed | null;
  activeRequest?: HttpRequestItem | null;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}) {
  const { notify } = useToast();
  const [hubQuery, setHubQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [favorites, toggleFavorite] = usePinnedTools();
  const [recentTools, setRecentTools] = useState<string[]>([]);

  useEffect(() => {
    void api.bootstrap().then(({ config: cfg }) => {
      if (Array.isArray(cfg.settings?.recentTools)) {
        setRecentTools(cfg.settings.recentTools);
      }
    }).catch(() => {});
  }, []);

  const persistRecent = useCallback((next: string[]) => {
    void api.bootstrap().then(({ config: cfg }) =>
      api.saveConfig({
        ...cfg,
        settings: { ...(cfg.settings ?? {}), recentTools: next } as typeof cfg.settings,
      })
    ).catch(() => {});
  }, []);

  const allItems = UNIFIED_TOOLS;

  const validWorkbenchToolIds = useMemo(
    () => new Set<string>(CATEGORIES.flatMap((c) => c.items.map((i) => i.id))),
    []
  );

  const getToolFromHash = useCallback((): ToolSidebarItemId | 'hub' => {
    const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
    if (raw.startsWith('tools/')) {
      const sub = raw.slice('tools/'.length);
      if (validWorkbenchToolIds.has(sub)) return sub as ToolSidebarItemId;
    }
    return 'hub';
  }, [validWorkbenchToolIds]);

  const [selected, setSelected] = useState<ToolSidebarItemId | 'hub'>(() => {
    hydrateToolStateFromHash();
    if (seed?.tab) {
      return seed.tab === 'toolbox' ? 'toolbox-jwt' : seed.tab;
    }
    return getToolFromHash();
  });

  const [visitedTools, setVisitedTools] = useState<Set<ToolSidebarItemId>>(() =>
    selected !== 'hub' ? new Set([selected]) : new Set()
  );
  useEffect(() => {
    if (selected === 'hub') return;
    setVisitedTools((prev) => {
      const next = new Set(prev);
      if (next.has(selected)) next.delete(selected);
      next.add(selected);
      while (next.size > 3) {
        const oldest = next.values().next().value;
        if (oldest !== undefined) next.delete(oldest);
        else break;
      }
      return next;
    });
  }, [selected]);

  const activeToolMeta = useMemo(
    () => UNIFIED_TOOLS.find((i) => i.id === selected) ?? null,
    [selected]
  );

  const openUnifiedTool = useCallback((tool: UnifiedToolDef) => {
    setRecentTools((prev) => {
      const next = [tool.id, ...prev.filter((x) => x !== tool.id)].slice(0, 6);
      persistRecent(next);
      return next;
    });
    window.location.hash = `#/${tool.route}`;
    if (tool.route.startsWith('tools/')) {
      setSelected(tool.id as ToolSidebarItemId);
    }
  }, [persistRecent]);

  const selectTool = useCallback((id: ToolSidebarItemId | 'hub') => {
    setSelected(id);
    window.location.hash = id === 'hub' ? '#/tools' : `#/tools/${id}`;
    if (id !== 'hub') {
      setRecentTools((prev) => {
        const next = [id, ...prev.filter((x) => x !== id)].slice(0, 6);
        persistRecent(next);
        return next;
      });
    }
  }, [persistRecent]);

  const [localSeed, setLocalSeed] = useState<{
    tab: ToolSidebarItemId;
    jsonText?: string;
    key: number;
  } | null>(null);

  const effectiveSeed = useMemo(() => {
    if (localSeed && (!seed || localSeed.key >= seed.key)) return localSeed;
    return seed ?? null;
  }, [localSeed, seed]);

  const handoffToTool = useCallback(
    (tab: ToolSidebarItemId, jsonText?: string) => {
      setLocalSeed({ tab, jsonText, key: Date.now() });
      selectTool(tab);
    },
    [selectTool]
  );

  const [diffSeed, setDiffSeed] = useState<{
    left?: string;
    right?: string;
    key?: number;
  }>({});
  const { getContextMenuProps } = useContextProvider();

  useEffect(() => {
    const onHash = () => {
      const hydrated = hydrateToolStateFromHash();
      if (hydrated?.hydrated) {
        notify('Loaded shared tool data from link', 'success');
      }
      setSelected(getToolFromHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [getToolFromHash, notify]);

  useEffect(() => {
    if (seed?.tab) {
      const target: ToolSidebarItemId =
        seed.tab === 'toolbox' ? 'toolbox-jwt' : seed.tab;
      selectTool(target);
    }
  }, [seed?.key, seed?.tab, selectTool]);

  const filteredCategories = useMemo(() => {
    const q = hubQuery.trim().toLowerCase();
    return UNIFIED_CATEGORIES.filter(
      (cat) => activeCategory === 'ALL' || cat === activeCategory
    )
      .map((title) => ({
        title,
        items: UNIFIED_TOOLS.filter(
          (i) =>
            i.category === title &&
            (!q ||
              i.label.toLowerCase().includes(q) ||
              i.desc.toLowerCase().includes(q) ||
              i.id.toLowerCase().includes(q) ||
              i.category.toLowerCase().includes(q))
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [hubQuery, activeCategory]);

  const copyShortcutUrl = (route: string, toolId?: string) => {
    const clean = route.replace(/^#\/?/, '');
    const url = toolId
      ? buildShareableToolUrl(clean, toolId)
      : `${window.location.origin}${window.location.pathname}#/${clean}`;
    void navigator.clipboard.writeText(url);
    notify(
      toolId ? 'Copied shareable link with current tool data' : `Copied shortcut URL: #/${clean}`,
      'success'
    );
  };

  return (
    <div className="flex flex-1 overflow-hidden bg-zinc-950">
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
                <span>All Tools</span>
              </button>
              <span className="text-zinc-600">/</span>
              <span className="font-semibold text-zinc-100">
                {activeToolMeta.label}
              </span>
              <span className="hidden font-mono text-[10px] text-zinc-500 sm:inline">
                #/{activeToolMeta.route}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyShortcutUrl(activeToolMeta.route, activeToolMeta.id)}
                data-tooltip="Copy shareable URL with current tool data"
                className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <Link2 className="h-3 w-3" />
                Copy Link
              </button>
            </div>
          </div>
        )}
        {selected === 'hub' && (
          <div className="flex-1 overflow-y-auto p-6">
            <div className="w-full space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-zinc-100">
                    DevForge Tools Hub
                  </h1>
                  <p className="text-xs text-zinc-400">
                    All API studios, cloud emulators, architecture &amp; developer utilities in one place. Star any tool to pin it to the top bar.
                  </p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={hubQuery}
                    onChange={(e) => setHubQuery(e.target.value)}
                    placeholder={`Search all ${UNIFIED_TOOLS.length} tools...`}
                    className="w-64 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', ...UNIFIED_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                      activeCategory === cat
                        ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-300'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {cat === 'ALL' ? `All (${UNIFIED_TOOLS.length})` : cat}
                  </button>
                ))}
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
                            onClick={() => openUnifiedTool(item)}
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
                            onClick={() => openUnifiedTool(item)}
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
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {cat.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.id}
                          onClick={() => openUnifiedTool(item)}
                          {...getContextMenuProps([
                            {
                              title: item.label,
                              items: [
                                {
                                  id: `hub-open-${item.id}`,
                                  label: 'Open Tool',
                                  onClick: () => openUnifiedTool(item),
                                },
                                {
                                  id: `hub-pin-${item.id}`,
                                  label: favorites.includes(item.id) ? 'Unpin from Top Bar' : 'Pin to Top Bar',
                                  onClick: () => toggleFavorite(item.id),
                                },
                                {
                                  id: `hub-copy-${item.id}`,
                                  label: 'Copy Tool Link',
                                  onClick: () => {
                                    const url = `${window.location.origin}${window.location.pathname}#/${item.route}`;
                                    void navigator.clipboard.writeText(url);
                                    notify(`Copied #/${item.route}`, 'success');
                                  },
                                },
                              ],
                            },
                          ])}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openUnifiedTool(item);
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
                              #/{item.route}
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
                                  copyShortcutUrl(item.route);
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
        <Suspense fallback={<LoadingSpinner label="Loading tool..." />}>
        {visitedTools.has('browser-recorder') && (
          <div className={selected === 'browser-recorder' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <BrowserRecorderPanel project={project} />
          </div>
        )}
        {visitedTools.has('shadow-replay') && (
          <div className={selected === 'shadow-replay' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <ShadowReplayPanel
              project={project}
              onOpenDeepDiff={(leftText, rightText) => {
                setDiffSeed({ left: leftText, right: rightText, key: Date.now() });
                selectTool('diff');
              }}
            />
          </div>
        )}
        {visitedTools.has('live-sequence') && (
          <div className={selected === 'live-sequence' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <LiveSequencePanel project={project} />
          </div>
        )}
        {visitedTools.has('contract-guard') && (
          <div className={selected === 'contract-guard' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <ContractGuardPanel />
          </div>
        )}
        {visitedTools.has('architecture-designer') && (
          <div className={selected === 'architecture-designer' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <ArchitectureDesigner project={project} />
          </div>
        )}
        {visitedTools.has('service-bus-emulator') && (
          <div className={selected === 'service-bus-emulator' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <ServiceBusEmulator />
          </div>
        )}
        {visitedTools.has('diagrams') && (
          <div className={selected === 'diagrams' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <DiagramStudio
              project={project}
              initialFlowId={seed?.flowId}
              seedKey={seed?.key}
            />
          </div>
        )}
        {visitedTools.has('md-preview') && (
          <div className={selected === 'md-preview' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <MarkdownPreviewPanel />
          </div>
        )}
        {visitedTools.has('json-preview') && (
          <div className={selected === 'json-preview' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <JsonPreviewPanel
              seedJson={effectiveSeed?.tab === 'json-preview' ? effectiveSeed.jsonText : undefined}
              seedKey={effectiveSeed?.key}
            />
          </div>
        )}
        {visitedTools.has('json-query') && (
          <div className={selected === 'json-query' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <JsonQueryPanel initialJson={seed?.jsonText} seedKey={seed?.key} />
          </div>
        )}
        {visitedTools.has('diff') && (
          <div className={selected === 'diff' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <DeepDiffStudio
              initialLeft={diffSeed.left ?? seed?.diffLeft}
              initialRight={diffSeed.right ?? seed?.diffRight}
              seedKey={diffSeed.key ?? seed?.key}
            />
          </div>
        )}
        {visitedTools.has('folder-compare') && (
          <div className={selected === 'folder-compare' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <FolderComparePanel
              defaultLeftPath={project.folderPath}
              onOpenDeepDiff={(leftText, rightText) => {
                setDiffSeed({ left: leftText, right: rightText, key: Date.now() });
                selectTool('diff');
              }}
            />
          </div>
        )}
        {visitedTools.has('json') && (
          <div className={selected === 'json' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <JsonExplorer initialJson={seed?.jsonText} seedKey={seed?.key} />
          </div>
        )}
        {visitedTools.has('data-format') && (
          <div className={selected === 'data-format' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <DataFormatLab />
          </div>
        )}
        {visitedTools.has('code-formatter') && (
          <div className={selected === 'code-formatter' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <CodeFormatter />
          </div>
        )}
        {visitedTools.has('smtp-catcher') && (
          <div className={selected === 'smtp-catcher' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <SmtpCatcherPanel />
          </div>
        )}
        {visitedTools.has('webhook-catcher') && (
          <div className={selected === 'webhook-catcher' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <WebhookCatcherPanel
              onOpenInJsonPreview={(json) => handoffToTool('json-preview', json)}
            />
          </div>
        )}
        {visitedTools.has('fake-data') && (
          <div className={selected === 'fake-data' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <FakeDataGenerator
              onSendToJsonSql={(json) => handoffToTool('json-to-sql', json)}
            />
          </div>
        )}
        {visitedTools.has('har-curl-analyzer') && (
          <div className={selected === 'har-curl-analyzer' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <HarCurlAnalyzer project={project} />
          </div>
        )}
        {visitedTools.has('table-designer') && (
          <div className={selected === 'table-designer' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <TableDesignerPanel />
          </div>
        )}
        {visitedTools.has('smart-notes') && (
          <div className={selected === 'smart-notes' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <SmartNotesPanel />
          </div>
        )}
        {visitedTools.has('release-checklist') && (
          <div className={selected === 'release-checklist' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <ReleaseChecklistPanel />
          </div>
        )}
        {visitedTools.has('port-inspector') && (
          <div className={selected === 'port-inspector' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <PortInspectorPanel />
          </div>
        )}
        {visitedTools.has('svg-color-studio') && (
          <div className={selected === 'svg-color-studio' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <SvgColorStudio
              seedSvg={effectiveSeed?.tab === 'svg-color-studio' ? effectiveSeed.jsonText : undefined}
              seedKey={effectiveSeed?.key}
            />
          </div>
        )}
        {visitedTools.has('image-compressor') && (
          <div className={selected === 'image-compressor' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <ImageCompressorPanel />
          </div>
        )}
        {visitedTools.has('json-to-sql') && (
          <div className={selected === 'json-to-sql' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <JsonToSqlPanel
              seedJson={effectiveSeed?.tab === 'json-to-sql' ? effectiveSeed.jsonText : undefined}
              seedKey={effectiveSeed?.key}
            />
          </div>
        )}
        {visitedTools.has('stack-trace-analyzer') && (
          <div className={selected === 'stack-trace-analyzer' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <StackTraceAnalyzerPanel
              seedTrace={effectiveSeed?.tab === 'stack-trace-analyzer' ? effectiveSeed.jsonText : undefined}
              seedKey={effectiveSeed?.key}
            />
          </div>
        )}
        {visitedTools.has('image-color-picker') && (
          <div className={selected === 'image-color-picker' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <ImageColorPickerPanel
              onCheckContrast={(hex) => handoffToTool('svg-color-studio', hex)}
            />
          </div>
        )}
        {visitedTools.has('timezone-converter') && (
          <div className={selected === 'timezone-converter' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <TimezoneConverterPanel />
          </div>
        )}
        {visitedTools.has('qr-studio') && (
          <div className={selected === 'qr-studio' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <QrStudioPanel />
          </div>
        )}
        {visitedTools.has('text-transformer') && (
          <div className={selected === 'text-transformer' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <TextTransformerLab />
          </div>
        )}
        {visitedTools.has('log-viewer') && (
          <div className={selected === 'log-viewer' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <LogViewerPanel />
          </div>
        )}
        {visitedTools.has('git-helper') && (
          <div className={selected === 'git-helper' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <GitHelperTool />
          </div>
        )}
        {visitedTools.has('regex-cron') && (
          <div className={selected === 'regex-cron' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <RegexCronLab />
          </div>
        )}
        {(visitedTools.has('toolbox') ||
          visitedTools.has('toolbox-jwt') ||
          visitedTools.has('toolbox-conv')) && (
          <div
            className={
              selected === 'toolbox' || selected === 'toolbox-jwt' || selected === 'toolbox-conv'
                ? 'flex flex-1 min-h-0 flex-col overflow-hidden'
                : 'hidden'
            }
          >
            <DevToolboxModal
              inline
              activeRequest={activeRequest}
              initialTab={selected === 'toolbox-conv' ? 'converters' : 'jwt'}
              seedJwt={seed?.tab === 'toolbox' || seed?.tab === 'toolbox-jwt' ? seed.jsonText : undefined}
              seedKey={seed?.key}
            />
          </div>
        )}
        </Suspense>
      </div>
    </div>
  );
}
