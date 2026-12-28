import {
  Activity,
  Camera,
  ChevronDown,
  Cloud,
  Cookie,
  Cpu,
  FileCode2,
  FolderGit2,
  FolderOpen,
  Gauge,
  GitBranch,
  Globe,
  LayoutGrid,
  ListChecks,
  Maximize2,
  Minimize2,
  Moon,
  Pin,
  PinOff,
  Plus,
  Radio,
  Replace,
  Search,
  Send,
  Settings,
  Sun,
  Terminal,
  Trash2,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type {
  Collection,
  CollectionFolder,
  ConsoleLogEntry,
  ExecuteResponsePayload,
  GlobalConfig,
  HistoryEntry,
  HttpRequestItem,
  ProjectData,
  ProjectMeta,
} from '../shared/types';
import type { ToolsSeed } from '../shared/workbenchTypes';
import type { WorkbenchTabId } from '../shared/workbenchTypes';
import { api } from './api';
import { getUiSession, saveUiSession } from './api/toolHistoryApi';
import {
  exportAllToolState,
  hydrateAllToolState,
  subscribeAllToolState,
} from './state/toolStateStore';
const CollectionEditor = lazy(() =>
  import('./components/CollectionEditor').then((m) => ({ default: m.CollectionEditor }))
);
import { ContextMenuProvider, useAppContextMenu } from './components/ContextMenuProvider';
import { ConfirmDialog, PromptDialog } from './components/Dialogs';
const FolderEditor = lazy(() =>
  import('./components/FolderEditor').then((m) => ({ default: m.FolderEditor }))
);
const RequestEditor = lazy(() =>
  import('./components/RequestEditor').then((m) => ({ default: m.RequestEditor }))
);
import { ResizableSplit } from './components/ResizableSplit';
const ResponseViewer = lazy(() =>
  import('./components/ResponseViewer').then((m) => ({ default: m.ResponseViewer }))
);
import { ClipboardDetector } from './components/ClipboardDetector';
import { GlobalRichTooltip } from './components/shared/GlobalRichTooltip';
import { LoadingSpinner } from './components/shared/LoadingSpinner';
import { AppSelect, Button, Input } from './components/shared/ui';
import { useClipboard, useEscapeKey } from './hooks';
import { methodColor, Sidebar } from './components/Sidebar';
import { useToast } from './components/ToastProvider';
import { realtimeClient, useRealtimeEvent, useRealtimeStatus } from './realtime';
import { UNIFIED_CATEGORIES, UNIFIED_TOOLS, usePinnedTools } from './toolRegistry';

const EnvironmentsPage = lazy(() =>
  import('./pages/EnvironmentsPage').then((m) => ({ default: m.EnvironmentsPage }))
);
const FlowsPage = lazy(() =>
  import('./tools/flows').then((m) => ({ default: m.FlowsPage }))
);
const GrpcPage = lazy(() =>
  import('./tools/grpc').then((m) => ({ default: m.GrpcPage }))
);
const LoadTestPage = lazy(() =>
  import('./tools/load-test').then((m) => ({ default: m.LoadTestPage }))
);
const McpPage = lazy(() =>
  import('./tools/mcp').then((m) => ({ default: m.McpPage }))
);
const MockPage = lazy(() =>
  import('./tools/mock').then((m) => ({ default: m.MockPage }))
);
const MonitorsPage = lazy(() =>
  import('./tools/monitors').then((m) => ({ default: m.MonitorsPage }))
);
const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage }))
);
const RunnerPage = lazy(() =>
  import('./tools/runner').then((m) => ({ default: m.RunnerPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const WsPage = lazy(() =>
  import('./tools/ws').then((m) => ({ default: m.WsPage }))
);
const ToolsPage = lazy(() =>
  import('./pages/ToolsPage').then((m) => ({ default: m.ToolsPage }))
);
const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const CookieJarDrawer = lazy(() =>
  import('./components/CookieJarDrawer').then((m) => ({ default: m.CookieJarDrawer }))
);
const DevToolboxModal = lazy(() =>
  import('./tools/dev-toolbox').then((m) => ({ default: m.DevToolboxModal }))
);
const FindReplaceModal = lazy(() =>
  import('./components/FindReplaceModal').then((m) => ({ default: m.FindReplaceModal }))
);
const LoadTestModal = lazy(() =>
  import('./components/LoadTestModal').then((m) => ({ default: m.LoadTestModal }))
);
const ImportModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.ImportModal }))
);
const ProxyCaptureDrawer = lazy(() =>
  import('./components/ProxyCaptureDrawer').then((m) => ({ default: m.ProxyCaptureDrawer }))
);

type AppPage =
  | 'home'
  | 'about'
  | 'http'
  | 'flows'
  | 'mcp'
  | 'ws'
  | 'grpc'
  | 'runner'
  | 'dashboard'
  | 'monitors'
  | 'mock'
  | 'load-test'
  | 'environments'
  | 'projects'
  | 'settings'
  | 'tools';

function getPageFromHash(): AppPage {
  const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (!h || h === 'home') {
    return 'home';
  }
  if (h === 'about') {
    return 'about';
  }
  if (h === 'tools' || h.startsWith('tools/')) {
    return 'tools';
  }
  if (
    h === 'http' ||
    h === 'flows' ||
    h === 'mcp' ||
    h === 'ws' ||
    h === 'grpc' ||
    h === 'runner' ||
    h === 'dashboard' ||
    h === 'monitors' ||
    h === 'mock' ||
    h === 'load-test' ||
    h === 'environments' ||
    h === 'projects' ||
    h === 'settings'
  ) {
    return h;
  }
  return 'http';
}

type WorkspaceTab =
  | {
    tabId: string;
    tabType: 'request';
    request: HttpRequestItem;
    collectionId?: string;
    isDirty: boolean;
    response: ExecuteResponsePayload | null;
    previousResponse?: ExecuteResponsePayload | null;
  }
  | {
    tabId: string;
    tabType: 'collection';
    collection: Collection;
    isDirty: boolean;
  }
  | {
    tabId: string;
    tabType: 'folder';
    collectionId: string;
    collectionName: string;
    folder: CollectionFolder;
    isDirty: boolean;
  };

function makeBlankRequest(name = 'New Request'): HttpRequestItem {
  return {
    id: crypto.randomUUID(),
    kind: 'http',
    name,
    method: 'GET',
    url: '',
    params: [],
    pathParams: [],
    headers: [],
    auth: { type: 'inherit' },
    body: { mode: 'none' },
  };
}

function WorkspaceTabPill({
  tab,
  active,
  onSelect,
  onClose,
  onCloseOthers,
  onCloseAll,
  onDuplicateRequest,
}: {
  tab: WorkspaceTab;
  active: boolean;
  onSelect: () => void;
  onClose: () => void;
  onCloseOthers: () => void;
  onCloseAll: () => void;
  onDuplicateRequest?: () => void;
}) {
  const { openCustomMenu } = useAppContextMenu();
  return (
    <div
      onContextMenu={(e) =>
        openCustomMenu(e, [
          {
            title: 'Tab',
            items: [
              ...(onDuplicateRequest
                ? [
                  {
                    id: 'tab-dup',
                    label: 'Duplicate Tab',
                    onClick: onDuplicateRequest,
                  },
                ]
                : []),
              {
                id: 'tab-close',
                label: 'Close Tab',
                shortcut: 'Ctrl+W',
                onClick: onClose,
              },
              {
                id: 'tab-close-others',
                label: 'Close Other Tabs',
                onClick: onCloseOthers,
              },
              {
                id: 'tab-close-all',
                label: 'Close All Tabs',
                danger: true,
                onClick: onCloseAll,
              },
            ],
          },
        ])
      }
      className={`group flex max-w-52 items-center gap-2 rounded-t-md border-x border-t px-3 py-1.5 text-xs ${active
          ? 'border-zinc-800 bg-zinc-950 text-zinc-100'
          : 'border-transparent text-zinc-500 hover:bg-zinc-900/60 hover:text-zinc-300'
        }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        {tab.tabType === 'collection' ? (
          <>
            <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">
              {tab.collection.name || 'Untitled Collection'}
            </span>
          </>
        ) : tab.tabType === 'folder' ? (
          <>
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">
              {tab.folder.name || 'Untitled Folder'}
            </span>
          </>
        ) : (
          <>
            <span
              className={`font-mono text-[10px] font-bold ${methodColor(
                tab.request.method
              )}`}
            >
              {tab.request.method}
            </span>
            <span className="truncate">{tab.request.name || 'Untitled'}</span>
          </>
        )}
        {tab.isDirty && <span className="text-indigo-400">•</span>}
      </button>
      <button
        type="button"
        onClick={onClose}
        className="rounded p-0.5 text-zinc-500 opacity-60 hover:bg-zinc-800 hover:text-zinc-200 group-hover:opacity-100"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

export function App() {
  const [page, setPage] = useState<AppPage>(getPageFromHash);
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTabId>('diagrams');
  const [config, setConfig] = useState<GlobalConfig | null>(null);
  const [project, setProject] = useState<ProjectData | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [tabs, setTabs] = useState<WorkspaceTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const [showImportModal, setShowImportModal] = useState(false);
  const [showLoadTestModal, setShowLoadTestModal] = useState(false);
  const [loadTestSeed, setLoadTestSeed] = useState<{
    request: HttpRequestItem;
    collectionId?: string;
    key: number;
  } | null>(null);
  const [toolsSeed, setToolsSeed] = useState<ToolsSeed | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    try {
      if (next && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
    } catch {
      // Browser fullscreen may be blocked outside user gesture; focus mode still applies
    }
  }, [isFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleFullscreen]);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [showDevToolbox, setShowDevToolbox] = useState(false);
  const [showCookieJar, setShowCookieJar] = useState(false);
  const [showProxyCapture, setShowProxyCapture] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [showShotMenu, setShowShotMenu] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogEntry[]>([]);
  const [consoleSearch, setConsoleSearch] = useState('');
  const [consoleSource, setConsoleSource] = useState<string>('all');
  const [pinnedToolIds, togglePinTool] = usePinnedTools();
  const [hashPath, setHashPath] = useState<string>(
    () => window.location.hash.replace(/^#\/?/, '').toLowerCase() || 'http'
  );
  const { status: realtimeStatus, eventCount: realtimeEventCount } = useRealtimeStatus();

  useRealtimeEvent('console', (ev) => {
    setConsoleLogs((prev) => [...prev.slice(-299), ev.entry]);
  });
  const [promptState, setPromptState] = useState<{
    title: string;
    label: string;
    initialValue: string;
    confirmLabel: string;
    onConfirm: (value: string) => Promise<void>;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const lastWatchStamp = useRef<number>(0);

  const { notify } = useToast();
  const { copy: copyText } = useClipboard();
  useEscapeKey(showToolsMenu, () => setShowToolsMenu(false));

  // Smart Clipboard Import: paste cURL or raw HTTP request when in HTTP workspace
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      if (page !== 'http') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.cm-editor'))
      ) {
        return;
      }
      const text = e.clipboardData?.getData('text/plain')?.trim();
      if (!text) return;
      if (/^curl\s+/i.test(text)) {
        e.preventDefault();
        try {
          const { request } = await api.importCurl(text);
          const tabId = `scratch_${crypto.randomUUID()}`;
          setTabs((prev) => [
            ...prev,
            { tabId, tabType: 'request', request, isDirty: false, response: null },
          ]);
          setActiveTabId(tabId);
          notify(`Imported cURL: ${request.method} ${request.url}`, 'success');
        } catch {
          notify('Could not parse pasted cURL command', 'error');
        }
        return;
      }
      const httpMatch = text.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(https?:\/\/\S+)/i);
      if (httpMatch) {
        e.preventDefault();
        const lines = text.split(/\r?\n/);
        const method = httpMatch[1].toUpperCase() as HttpRequestItem['method'];
        const url = httpMatch[2].trim();
        const headers: HttpRequestItem['headers'] = [];
        let i = 1;
        for (; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) {
            i++;
            break;
          }
          const colon = line.indexOf(':');
          if (colon > 0) {
            headers.push({
              id: crypto.randomUUID(),
              key: line.slice(0, colon).trim(),
              value: line.slice(colon + 1).trim(),
              enabled: true,
            });
          }
        }
        const bodyRaw = lines.slice(i).join('\n').trim();
        const req: HttpRequestItem = {
          ...makeBlankRequest(`${method} ${url}`),
          method,
          url,
          headers,
          body: bodyRaw
            ? { mode: bodyRaw.startsWith('{') || bodyRaw.startsWith('[') ? 'json' : 'raw', raw: bodyRaw }
            : { mode: 'none' },
        };
        const tabId = `scratch_${crypto.randomUUID()}`;
        setTabs((prev) => [
          ...prev,
          { tabId, tabType: 'request', request: req, isDirty: false, response: null },
        ]);
        setActiveTabId(tabId);
        notify(`Imported ${method} request from clipboard`, 'success');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [page, notify]);

  const captureScreenshot = async (mode: 'clipboard' | 'download') => {
    setShowShotMenu(false);
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        notify('Screen capture is not supported in this browser context', 'error');
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser' } as MediaTrackConstraints,
        preferCurrentTab: true,
      } as DisplayMediaStreamOptions & { preferCurrentTab?: boolean });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      await new Promise((r) => setTimeout(r, 120));
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || window.innerWidth;
      canvas.height = video.videoHeight || window.innerHeight;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((t) => t.stop());
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Failed to encode screenshot');
      if (mode === 'clipboard') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        notify('Screenshot copied to clipboard!', 'success');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `devforge-screenshot-${Date.now()}.png`;
        a.click();
        URL.revokeObjectURL(url);
        notify('Screenshot downloaded', 'success');
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError' && (err as Error)?.name !== 'NotAllowedError') {
        notify((err as Error).message || 'Screenshot capture failed', 'error');
      }
    }
  };

  const navigate = (next: AppPage | string) => {
    const clean = String(next).replace(/^#\/?/, '');
    window.location.hash = `#/${clean}`;
    setHashPath(clean.toLowerCase());
    setPage(getPageFromHash());
    setShowToolsMenu(false);
  };

  const [visitedPages, setVisitedPages] = useState<Set<AppPage>>(() => new Set([page]));
  useEffect(() => {
    setVisitedPages((prev) => {
      if (prev.has(page)) return prev;
      const next = new Set(prev);
      next.add(page);
      return next;
    });
  }, [page]);

  useEffect(() => {
    const onHash = () => {
      setHashPath(window.location.hash.replace(/^#\/?/, '').toLowerCase() || 'http');
      setPage(getPageFromHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Apply theme to <html>
  useEffect(() => {
    const theme = config?.settings?.theme ?? config?.theme ?? 'dark';
    const accent = config?.settings?.accent ?? 'indigo';
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(theme);
    document.documentElement.dataset.accent = accent;
  }, [config?.settings?.theme, config?.theme, config?.settings?.accent]);

  const openRequestInTab = useCallback(
    (req: HttpRequestItem, collectionId?: string) => {
      const existing = tabs.find(
        (t) => t.tabType === 'request' && t.request.id === req.id
      );
      if (existing) {
        setActiveTabId(existing.tabId);
        return;
      }
      const tabId = crypto.randomUUID();
      setTabs((prev) => [
        ...prev,
        {
          tabId,
          tabType: 'request',
          request: structuredClone(req),
          collectionId,
          isDirty: false,
          response: null,
        },
      ]);
      setActiveTabId(tabId);
    },
    [tabs]
  );

  const openCollectionInTab = useCallback(
    (collectionId: string) => {
      if (!project) return;
      const existing = tabs.find(
        (t) => t.tabType === 'collection' && t.collection.id === collectionId
      );
      if (existing) {
        setActiveTabId(existing.tabId);
        return;
      }
      const col = project.collections.find((c) => c.id === collectionId);
      if (!col) return;
      const tabId = crypto.randomUUID();
      setTabs((prev) => [
        ...prev,
        {
          tabId,
          tabType: 'collection',
          collection: structuredClone(col),
          isDirty: false,
        },
      ]);
      setActiveTabId(tabId);
    },
    [project, tabs]
  );

  const openFolderInTab = useCallback(
    (collectionId: string, folderId: string) => {
      if (!project) return;
      const existing = tabs.find(
        (t) =>
          t.tabType === 'folder' &&
          t.collectionId === collectionId &&
          t.folder.id === folderId
      );
      if (existing) {
        setActiveTabId(existing.tabId);
        return;
      }
      const col = project.collections.find((c) => c.id === collectionId);
      if (!col) return;
      const folder = findFolderById(col.folders, folderId);
      if (!folder) return;
      const tabId = crypto.randomUUID();
      setTabs((prev) => [
        ...prev,
        {
          tabId,
          tabType: 'folder',
          collectionId,
          collectionName: col.name,
          folder: structuredClone(folder),
          isDirty: false,
        },
      ]);
      setActiveTabId(tabId);
    },
    [project, tabs]
  );

  useEffect(() => {
    let cancelled = false;
    const boot = async (attempt = 0) => {
      try {
        const data = await api.bootstrap();
        if (cancelled) return;
        setConfig(data.config);
        setProject(data.project);
        setHistory(data.history);
        let restored = false;
        const sessionKey = `ui_session:${data.project.folderPath}`;
        try {
          const dbSession = await getUiSession<{
            tabs?: WorkspaceTab[];
            activeTabId?: string | null;
            toolState?: Record<string, unknown>;
          }>(sessionKey);
          if (dbSession?.toolState && typeof dbSession.toolState === 'object') {
            hydrateAllToolState(dbSession.toolState);
          }
          if (Array.isArray(dbSession?.tabs) && dbSession.tabs.length > 0) {
            setTabs(dbSession.tabs);
            setActiveTabId(dbSession.activeTabId ?? dbSession.tabs[0].tabId);
            restored = true;
          }
        } catch {
          // ignore initial session fetch error
        }
        if (!restored) {
          try {
            const rawSession = localStorage.getItem(
              `devforge.session.${data.project.folderPath}`
            );
            if (rawSession) {
              const parsed = JSON.parse(rawSession) as {
                tabs?: WorkspaceTab[];
                activeTabId?: string | null;
              };
              if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
                setTabs(parsed.tabs);
                setActiveTabId(parsed.activeTabId ?? parsed.tabs[0].tabId);
                restored = true;
              }
            }
          } catch {
            // ignore malformed session storage
          }
        }
        if (!restored) {
          const firstReq = data.project.collections[0]?.requests[0];
          if (firstReq) {
            const tabId = crypto.randomUUID();
            setTabs([
              {
                tabId,
                tabType: 'request',
                request: structuredClone(firstReq),
                collectionId: data.project.collections[0].id,
                isDirty: false,
                response: null,
              },
            ]);
            setActiveTabId(tabId);
          } else {
            const tabId = crypto.randomUUID();
            setTabs([
              {
                tabId,
                tabType: 'request',
                request: makeBlankRequest('Scratch Request'),
                isDirty: false,
                response: null,
              },
            ]);
            setActiveTabId(tabId);
          }
        }
      } catch {
        if (!cancelled && attempt < 8) {
          setTimeout(() => void boot(attempt + 1), 600);
        }
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeTab = tabs.find((t) => t.tabId === activeTabId) ?? null;

  // Persist open workspace tabs & toolStateStore to SQLite per project folder (debounced)
  const [toolStateTick, setToolStateTick] = useState(0);
  useEffect(() => {
    return subscribeAllToolState(() => setToolStateTick((t) => t + 1));
  }, []);

  useEffect(() => {
    if (!project?.folderPath || tabs.length === 0) return;
    const sessionKey = `ui_session:${project.folderPath}`;
    const timer = setTimeout(() => {
      const compactTabs = tabs.map((t) =>
        t.tabType === 'request'
          ? { ...t, response: null, previousResponse: null }
          : t
      );
      void saveUiSession(sessionKey, {
        tabs: compactTabs,
        activeTabId,
        toolState: exportAllToolState(),
      }).catch(() => {
        // ignore background save error
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [project?.folderPath, tabs, activeTabId, toolStateTick]);

  const handleSaveVarToEnv = useCallback(
    async (varName: string, value: string) => {
      if (!project) return;
      const cleanName = varName.trim();
      if (!cleanName) return;

      const activeEnv = project.environments.find(
        (e) => e.id === project.activeEnvironmentId
      );
      if (activeEnv) {
        const nextVars = [...activeEnv.variables];
        const idx = nextVars.findIndex((v) => v.key === cleanName);
        if (idx >= 0) {
          nextVars[idx] = { ...nextVars[idx], value, enabled: true };
        } else {
          nextVars.push({
            id: crypto.randomUUID(),
            key: cleanName,
            value,
            enabled: true,
          });
        }
        const updatedEnv = await api.saveEnvironment(project.folderPath, {
          ...activeEnv,
          variables: nextVars,
        });
        setProject({
          ...project,
          environments: project.environments.map((e) =>
            e.id === updatedEnv.id ? updatedEnv : e
          ),
        });
        void navigator.clipboard.writeText(`{{${cleanName}}}`);
        notify(`Saved ${cleanName} to ${activeEnv.name} & copied {{${cleanName}}}`, 'success');
      } else {
        const nextVars = [...(project.variables ?? [])];
        const idx = nextVars.findIndex((v) => v.key === cleanName);
        if (idx >= 0) {
          nextVars[idx] = { ...nextVars[idx], value, enabled: true };
        } else {
          nextVars.push({
            id: crypto.randomUUID(),
            key: cleanName,
            value,
            enabled: true,
          });
        }
        const res = await api.saveProjectMeta(project.folderPath, {
          id: project.id,
          name: project.name,
          settings: project.settings,
          variables: nextVars,
          activeEnvironmentId: project.activeEnvironmentId,
          headers: project.headers,
          auth: project.auth,
          preRequestScript: project.preRequestScript,
          postResponseScript: project.postResponseScript,
        });
        setProject({ ...project, variables: res.meta.variables });
        void navigator.clipboard.writeText(`{{${cleanName}}}`);
        notify(`Saved ${cleanName} to Project vars & copied {{${cleanName}}}`, 'success');
      }
    },
    [project, notify]
  );

  const updateActiveRequestTab = (
    patch: Partial<Extract<WorkspaceTab, { tabType: 'request' }>>
  ) => {
    if (!activeTabId) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTabId && t.tabType === 'request' ? { ...t, ...patch } : t
      )
    );
  };

  const updateActiveCollectionTab = (
    patch: Partial<Extract<WorkspaceTab, { tabType: 'collection' }>>
  ) => {
    if (!activeTabId) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTabId && t.tabType === 'collection' ? { ...t, ...patch } : t
      )
    );
  };

  const updateActiveFolderTab = (
    patch: Partial<Extract<WorkspaceTab, { tabType: 'folder' }>>
  ) => {
    if (!activeTabId) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTabId && t.tabType === 'folder' ? { ...t, ...patch } : t
      )
    );
  };

  const handleSaveTab = useCallback(async () => {
    if (!project || !activeTab) return;
    if (activeTab.tabType === 'folder') {
      const col = project.collections.find((c) => c.id === activeTab.collectionId);
      if (!col) return;
      const updatedCol: Collection = {
        ...col,
        folders: replaceFolderInTree(col.folders, activeTab.folder),
      };
      await api.saveCollection(project.folderPath, updatedCol);
      setProject((prev) =>
        prev
          ? {
            ...prev,
            collections: prev.collections.map((c) =>
              c.id === updatedCol.id ? updatedCol : c
            ),
          }
          : prev
      );
      setTabs((prev) =>
        prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, isDirty: false } : t))
      );
      notify(`Saved folder "${activeTab.folder.name}"`, 'success');
      return;
    }
    if (activeTab.tabType === 'collection') {
      const updatedCol = activeTab.collection;
      await api.saveCollection(project.folderPath, updatedCol);
      setProject((prev) =>
        prev
          ? {
            ...prev,
            collections: prev.collections.map((c) =>
              c.id === updatedCol.id ? updatedCol : c
            ),
          }
          : prev
      );
      setTabs((prev) =>
        prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, isDirty: false } : t))
      );
      notify(`Saved collection "${updatedCol.name}"`, 'success');
      return;
    }

    if (!activeTab.collectionId) return;
    const col = project.collections.find((c) => c.id === activeTab.collectionId);
    if (!col) return;

    const updatedCol = replaceRequestInCollection(col, activeTab.request);
    await api.saveCollection(project.folderPath, updatedCol);
    setProject((prev) =>
      prev
        ? {
          ...prev,
          collections: prev.collections.map((c) =>
            c.id === updatedCol.id ? updatedCol : c
          ),
        }
        : prev
    );
    setTabs((prev) =>
      prev.map((t) => (t.tabId === activeTab.tabId ? { ...t, isDirty: false } : t))
    );
    notify(`Saved "${activeTab.request.name}"`, 'success');
  }, [project, activeTab, notify]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (page === 'http') {
          void handleSaveTab();
        } else {
          const saveEv = new CustomEvent('devforge:save', { cancelable: true });
          window.dispatchEvent(saveEv);
          if (!saveEv.defaultPrevented && page !== 'environments') {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            notify('Saved', 'success');
          }
        }
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowFindReplace((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleNewScratchTab();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        if (activeTabId) {
          e.preventDefault();
          closeTab(activeTabId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveTab, activeTabId, page]);

  // Watch active project folder for external edits (e.g. git pull)
  useEffect(() => {
    if (!project?.folderPath) return;
    const timer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const { stamp } = await api.watchProject(project.folderPath);
        if (lastWatchStamp.current > 0 && stamp > lastWatchStamp.current) {
          const refreshed = await api.openProject(project.folderPath);
          setProject(refreshed.project);
        }
        lastWatchStamp.current = stamp;
      } catch {
        // ignore
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [project?.folderPath]);

  const handleSend = async () => {
    if (
      !project ||
      !activeTab ||
      activeTab.tabType !== 'request' ||
      !activeTab.request.url.trim()
    )
      return;
    setIsSending(true);
    try {
      const res = await api.execute({
        request: activeTab.request,
        collectionId: activeTab.collectionId,
        projectFolderPath: project.folderPath,
      });
      updateActiveRequestTab({
        previousResponse: activeTab.response,
        response: res.response,
      });
      setHistory(res.history);
      if (res.response.envUpdates && project.activeEnvironmentId) {
        const refreshed = await api.bootstrap();
        setProject(refreshed.project);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Request execution failed', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handlePasteCurl = async (curlText: string) => {
    try {
      const { request } = await api.importCurl(curlText);
      if (activeTab && activeTab.tabType === 'request') {
        updateActiveRequestTab({
          request: { ...request, id: activeTab.request.id },
          isDirty: true,
        });
        notify('Parsed cURL command into request', 'success');
      }
    } catch {
      if (activeTab && activeTab.tabType === 'request') {
        updateActiveRequestTab({
          request: { ...activeTab.request, url: curlText },
          isDirty: true,
        });
      }
    }
  };

  const handleNewScratchTab = () => {
    const tabId = crypto.randomUUID();
    setTabs((prev) => [
      ...prev,
      {
        tabId,
        tabType: 'request',
        request: makeBlankRequest(`Request ${prev.length + 1}`),
        isDirty: false,
        response: null,
      },
    ]);
    setActiveTabId(tabId);
  };

  const closeTab = (tabId: string) => {
    setTabs((prev) => {
      const filtered = prev.filter((t) => t.tabId !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(filtered[filtered.length - 1]?.tabId ?? null);
      }
      return filtered;
    });
  };

  const [driveUser, setDriveUser] = useState<{
    connected: boolean;
    userName?: string;
    userEmail?: string;
    userPicture?: string;
  } | null>(null);

  useEffect(() => {
    const loadDriveUser = async () => {
      try {
        const res = await fetch('/api/drive/status');
        if (!res.ok) return;
        setDriveUser(await res.json());
      } catch {
        // ignore
      }
    };
    void loadDriveUser();
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) setDriveUser(detail);
      else void loadDriveUser();
    };
    const onPopup = (ev: MessageEvent) => {
      if (ev.data?.type === 'devforge-drive-connected') void loadDriveUser();
    };
    window.addEventListener('devforge:drive-status-changed', onChanged);
    window.addEventListener('message', onPopup);
    return () => {
      window.removeEventListener('devforge:drive-status-changed', onChanged);
      window.removeEventListener('message', onPopup);
    };
  }, []);

  if (!config || !project) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-zinc-950 text-xs text-zinc-400">
        Loading DevForgeWorkbench workspace...
      </div>
    );
  }

  const appSettings = config.settings ?? {
    theme: config.theme ?? 'dark',
    accent: 'indigo' as const,
    splitLayout: 'vertical' as const,
    editorFontSize: 12,
    tabSize: 2,
    wordWrap: true,
    defaultTimeoutMs: 30000,
    previewCapKb: 200,
  };

  return (
    <ContextMenuProvider
      handlers={{
        onNewRequest: handleNewScratchTab,
        onOpenCommandPalette: () => setShowCommandPalette(true),
        onOpenFindReplace: () => setShowFindReplace(true),
        onOpenDevToolbox: () => {
          setToolsSeed({ tab: 'toolbox', key: Date.now() });
          navigate('tools');
        },
        onNavigate: (target) => navigate(target),
        onSendJsonToTools: (tab, jsonText) => {
          setToolsSeed({ tab, jsonText, key: Date.now() });
          navigate('tools');
        },
      }}
    >
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
        {/* Unified Single-Menu Top App Bar (No Left Rail) */}
        {!isFullscreen && (() => {
          const activeTool =
            UNIFIED_TOOLS.find((t) => t.route === hashPath) ??
            (page !== 'home' && page !== 'about' && page !== 'tools' && page !== 'settings' && page !== 'projects'
              ? UNIFIED_TOOLS.find((t) => t.id === page)
              : undefined);
          const isPinned = activeTool ? pinnedToolIds.includes(activeTool.id) : false;
          const pinnedList = pinnedToolIds
            .map((id) => UNIFIED_TOOLS.find((t) => t.id === id))
            .filter((t): t is NonNullable<typeof t> => Boolean(t));

          return (
            <header className="relative z-40 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-3">
              <div className="flex min-w-0 items-center gap-1.5">
                {driveUser?.connected ? (
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    title={`Signed in as ${driveUser.userName || driveUser.userEmail || 'Google User'}`}
                    className="flex h-7 max-w-[170px] shrink-0 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 text-xs font-medium text-zinc-100 shadow-sm hover:border-indigo-500/50 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-900"
                  >
                    {driveUser.userPicture ? (
                      <img
                        src={driveUser.userPicture}
                        alt={driveUser.userName || 'User'}
                        referrerPolicy="no-referrer"
                        className="h-5 w-5 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                        {(driveUser.userName || driveUser.userEmail || 'U').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="truncate text-[11px] font-semibold">
                      {driveUser.userName || driveUser.userEmail}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    title="DevForge Home & About"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md shadow-sm transition hover:opacity-90"
                  >
                    <img src="/logo.svg" alt="DevForge" className="h-7 w-7 rounded-md" />
                  </button>
                )}

                {/* Single Unified Tools Dropdown Menu */}
                <div
                  ref={toolsMenuRef}
                  className="relative"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && showToolsMenu) {
                      e.stopPropagation();
                      setShowToolsMenu(false);
                    }
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setShowToolsMenu((v) => !v)}
                    className={`flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${showToolsMenu || hashPath === 'tools'
                        ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                      }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-indigo-400" />
                    <span>Tools</span>
                    <ChevronDown className="h-3 w-3 text-zinc-400" />
                  </button>

                  {showToolsMenu && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setShowToolsMenu(false)}
                      />
                      <div className="absolute left-0 top-9 z-50 w-[720px] max-w-[92vw] rounded-xl border border-zinc-800 bg-zinc-950 p-3 shadow-2xl">
                        <div className="mb-2.5 flex items-center justify-between border-b border-zinc-800 pb-2">
                          <span className="text-xs font-semibold text-zinc-200">
                            All DevForge Tools ({UNIFIED_TOOLS.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => navigate('tools')}
                            className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                          >
                            Open Tools Hub
                          </button>
                        </div>
                        <div className="columns-2 gap-4 space-y-4 sm:columns-3">
                          {UNIFIED_CATEGORIES.map((cat) => (
                            <div key={cat} className="break-inside-avoid space-y-1">
                              <div className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                {cat}
                              </div>
                              {UNIFIED_TOOLS.filter((t) => t.category === cat).map((tool) => {
                                const Icon = tool.icon;
                                const active =
                                  hashPath === tool.route ||
                                  (tool.id === 'http' && (hashPath === '' || hashPath === 'http'));
                                return (
                                  <button
                                    key={tool.id}
                                    type="button"
                                    onClick={() => navigate(tool.route)}
                                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition ${active
                                        ? 'bg-indigo-500/20 font-medium text-indigo-300'
                                        : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                                      }`}
                                  >
                                    <Icon className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                                    <span className="truncate">{tool.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="mx-0.5 h-4 w-px bg-zinc-800" />

                {/* Pinned Tool Pills + Active Tool Pill */}
                <div className="hidden items-center gap-1 overflow-x-auto lg:flex">
                  {pinnedList.map((tool) => {
                    const Icon = tool.icon;
                    const active = hashPath === tool.route;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => navigate(tool.route)}
                        title={`${tool.label} — ${tool.desc}`}
                        className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs transition ${active
                            ? 'bg-indigo-500/20 font-semibold text-indigo-300 ring-1 ring-indigo-500/40'
                            : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                          }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{tool.railLabel}</span>
                      </button>
                    );
                  })}
                  {activeTool && !isPinned && (
                    <button
                      type="button"
                      onClick={() => navigate(activeTool.route)}
                      className="flex h-7 items-center gap-1.5 rounded-md bg-indigo-500/20 px-2.5 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/40"
                    >
                      <activeTool.icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{activeTool.railLabel}</span>
                    </button>
                  )}
                  {activeTool && (
                    <button
                      type="button"
                      onClick={() => togglePinTool(activeTool.id)}
                      title={isPinned ? 'Unpin from Top Bar' : 'Pin to Top Bar'}
                      className={`ml-0.5 flex h-7 w-7 items-center justify-center rounded-md border transition ${isPinned
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-500 hover:text-amber-300'
                        }`}
                    >
                      {isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCommandPalette(true)}
                title="Quick Switcher (Ctrl+K)"
                className="hidden max-w-[220px] flex-1 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-left text-xs text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200 md:flex"
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                <span className="truncate">Search...</span>
                <kbd className="ml-auto rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
                  Ctrl+K
                </kbd>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                {driveUser?.connected && (
                  <button
                    type="button"
                    onClick={() => navigate('settings')}
                    title={`Google Drive Auto-Sync Active (${driveUser.userEmail || 'Connected'})`}
                    className="flex h-7 items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 text-[10px] font-medium text-emerald-400 transition hover:bg-emerald-500/20 [html.light_&]:border-emerald-300 [html.light_&]:bg-emerald-50 [html.light_&]:text-emerald-700"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Synced</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (realtimeClient.isLiveEnabled()) {
                      void realtimeClient.disableLiveSocket();
                    } else {
                      void realtimeClient.enableLiveSocket();
                    }
                  }}
                  title={
                    realtimeStatus === 'connected'
                      ? `Live WebSocket connected (${realtimeEventCount} events) — click to switch to low-resource Polling`
                      : `Polling mode (${realtimeStatus}, ${realtimeEventCount} events) — click to enable Live WebSocket`
                  }
                  className="flex h-7 items-center gap-1 rounded-md border border-zinc-800/80 bg-zinc-900/60 px-2 text-[10px] font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${realtimeStatus === 'connected'
                        ? 'bg-emerald-400'
                        : realtimeStatus === 'polling'
                          ? 'bg-sky-400'
                          : realtimeStatus === 'connecting'
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-rose-400 animate-pulse'
                      }`}
                  />
                  <span className="hidden sm:inline">
                    {realtimeStatus === 'connected'
                      ? 'Live'
                      : realtimeStatus === 'polling'
                        ? 'Poll'
                        : 'Sync'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !showConsole;
                    setShowConsole(next);
                    if (next) {
                      const res = await api.getConsoleLogs();
                      setConsoleLogs(res.logs);
                    }
                  }}
                  title="Global Network & Service Console"
                  className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] transition ${showConsole
                      ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                    }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowFindReplace(true)}
                  title="Global Find & Replace (Ctrl+Shift+F)"
                  className="flex h-7 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  <Replace className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowProxyCapture(true)}
                  title="HTTP Proxy Traffic Capture"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  <Radio className="h-3 w-3 text-emerald-400" />
                  <span className="hidden xl:inline">Proxy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCookieJar(true)}
                  title="Inspect Persistent Cookie Jar"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  <Cookie className="h-3 w-3 text-amber-400" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const current = config.settings?.theme ?? config.theme ?? 'dark';
                    const nextTheme: 'dark' | 'light' = current === 'dark' ? 'light' : 'dark';
                    const nextCfg: GlobalConfig = {
                      ...config,
                      theme: nextTheme,
                      settings: { ...appSettings, theme: nextTheme },
                    };
                    setConfig(nextCfg);
                    await api.saveConfig(nextCfg);
                  }}
                  title={`Switch to ${(config.settings?.theme ?? config.theme ?? 'dark') === 'dark' ? 'Light' : 'Dark'} Mode`}
                  className="flex h-7 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  {(config.settings?.theme ?? config.theme ?? 'dark') === 'dark' ? (
                    <Sun className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 text-indigo-400" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  title="Full Screen (Alt+F)"
                  className="flex h-7 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  <Maximize2 className="h-3 w-3 text-indigo-400" />
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowShotMenu((v) => !v)}
                    title="Screenshot & Share"
                    className="flex h-7 items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-300 hover:bg-zinc-800"
                  >
                    <Camera className="h-3.5 w-3.5 text-sky-400" />
                    <ChevronDown className="h-3 w-3 text-zinc-500" />
                  </button>
                  {showShotMenu && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowShotMenu(false)} />
                      <div className="absolute right-0 top-8 z-50 w-56 rounded-lg border border-zinc-800 bg-zinc-950 p-1 shadow-2xl">
                        <button
                          type="button"
                          onClick={() => void captureScreenshot('clipboard')}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                        >
                          <Camera className="h-3.5 w-3.5 text-sky-400" />
                          Copy Screenshot to Clipboard
                        </button>
                        <button
                          type="button"
                          onClick={() => void captureScreenshot('download')}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                        >
                          <Camera className="h-3.5 w-3.5 text-emerald-400" />
                          Download Screenshot (.png)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowShotMenu(false);
                            void navigator.clipboard.writeText(window.location.href);
                            notify('Copied page URL to clipboard', 'success');
                          }}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                        >
                          <Globe className="h-3.5 w-3.5 text-indigo-400" />
                          Copy Current Link
                        </button>
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate('about')}
                  title="About DevForge, Features & Libraries"
                  className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] transition ${page === 'about'
                      ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                    }`}
                >
                  <span>About</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('settings')}
                  title="App Settings & Theme"
                  className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] transition ${page === 'settings'
                      ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                    }`}
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              </div>
            </header>
          );
        })()}

        <div className="flex flex-1 overflow-hidden">
          {isFullscreen && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title="Exit Full Screen (Alt+F or Esc)"
              className="fixed bottom-3 right-3 z-50 flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900/90 px-3 py-1.5 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur hover:border-indigo-500/60 hover:text-white"
            >
              <Minimize2 className="h-3.5 w-3.5 text-indigo-400" />
              Exit Full Screen (Alt+F)
            </button>
          )}

          {/* Route Views (keep-alive for visited stateful pages/tools so navigation preserves state & connections) */}
          <div className={page !== 'http' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
            <Suspense fallback={<LoadingSpinner label="Loading module..." />}>
              {page === 'home' && <HomePage onNavigate={navigate} />}
              {page === 'about' && <AboutPage onNavigate={navigate} />}

              {visitedPages.has('tools') && (
                <div className={page === 'tools' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <ToolsPage
                    project={project}
                    seed={toolsSeed}
                    activeRequest={activeTab?.tabType === 'request' ? activeTab.request : null}
                    isFullscreen={isFullscreen}
                    onToggleFullscreen={() => void toggleFullscreen()}
                  />
                </div>
              )}

              {visitedPages.has('flows') && (
                <div className={page === 'flows' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <FlowsPage
                    project={project}
                    onVisualizeFlow={(flowId) => {
                      setToolsSeed({ tab: 'diagrams', flowId, key: Date.now() });
                      navigate('tools');
                    }}
                  />
                </div>
              )}

              {visitedPages.has('mcp') && (
                <div className={page === 'mcp' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <McpPage
                    folderPath={project.folderPath}
                    project={project}
                    onSelectEnvironment={async (envId) => {
                      const meta: ProjectMeta = {
                        id: project.id,
                        name: project.name,
                        settings: project.settings,
                        activeEnvironmentId: envId,
                      };
                      await api.saveProjectMeta(project.folderPath, meta);
                      setProject({ ...project, activeEnvironmentId: envId });
                    }}
                  />
                </div>
              )}

              {visitedPages.has('ws') && (
                <div className={page === 'ws' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <WsPage folderPath={project.folderPath} />
                </div>
              )}

              {visitedPages.has('grpc') && (
                <div className={page === 'grpc' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <GrpcPage />
                </div>
              )}

              {(visitedPages.has('runner') || visitedPages.has('dashboard')) && (
                <div
                  className={
                    page === 'runner' || page === 'dashboard'
                      ? 'flex flex-1 min-h-0 overflow-hidden'
                      : 'hidden'
                  }
                >
                  <RunnerPage project={project} />
                </div>
              )}

              {visitedPages.has('monitors') && (
                <div className={page === 'monitors' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <MonitorsPage project={project} />
                </div>
              )}

              {visitedPages.has('mock') && (
                <div className={page === 'mock' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <MockPage
                    project={project}
                    onSaveCollection={async (updatedCol) => {
                      await api.saveCollection(project.folderPath, updatedCol);
                      setProject((prev) =>
                        prev
                          ? {
                            ...prev,
                            collections: prev.collections.map((c) =>
                              c.id === updatedCol.id ? updatedCol : c
                            ),
                          }
                          : prev
                      );
                    }}
                  />
                </div>
              )}

              {visitedPages.has('load-test') && (
                <div className={page === 'load-test' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                  <LoadTestPage project={project} seed={loadTestSeed} />
                </div>
              )}

              {page === 'environments' && (
                <EnvironmentsPage
                  config={config}
                  project={project}
                  onSaveGlobalConfig={async (updated) => {
                    const saved = await api.saveConfig(updated);
                    setConfig(saved);
                  }}
                  onSaveProjectVariables={async (variables) => {
                    const meta: ProjectMeta = {
                      id: project.id,
                      name: project.name,
                      settings: project.settings,
                      activeEnvironmentId: project.activeEnvironmentId,
                      auth: project.auth,
                      headers: project.headers,
                      variables,
                      preRequestScript: project.preRequestScript,
                      postResponseScript: project.postResponseScript,
                    };
                    await api.saveProjectMeta(project.folderPath, meta);
                    setProject((prev) => (prev ? { ...prev, variables } : prev));
                  }}
                  onSaveCollection={async (updatedCol) => {
                    await api.saveCollection(project.folderPath, updatedCol);
                    setProject((prev) =>
                      prev
                        ? {
                          ...prev,
                          collections: prev.collections.map((c) =>
                            c.id === updatedCol.id ? updatedCol : c
                          ),
                        }
                        : prev
                    );
                  }}
                  onSaveEnvironment={async (env) => {
                    const saved = await api.saveEnvironment(project.folderPath, env);
                    setProject((prev) => {
                      if (!prev) return prev;
                      const exists = prev.environments.some((e) => e.id === saved.id);
                      return {
                        ...prev,
                        environments: exists
                          ? prev.environments.map((e) => (e.id === saved.id ? saved : e))
                          : [...prev.environments, saved],
                      };
                    });
                  }}
                  onDeleteEnvironment={async (envId) => {
                    await api.deleteEnvironment(project.folderPath, envId);
                    setProject((prev) =>
                      prev
                        ? {
                          ...prev,
                          environments: prev.environments.filter((e) => e.id !== envId),
                          activeEnvironmentId:
                            prev.activeEnvironmentId === envId
                              ? null
                              : prev.activeEnvironmentId,
                        }
                        : prev
                    );
                  }}
                />
              )}

              {page === 'projects' && (
                <ProjectsPage
                  config={config}
                  project={project}
                  onOpenFolder={async (folderPath, name) => {
                    const data = await api.openProject(folderPath, name);
                    setConfig(data.config);
                    setProject(data.project);
                    setHistory(data.history);
                    setTabs([]);
                    setActiveTabId(null);
                    const firstReq = data.project.collections[0]?.requests[0];
                    if (firstReq) {
                      openRequestInTab(firstReq, data.project.collections[0].id);
                    }
                  }}
                  onForgetFolder={async (folderPath) => {
                    const res = await api.forgetProject(folderPath);
                    setConfig(res.config);
                  }}
                  onSaveMeta={async (meta) => {
                    const res = await api.saveProjectMeta(project.folderPath, meta);
                    setConfig(res.config);
                    setProject({
                      ...project,
                      settings: meta.settings,
                      auth: meta.auth,
                      headers: meta.headers,
                      preRequestScript: meta.preRequestScript,
                      postResponseScript: meta.postResponseScript,
                    });
                  }}
                />
              )}

              {page === 'settings' && (
                <SettingsPage
                  config={config}
                  onSaveConfig={async (updated) => {
                    const saved = await api.saveConfig(updated);
                    setConfig(saved);
                  }}
                  onOpenProjects={() => navigate('projects')}
                />
              )}
            </Suspense>
          </div>

          {visitedPages.has('http') && (
            <div className={page === 'http' ? 'flex flex-1 min-h-0 overflow-hidden' : 'hidden'}>
              <Sidebar
                project={project}
                history={history}
                activeRequestId={
                  activeTab?.tabType === 'request' ? activeTab.request.id : undefined
                }
                activeCollectionId={
                  activeTab?.tabType === 'collection'
                    ? activeTab.collection.id
                    : activeTab?.tabType === 'request' || activeTab?.tabType === 'folder'
                      ? activeTab.collectionId
                      : project.collections[0]?.id
                }
                activeFolderId={
                  activeTab?.tabType === 'folder' ? activeTab.folder.id : undefined
                }
                onOpenProjectModal={() => navigate('projects')}
                onOpenEnvModal={() => navigate('environments')}
                onOpenImportModal={() => setShowImportModal(true)}
                onSelectEnvironment={async (envId) => {
                  const meta: ProjectMeta = {
                    id: project.id,
                    name: project.name,
                    settings: project.settings,
                    activeEnvironmentId: envId,
                  };
                  await api.saveProjectMeta(project.folderPath, meta);
                  setProject({ ...project, activeEnvironmentId: envId });
                  notify('Active environment updated', 'info');
                }}
                onSelectCollectionEnvironment={async (collectionId, envId) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  if (!col) return;
                  const updated = { ...col, activeEnvironmentId: envId };
                  await api.saveCollection(project.folderPath, updated);
                  setProject({
                    ...project,
                    collections: project.collections.map((c) =>
                      c.id === collectionId ? updated : c
                    ),
                  });
                  notify('Collection environment updated', 'info');
                }}
                onCreateCollection={() =>
                  setPromptState({
                    title: 'New Collection',
                    label: 'Collection Name',
                    initialValue: 'New Collection',
                    confirmLabel: 'Create',
                    onConfirm: async (name) => {
                      const col: Collection = {
                        id: crypto.randomUUID(),
                        name,
                        variables: [],
                        folders: [],
                        requests: [makeBlankRequest('New Request')],
                      };
                      await api.saveCollection(project.folderPath, col);
                      setProject({ ...project, collections: [...project.collections, col] });
                      openRequestInTab(col.requests[0], col.id);
                      notify(`Created collection "${name}"`, 'success');
                    },
                  })
                }
                onEditCollection={(collectionId) => openCollectionInTab(collectionId)}
                onEditFolder={(collectionId, folderId) => openFolderInTab(collectionId, folderId)}
                onMoveRequest={async (requestId, fromCollectionId, toCollectionId, toFolderId, beforeRequestId) => {
                  const fromCol = project.collections.find((c) => c.id === fromCollectionId);
                  const toCol = project.collections.find((c) => c.id === toCollectionId);
                  if (!fromCol || !toCol) return;
                  const req = findRequestInCollection(fromCol, requestId);
                  if (!req) return;
                  if (fromCollectionId === toCollectionId) {
                    const stripped = removeRequestFromCollection(fromCol, requestId);
                    const moved = addRequestToCollection(stripped, req, toFolderId, beforeRequestId);
                    await api.saveCollection(project.folderPath, moved);
                    setProject({
                      ...project,
                      collections: project.collections.map((c) =>
                        c.id === fromCollectionId ? moved : c
                      ),
                    });
                  } else {
                    const updatedFrom = removeRequestFromCollection(fromCol, requestId);
                    const updatedTo = addRequestToCollection(toCol, req, toFolderId, beforeRequestId);
                    await api.saveCollection(project.folderPath, updatedFrom);
                    await api.saveCollection(project.folderPath, updatedTo);
                    setProject({
                      ...project,
                      collections: project.collections.map((c) =>
                        c.id === fromCollectionId
                          ? updatedFrom
                          : c.id === toCollectionId
                            ? updatedTo
                            : c
                      ),
                    });
                    setTabs((prev) =>
                      prev.map((t) =>
                        t.tabType === 'request' && t.request.id === requestId
                          ? { ...t, collectionId: toCollectionId }
                          : t
                      )
                    );
                  }
                  notify(`Moved "${req.name}"`, 'success');
                }}
                onRenameCollection={(collectionId) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  if (!col) return;
                  setPromptState({
                    title: 'Rename Collection',
                    label: 'Collection Name',
                    initialValue: col.name,
                    confirmLabel: 'Rename',
                    onConfirm: async (name) => {
                      const updated = { ...col, name };
                      await api.saveCollection(project.folderPath, updated);
                      setProject({
                        ...project,
                        collections: project.collections.map((c) =>
                          c.id === collectionId ? updated : c
                        ),
                      });
                      setTabs((prev) =>
                        prev.map((t) =>
                          t.tabType === 'collection' && t.collection.id === collectionId
                            ? { ...t, collection: { ...t.collection, name } }
                            : t
                        )
                      );
                      notify(`Renamed to "${name}"`, 'success');
                    },
                  });
                }}
                onCreateFolder={(collectionId) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  if (!col) return;
                  setPromptState({
                    title: 'New Folder',
                    label: 'Folder Name',
                    initialValue: 'New Folder',
                    confirmLabel: 'Create',
                    onConfirm: async (name) => {
                      const folder: CollectionFolder = {
                        id: crypto.randomUUID(),
                        name,
                        folders: [],
                        requests: [],
                      };
                      const updated = { ...col, folders: [...col.folders, folder] };
                      await api.saveCollection(project.folderPath, updated);
                      setProject({
                        ...project,
                        collections: project.collections.map((c) =>
                          c.id === collectionId ? updated : c
                        ),
                      });
                      setTabs((prev) =>
                        prev.map((t) =>
                          t.tabType === 'collection' && t.collection.id === collectionId
                            ? { ...t, collection: { ...t.collection, folders: updated.folders } }
                            : t
                        )
                      );
                      notify(`Created folder "${name}"`, 'success');
                    },
                  });
                }}
                onRenameFolder={(collectionId, folderId) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  if (!col) return;
                  const current = findFolderById(col.folders, folderId);
                  setPromptState({
                    title: 'Rename Folder',
                    label: 'Folder Name',
                    initialValue: current?.name ?? 'Folder',
                    confirmLabel: 'Rename',
                    onConfirm: async (name) => {
                      const updated = {
                        ...col,
                        folders: renameFolderInTree(col.folders, folderId, name),
                      };
                      await api.saveCollection(project.folderPath, updated);
                      setProject({
                        ...project,
                        collections: project.collections.map((c) =>
                          c.id === collectionId ? updated : c
                        ),
                      });
                      notify(`Renamed folder to "${name}"`, 'success');
                    },
                  });
                }}
                onDeleteFolder={(collectionId, folderId) => {
                  setConfirmState({
                    title: 'Delete Folder',
                    message: 'Delete this folder and all requests inside it?',
                    onConfirm: async () => {
                      const col = project.collections.find((c) => c.id === collectionId);
                      if (!col) return;
                      const updated = {
                        ...col,
                        folders: removeFolderFromTree(col.folders, folderId),
                      };
                      await api.saveCollection(project.folderPath, updated);
                      setProject({
                        ...project,
                        collections: project.collections.map((c) =>
                          c.id === collectionId ? updated : c
                        ),
                      });
                      setTabs((prev) =>
                        prev.map((t) =>
                          t.tabType === 'collection' && t.collection.id === collectionId
                            ? { ...t, collection: { ...t.collection, folders: updated.folders } }
                            : t
                        )
                      );
                      notify('Folder deleted', 'info');
                    },
                  });
                }}
                onRenameRequest={(collectionId, req) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  if (!col) return;
                  setPromptState({
                    title: 'Rename Request',
                    label: 'Request Name',
                    initialValue: req.name,
                    confirmLabel: 'Rename',
                    onConfirm: async (name) => {
                      const renamed = { ...req, name };
                      const updated = replaceRequestInCollection(col, renamed);
                      await api.saveCollection(project.folderPath, updated);
                      setProject({
                        ...project,
                        collections: project.collections.map((c) =>
                          c.id === collectionId ? updated : c
                        ),
                      });
                      setTabs((prev) =>
                        prev.map((t) =>
                          t.tabType === 'request' && t.request.id === req.id
                            ? { ...t, request: { ...t.request, name } }
                            : t
                        )
                      );
                      notify(`Renamed to "${name}"`, 'success');
                    },
                  });
                }}
                onDuplicateRequest={async (collectionId, req) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  if (!col) return;
                  const copy: HttpRequestItem = {
                    ...structuredClone(req),
                    id: crypto.randomUUID(),
                    name: `${req.name} (Copy)`,
                  };
                  const updated = { ...col, requests: [...col.requests, copy] };
                  await api.saveCollection(project.folderPath, updated);
                  setProject({
                    ...project,
                    collections: project.collections.map((c) =>
                      c.id === collectionId ? updated : c
                    ),
                  });
                  openRequestInTab(copy, collectionId);
                  notify(`Duplicated "${req.name}"`, 'success');
                }}
                onExportCollection={async (collectionId) => {
                  const col = await api.exportCollection(project.folderPath, collectionId);
                  const blob = new Blob([JSON.stringify(col, null, 2)], {
                    type: 'application/json',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${col.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.collection.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  notify(`Exported "${col.name}"`, 'success');
                }}
                onDeleteCollection={(collectionId) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  setConfirmState({
                    title: 'Delete Collection',
                    message: `Delete "${col?.name ?? 'Collection'}" and its saved JSON file?`,
                    onConfirm: async () => {
                      await api.deleteCollection(project.folderPath, collectionId);
                      setProject({
                        ...project,
                        collections: project.collections.filter(
                          (c) => c.id !== collectionId
                        ),
                      });
                      setTabs((prev) =>
                        prev.filter(
                          (t) =>
                            !(t.tabType === 'collection' && t.collection.id === collectionId)
                        )
                      );
                      notify('Collection deleted', 'info');
                    },
                  });
                }}
                onCreateRequest={async (collectionId, folderId) => {
                  const col = project.collections.find((c) => c.id === collectionId);
                  if (!col) return;
                  const req = makeBlankRequest('New Request');
                  const updatedCol = addRequestToCollection(col, req, folderId);
                  await api.saveCollection(project.folderPath, updatedCol);
                  setProject({
                    ...project,
                    collections: project.collections.map((c) =>
                      c.id === collectionId ? updatedCol : c
                    ),
                  });
                  openRequestInTab(req, collectionId);
                }}
                onDeleteRequest={(collectionId, requestId) => {
                  setConfirmState({
                    title: 'Delete Request',
                    message: 'Remove this request from the collection?',
                    onConfirm: async () => {
                      const col = project.collections.find((c) => c.id === collectionId);
                      if (!col) return;
                      const updatedCol = removeRequestFromCollection(col, requestId);
                      await api.saveCollection(project.folderPath, updatedCol);
                      setProject({
                        ...project,
                        collections: project.collections.map((c) =>
                          c.id === collectionId ? updatedCol : c
                        ),
                      });
                      notify('Request deleted', 'info');
                    },
                  });
                }}
                onSelectRequest={(req, collectionId) =>
                  openRequestInTab(req, collectionId)
                }
                onSelectHistory={(entry) => openRequestInTab(entry.requestSnapshot)}
                onClearHistory={() => {
                  setConfirmState({
                    title: 'Clear History',
                    message: 'Clear all recorded request history for this project?',
                    onConfirm: async () => {
                      await api.clearHistory(project.folderPath);
                      setHistory([]);
                      notify('History cleared', 'info');
                    },
                  });
                }}
                onBulkDelete={({ collectionIds, requests }) => {
                  const total = collectionIds.length + requests.length;
                  if (total === 0) return;
                  setConfirmState({
                    title: 'Bulk Delete',
                    message: `Delete ${collectionIds.length} collection(s) and ${requests.length} request(s)?`,
                    onConfirm: async () => {
                      const colSet = new Set(collectionIds);
                      for (const cid of collectionIds) {
                        await api.deleteCollection(project.folderPath, cid);
                      }
                      let nextCollections = project.collections.filter(
                        (c) => !colSet.has(c.id)
                      );
                      const reqsByCol = new Map<string, string[]>();
                      for (const { requestId, collectionId } of requests) {
                        if (colSet.has(collectionId)) continue;
                        const arr = reqsByCol.get(collectionId) ?? [];
                        arr.push(requestId);
                        reqsByCol.set(collectionId, arr);
                      }
                      for (const [cid, reqIds] of reqsByCol.entries()) {
                        const col = nextCollections.find((c) => c.id === cid);
                        if (!col) continue;
                        let updated = col;
                        for (const rid of reqIds) {
                          updated = removeRequestFromCollection(updated, rid);
                        }
                        await api.saveCollection(project.folderPath, updated);
                        nextCollections = nextCollections.map((c) =>
                          c.id === cid ? updated : c
                        );
                      }
                      const reqSet = new Set(requests.map((r) => r.requestId));
                      setProject({ ...project, collections: nextCollections });
                      setTabs((prev) =>
                        prev.filter((t) => {
                          if (t.tabType === 'collection' && colSet.has(t.collection.id)) {
                            return false;
                          }
                          if (t.tabType === 'folder' && colSet.has(t.collectionId)) {
                            return false;
                          }
                          if (
                            t.tabType === 'request' &&
                            (reqSet.has(t.request.id) ||
                              (t.collectionId && colSet.has(t.collectionId)))
                          ) {
                            return false;
                          }
                          return true;
                        })
                      );
                      notify(`Deleted ${total} item(s)`, 'info');
                    },
                  });
                }}
                onBulkDuplicate={async ({ collectionIds, requests }) => {
                  let nextCollections = [...project.collections];
                  const colSet = new Set(collectionIds);

                  for (const cid of collectionIds) {
                    const orig = nextCollections.find((c) => c.id === cid);
                    if (!orig) continue;
                    const cloned: Collection = {
                      ...structuredClone(orig),
                      id: crypto.randomUUID(),
                      name: `${orig.name} (Copy)`,
                    };
                    await api.saveCollection(project.folderPath, cloned);
                    nextCollections.push(cloned);
                  }

                  const reqsByCol = new Map<string, string[]>();
                  for (const { requestId, collectionId } of requests) {
                    if (colSet.has(collectionId)) continue;
                    const arr = reqsByCol.get(collectionId) ?? [];
                    arr.push(requestId);
                    reqsByCol.set(collectionId, arr);
                  }
                  for (const [cid, reqIds] of reqsByCol.entries()) {
                    const col = nextCollections.find((c) => c.id === cid);
                    if (!col) continue;
                    const copies: HttpRequestItem[] = [];
                    for (const rid of reqIds) {
                      const orig = findRequestInCollection(col, rid);
                      if (orig) {
                        copies.push({
                          ...structuredClone(orig),
                          id: crypto.randomUUID(),
                          name: `${orig.name} (Copy)`,
                        });
                      }
                    }
                    if (copies.length > 0) {
                      const updated = { ...col, requests: [...col.requests, ...copies] };
                      await api.saveCollection(project.folderPath, updated);
                      nextCollections = nextCollections.map((c) =>
                        c.id === cid ? updated : c
                      );
                    }
                  }
                  setProject({ ...project, collections: nextCollections });
                  notify(
                    `Copied ${collectionIds.length} collection(s) and ${requests.length} request(s)`,
                    'success'
                  );
                }}
                onBulkMoveRequests={async (requests, toCollectionId, toFolderId) => {
                  let nextCollections = [...project.collections];
                  const movedItems: HttpRequestItem[] = [];

                  const bySource = new Map<string, string[]>();
                  for (const { requestId, collectionId } of requests) {
                    const arr = bySource.get(collectionId) ?? [];
                    arr.push(requestId);
                    bySource.set(collectionId, arr);
                  }

                  for (const [cid, reqIds] of bySource.entries()) {
                    const col = nextCollections.find((c) => c.id === cid);
                    if (!col) continue;
                    let updated = col;
                    for (const rid of reqIds) {
                      const found = findRequestInCollection(updated, rid);
                      if (found) {
                        movedItems.push(found);
                        updated = removeRequestFromCollection(updated, rid);
                      }
                    }
                    await api.saveCollection(project.folderPath, updated);
                    nextCollections = nextCollections.map((c) =>
                      c.id === cid ? updated : c
                    );
                  }

                  let destCol = nextCollections.find((c) => c.id === toCollectionId);
                  if (destCol && movedItems.length > 0) {
                    for (const item of movedItems) {
                      destCol = addRequestToCollection(destCol, item, toFolderId);
                    }
                    await api.saveCollection(project.folderPath, destCol);
                    nextCollections = nextCollections.map((c) =>
                      c.id === toCollectionId ? destCol! : c
                    );
                    const movedIds = new Set(movedItems.map((m) => m.id));
                    setTabs((prev) =>
                      prev.map((t) =>
                        t.tabType === 'request' && movedIds.has(t.request.id)
                          ? { ...t, collectionId: toCollectionId }
                          : t
                      )
                    );
                  }

                  setProject({ ...project, collections: nextCollections });
                  notify(`Moved ${movedItems.length} request(s)`, 'success');
                }}
                onBulkExportCollections={async (collectionIds) => {
                  for (const cid of collectionIds) {
                    const col = await api.exportCollection(project.folderPath, cid);
                    const blob = new Blob([JSON.stringify(col, null, 2)], {
                      type: 'application/json',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${col.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.collection.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }
                  notify(`Exported ${collectionIds.length} collection(s)`, 'success');
                }}
              />

              <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
                {/* Tab Bar */}
                <div className="flex items-center overflow-x-auto border-b border-zinc-800 bg-zinc-900/50 px-1 pt-1">
                  {tabs.map((tab) => {
                    const active = tab.tabId === activeTabId;
                    return (
                      <WorkspaceTabPill
                        key={tab.tabId}
                        tab={tab}
                        active={active}
                        onSelect={() => setActiveTabId(tab.tabId)}
                        onClose={() => closeTab(tab.tabId)}
                        onCloseOthers={() => {
                          setTabs((prev) => prev.filter((t) => t.tabId === tab.tabId));
                          setActiveTabId(tab.tabId);
                        }}
                        onCloseAll={() => {
                          setTabs([]);
                          setActiveTabId(null);
                        }}
                        onDuplicateRequest={
                          tab.tabType === 'request'
                            ? () =>
                              openRequestInTab(
                                {
                                  ...structuredClone(tab.request),
                                  id: crypto.randomUUID(),
                                  name: `${tab.request.name} (Copy)`,
                                },
                                tab.collectionId
                              )
                            : undefined
                        }
                      />
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleNewScratchTab}
                    className="ml-1 rounded p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                    title="New Request Tab"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <Suspense fallback={<LoadingSpinner label="Loading HTTP Studio..." />}>
                  {activeTab ? (
                    activeTab.tabType === 'collection' ? (
                      <CollectionEditor
                        collection={activeTab.collection}
                        folderPath={project.folderPath}
                        isDirty={activeTab.isDirty}
                        tabSize={appSettings.tabSize}
                        showLineNumbers={appSettings.showLineNumbers}
                        autoClosePairs={appSettings.autoClosePairs}
                        onChange={(updated) =>
                          updateActiveCollectionTab({ collection: updated, isDirty: true })
                        }
                        onSave={handleSaveTab}
                      />
                    ) : activeTab.tabType === 'folder' ? (
                      <FolderEditor
                        folder={activeTab.folder}
                        collectionName={activeTab.collectionName}
                        isDirty={activeTab.isDirty}
                        onChange={(updated) =>
                          updateActiveFolderTab({ folder: updated, isDirty: true })
                        }
                        onSave={handleSaveTab}
                      />
                    ) : appSettings.splitLayout === 'horizontal' ? (
                      <ResizableSplit
                        storageKey="lp-split-http-horizontal"
                        defaultRatio={50}
                        left={
                          <div className="flex h-full flex-col overflow-y-auto">
                            <RequestEditor
                              request={activeTab.request}
                              isDirty={activeTab.isDirty}
                              isSending={isSending}
                              canSave={Boolean(activeTab.collectionId)}
                              folderPath={project.folderPath}
                              tabSize={appSettings.tabSize}
                              showLineNumbers={appSettings.showLineNumbers}
                              autoClosePairs={appSettings.autoClosePairs}
                              appDefaultHeaders={appSettings.defaultHeaders}
                              inheritedHeaders={(() => {
                                const list: Array<{ source: string; key: string; value: string }> = [];
                                const col = project.collections.find(
                                  (c) => c.id === activeTab.collectionId
                                );
                                for (const h of project.headers ?? []) {
                                  if (h.enabled && h.key.trim()) list.push({ source: 'Project', key: h.key, value: h.value });
                                }
                                for (const h of col?.headers ?? []) {
                                  if (h.enabled && h.key.trim()) list.push({ source: col?.name ?? 'Collection', key: h.key, value: h.value });
                                }
                                return list;
                              })()}
                              availableVars={(() => {
                                const map: Record<string, string> = {};
                                const activeEnv = project.environments.find(
                                  (e) => e.id === project.activeEnvironmentId
                                );
                                const col = project.collections.find(
                                  (c) => c.id === activeTab.collectionId
                                );
                                const colEnv = col?.environments?.find(
                                  (e) => e.id === col.activeEnvironmentId
                                );
                                for (const list of [
                                  config.globalVariables,
                                  project.variables ?? [],
                                  activeEnv?.variables ?? [],
                                  col?.variables ?? [],
                                  colEnv?.variables ?? [],
                                ]) {
                                  for (const item of list) {
                                    if (item.enabled && item.key.trim()) {
                                      map[item.key.trim()] = item.secret ? '••••••' : item.value;
                                    }
                                  }
                                }
                                return map;
                              })()}
                              onChange={(updated) =>
                                updateActiveRequestTab({ request: updated, isDirty: true })
                              }
                              onSend={handleSend}
                              onSave={handleSaveTab}
                              onOpenLoadTest={() => {
                                setLoadTestSeed({
                                  request: structuredClone(activeTab.request),
                                  collectionId: activeTab.collectionId,
                                  key: Date.now(),
                                });
                                navigate('load-test');
                              }}
                              onPasteCurl={handlePasteCurl}
                            />
                          </div>
                        }
                        right={
                          <ResponseViewer
                            response={activeTab.response}
                            previousResponse={activeTab.previousResponse}
                            examples={activeTab.request.examples ?? []}
                            onSaveVarToEnv={handleSaveVarToEnv}
                            onSaveExample={(example) => {
                              updateActiveRequestTab({
                                request: {
                                  ...activeTab.request,
                                  examples: [...(activeTab.request.examples ?? []), example],
                                },
                                isDirty: true,
                              });
                            }}
                            onGenerateSchema={(schemaJson) => {
                              updateActiveRequestTab({
                                request: {
                                  ...activeTab.request,
                                  responseSchema: schemaJson,
                                },
                                isDirty: true,
                              });
                            }}
                            onSendToTools={(tab, payload) => {
                              setToolsSeed({ tab, ...payload, key: Date.now() });
                              navigate('tools');
                            }}
                            isSending={isSending}
                            previewCapKb={appSettings.previewCapKb}
                            fontSize={appSettings.editorFontSize}
                            wordWrap={appSettings.wordWrap}
                          />
                        }
                      />
                    ) : (
                      <div className="flex flex-1 flex-col overflow-hidden">
                        <div className="flex flex-col">
                          <RequestEditor
                            request={activeTab.request}
                            isDirty={activeTab.isDirty}
                            isSending={isSending}
                            canSave={Boolean(activeTab.collectionId)}
                            folderPath={project.folderPath}
                            tabSize={appSettings.tabSize}
                            showLineNumbers={appSettings.showLineNumbers}
                            autoClosePairs={appSettings.autoClosePairs}
                            appDefaultHeaders={appSettings.defaultHeaders}
                            inheritedHeaders={(() => {
                              const list: Array<{ source: string; key: string; value: string }> = [];
                              const col = project.collections.find(
                                (c) => c.id === activeTab.collectionId
                              );
                              for (const h of project.headers ?? []) {
                                if (h.enabled && h.key.trim()) list.push({ source: 'Project', key: h.key, value: h.value });
                              }
                              for (const h of col?.headers ?? []) {
                                if (h.enabled && h.key.trim()) list.push({ source: col?.name ?? 'Collection', key: h.key, value: h.value });
                              }
                              return list;
                            })()}
                            availableVars={(() => {
                              const map: Record<string, string> = {};
                              const activeEnv = project.environments.find(
                                (e) => e.id === project.activeEnvironmentId
                              );
                              const col = project.collections.find(
                                (c) => c.id === activeTab.collectionId
                              );
                              const colEnv = col?.environments?.find(
                                (e) => e.id === col.activeEnvironmentId
                              );
                              for (const list of [
                                config.globalVariables,
                                project.variables ?? [],
                                activeEnv?.variables ?? [],
                                col?.variables ?? [],
                                colEnv?.variables ?? [],
                              ]) {
                                for (const item of list) {
                                  if (item.enabled && item.key.trim()) {
                                    map[item.key.trim()] = item.secret ? '••••••' : item.value;
                                  }
                                }
                              }
                              return map;
                            })()}
                            onChange={(updated) =>
                              updateActiveRequestTab({ request: updated, isDirty: true })
                            }
                            onSend={handleSend}
                            onSave={handleSaveTab}
                            onOpenLoadTest={() => {
                              setLoadTestSeed({
                                request: structuredClone(activeTab.request),
                                collectionId: activeTab.collectionId,
                                key: Date.now(),
                              });
                              navigate('load-test');
                            }}
                            onPasteCurl={handlePasteCurl}
                          />
                        </div>
                        <ResponseViewer
                          response={activeTab.response}
                          previousResponse={activeTab.previousResponse}
                          examples={activeTab.request.examples ?? []}
                          onSaveVarToEnv={handleSaveVarToEnv}
                          onSaveExample={(example) => {
                            updateActiveRequestTab({
                              request: {
                                ...activeTab.request,
                                examples: [...(activeTab.request.examples ?? []), example],
                              },
                              isDirty: true,
                            });
                          }}
                          onGenerateSchema={(schemaJson) => {
                            updateActiveRequestTab({
                              request: {
                                ...activeTab.request,
                                responseSchema: schemaJson,
                              },
                              isDirty: true,
                            });
                          }}
                          onSendToTools={(tab, payload) => {
                            setToolsSeed({ tab, ...payload, key: Date.now() });
                            navigate('tools');
                          }}
                          isSending={isSending}
                          previewCapKb={appSettings.previewCapKb}
                          fontSize={appSettings.editorFontSize}
                          wordWrap={appSettings.wordWrap}
                        />
                      </div>
                    )
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-zinc-500">
                      <p>No open tabs.</p>
                      <button
                        type="button"
                        onClick={handleNewScratchTab}
                        className="rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
                      >
                        New Request
                      </button>
                    </div>
                  )}
                </Suspense>
              </main>
            </div>
          )}
        </div>

        {showImportModal && (
          <Suspense fallback={<LoadingSpinner overlay label="Loading import..." />}>
            <ImportModal
              folderPath={project.folderPath}
              onClose={() => setShowImportModal(false)}
              onImportedCollection={(col) => {
                setProject((prev) =>
                  prev ? { ...prev, collections: [...prev.collections, col] } : prev
                );
                notify(`Imported collection "${col.name}"`, 'success');
              }}
              onImportedEnvironment={(env) => {
                setProject((prev) =>
                  prev
                    ? {
                      ...prev,
                      environments: [...prev.environments, env],
                      activeEnvironmentId: env.id,
                    }
                    : prev
                );
                notify(`Imported environment "${env.name}"`, 'success');
              }}
              onImportedWorkspace={(updatedProject) => {
                setProject(updatedProject);
                notify(`Imported workspace "${updatedProject.name}"`, 'success');
              }}
              onImportedCurl={(req) => {
                openRequestInTab(req);
                notify('Imported cURL request', 'success');
              }}
            />
          </Suspense>
        )}

        {showLoadTestModal && activeTab && activeTab.tabType === 'request' && (
          <Suspense fallback={<LoadingSpinner overlay label="Loading load test..." />}>
            <LoadTestModal
              request={activeTab.request}
              collectionId={activeTab.collectionId}
              folderPath={project.folderPath}
              onClose={() => setShowLoadTestModal(false)}
            />
          </Suspense>
        )}

        {showCommandPalette && (
          <Suspense fallback={<LoadingSpinner overlay label="Loading search..." />}>
            <CommandPalette
              project={project}
              features={appSettings.features}
              onClose={() => setShowCommandPalette(false)}
              onNavigate={navigate}
              onSelectRequest={(req, colId) => openRequestInTab(req, colId)}
            />
          </Suspense>
        )}

        {showFindReplace && (
          <Suspense fallback={<LoadingSpinner overlay label="Loading find & replace..." />}>
            <FindReplaceModal
              project={project}
              onClose={() => setShowFindReplace(false)}
              onUpdatedProject={setProject}
              onSelectRequest={(req, colId) => {
                navigate('http');
                openRequestInTab(req, colId);
              }}
            />
          </Suspense>
        )}

        {showDevToolbox && (
          <Suspense fallback={<LoadingSpinner overlay label="Loading dev toolbox..." />}>
            <DevToolboxModal
              activeRequest={activeTab?.tabType === 'request' ? activeTab.request : null}
              onClose={() => setShowDevToolbox(false)}
            />
          </Suspense>
        )}

        {promptState && (
          <PromptDialog
            title={promptState.title}
            label={promptState.label}
            initialValue={promptState.initialValue}
            confirmLabel={promptState.confirmLabel}
            onCancel={() => setPromptState(null)}
            onConfirm={async (value) => {
              const fn = promptState.onConfirm;
              setPromptState(null);
              await fn(value);
            }}
          />
        )}

        {confirmState && (
          <ConfirmDialog
            title={confirmState.title}
            message={confirmState.message}
            onCancel={() => setConfirmState(null)}
            onConfirm={async () => {
              try {
                await confirmState.onConfirm();
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Action failed', 'error');
              } finally {
                setConfirmState(null);
              }
            }}
          />
        )}

        {showCookieJar && (
          <Suspense fallback={<LoadingSpinner overlay label="Loading cookie jar..." />}>
            <CookieJarDrawer
              folderPath={project.folderPath}
              onClose={() => setShowCookieJar(false)}
            />
          </Suspense>
        )}

        {showProxyCapture && (
          <Suspense fallback={<LoadingSpinner overlay label="Loading proxy capture..." />}>
            <ProxyCaptureDrawer
              folderPath={project.folderPath}
              collections={project.collections}
              onSavedCollection={(updatedCol) => {
                setProject((prev) =>
                  prev
                    ? {
                      ...prev,
                      collections: prev.collections.map((c) =>
                        c.id === updatedCol.id ? updatedCol : c
                      ),
                    }
                    : prev
                );
              }}
              onClose={() => setShowProxyCapture(false)}
            />
          </Suspense>
        )}

        {showConsole && (
          <div className="fixed bottom-0 left-16 right-0 z-40 flex h-56 flex-col border-t border-zinc-800 bg-zinc-950/95 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-zinc-200">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                <span>Global Network Console ({consoleLogs.length})</span>
              </div>
              <div className="flex items-center gap-2">
                <AppSelect
                  ariaLabel="Console log source"
                  value={consoleSource}
                  onValueChange={setConsoleSource}
                  options={[
                    { value: 'all', label: 'All Sources' },
                    { value: 'http', label: 'HTTP' },
                    { value: 'script', label: 'Script' },
                    { value: 'mcp', label: 'MCP' },
                    { value: 'grpc', label: 'gRPC' },
                    { value: 'monitor', label: 'Monitor' },
                  ]}
                  className="h-6 text-[11px]"
                />
                <Input
                  type="text"
                  value={consoleSearch}
                  onChange={(e) => setConsoleSearch(e.target.value)}
                  placeholder="Filter logs..."
                  className="h-6 w-36 py-0.5 text-[11px]"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={async () => {
                    const res = await api.getConsoleLogs();
                    setConsoleLogs(res.logs);
                  }}
                >
                  Refresh
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={async () => {
                    await api.clearConsoleLogs();
                    setConsoleLogs([]);
                  }}
                  className="hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowConsole(false)}
                  className="h-6 w-6"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px]">
              {consoleLogs.length === 0 ? (
                <div className="py-6 text-center text-zinc-500">
                  No console events yet. Send an HTTP request, run a Monitor, or invoke gRPC.
                </div>
              ) : (
                consoleLogs
                  .filter((entry) => {
                    if (consoleSource !== 'all' && entry.source !== consoleSource) return false;
                    const q = consoleSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      entry.summary.toLowerCase().includes(q) ||
                      (entry.detail ?? '').toLowerCase().includes(q)
                    );
                  })
                  .map((entry) => (
                    <div key={entry.id} className="mb-1.5 border-b border-zinc-800/50 pb-1.5">
                      <div className="flex gap-2">
                        <span className="shrink-0 text-zinc-500">{entry.timestamp.slice(11, 19)}</span>
                        <span className="shrink-0 uppercase text-indigo-400">[{entry.source}]</span>
                        <span
                          className={
                            entry.level === 'error'
                              ? 'text-rose-400'
                              : entry.level === 'warn'
                                ? 'text-amber-400'
                                : 'text-zinc-300'
                          }
                        >
                          {entry.summary}
                        </span>
                      </div>
                      {entry.detail && (
                        <div className="mt-1 ml-16 flex items-start justify-between gap-2 rounded border border-rose-500/20 bg-rose-500/5 px-2 py-1 font-mono text-[10px] whitespace-pre-wrap break-all text-rose-300 devforge-console-detail">
                          <span>{entry.detail}</span>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(entry.detail ?? '', { toastMessage: 'Copied error details' })
                            }
                            className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                            title="Copy details"
                          >
                            Copy
                          </button>
                        </div>
                      )}
                    </div>
                  ))
              )}
            </div>
          </div>
        )}
      </div>
      <ClipboardDetector
        onOpenTool={(tab, value) => {
          setToolsSeed({ tab, jsonText: value, key: Date.now() });
          navigate('tools');
        }}
      />
      <GlobalRichTooltip />
    </ContextMenuProvider>
  );
}

// Tree mutation helpers
function addRequestToCollection(
  col: Collection,
  req: HttpRequestItem,
  folderId?: string,
  beforeRequestId?: string
): Collection {
  const insertIntoList = (list: HttpRequestItem[]) => {
    if (!beforeRequestId) return [...list, req];
    const idx = list.findIndex((r) => r.id === beforeRequestId);
    if (idx === -1) return [...list, req];
    const copy = [...list];
    copy.splice(idx, 0, req);
    return copy;
  };
  if (!folderId) {
    return { ...col, requests: insertIntoList(col.requests) };
  }
  const addToFolder = (folder: CollectionFolder): CollectionFolder =>
    folder.id === folderId
      ? { ...folder, requests: insertIntoList(folder.requests) }
      : { ...folder, folders: folder.folders.map(addToFolder) };
  return { ...col, folders: col.folders.map(addToFolder) };
}

function replaceRequestInCollection(
  col: Collection,
  req: HttpRequestItem
): Collection {
  const replaceInFolder = (folder: CollectionFolder): CollectionFolder => ({
    ...folder,
    requests: folder.requests.map((r) => (r.id === req.id ? req : r)),
    folders: folder.folders.map(replaceInFolder),
  });
  return {
    ...col,
    requests: col.requests.map((r) => (r.id === req.id ? req : r)),
    folders: col.folders.map(replaceInFolder),
  };
}

function removeRequestFromCollection(
  col: Collection,
  requestId: string
): Collection {
  const removeFromFolder = (folder: CollectionFolder): CollectionFolder => ({
    ...folder,
    requests: folder.requests.filter((r) => r.id !== requestId),
    folders: folder.folders.map(removeFromFolder),
  });
  return {
    ...col,
    requests: col.requests.filter((r) => r.id !== requestId),
    folders: col.folders.map(removeFromFolder),
  };
}

function findFolderById(
  folders: CollectionFolder[],
  folderId: string
): CollectionFolder | null {
  for (const f of folders) {
    if (f.id === folderId) return f;
    const sub = findFolderById(f.folders, folderId);
    if (sub) return sub;
  }
  return null;
}

function renameFolderInTree(
  folders: CollectionFolder[],
  folderId: string,
  name: string
): CollectionFolder[] {
  return folders.map((f) =>
    f.id === folderId
      ? { ...f, name }
      : { ...f, folders: renameFolderInTree(f.folders, folderId, name) }
  );
}

function removeFolderFromTree(
  folders: CollectionFolder[],
  folderId: string
): CollectionFolder[] {
  return folders
    .filter((f) => f.id !== folderId)
    .map((f) => ({ ...f, folders: removeFolderFromTree(f.folders, folderId) }));
}

function replaceFolderInTree(
  folders: CollectionFolder[],
  updated: CollectionFolder
): CollectionFolder[] {
  return folders.map((f) =>
    f.id === updated.id
      ? updated
      : { ...f, folders: replaceFolderInTree(f.folders, updated) }
  );
}

function findRequestInCollection(
  col: Collection,
  requestId: string
): HttpRequestItem | null {
  const direct = col.requests.find((r) => r.id === requestId);
  if (direct) return direct;
  const searchFolders = (folders: CollectionFolder[]): HttpRequestItem | null => {
    for (const f of folders) {
      const found = f.requests.find((r) => r.id === requestId);
      if (found) return found;
      const nested = searchFolders(f.folders);
      if (nested) return nested;
    }
    return null;
  };
  return searchFolders(col.folders);
}
