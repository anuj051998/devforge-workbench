import {
  Activity,
  Braces,
  Bug,
  CheckSquare,
  Chrome,
  Code2,
  Cpu,
  Database,
  Eye,
  FileCode2,
  FileText,
  FolderSearch,
  Gauge,
  GitBranch,
  GitCompare,
  GitCompareArrows,
  Globe,
  ImageDown,
  Inbox,
  KeyRound,
  Layers,
  ListChecks,
  Mail,
  Network,
  Palette,
  QrCode,
  Radio,
  Regex,
  ScrollText,
  Send,
  ShieldAlert,
  Sparkles,
  StickyNote,
  Table,
  Table2,
  Type,
  Webhook,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from './api';

export type UnifiedToolCategory =
  | 'API & Protocols'
  | 'Automation & Testing'
  | 'Servers, Mocks & Cloud'
  | 'SQL & Database'
  | 'Architecture & Docs'
  | 'JSON & Data'
  | 'Files, Diff & Git'
  | 'Patterns & Security';

export interface UnifiedToolDef {
  id: string;
  label: string;
  railLabel: string;
  desc: string;
  category: UnifiedToolCategory;
  route: string; // hash route without '#/', e.g. 'http', 'mcp', 'tools/json-query'
  icon: LucideIcon;
  featureKey?: string;
  keywords?: string[];
}

export const UNIFIED_CATEGORIES: UnifiedToolCategory[] = [
  'API & Protocols',
  'Automation & Testing',
  'Servers, Mocks & Cloud',
  'SQL & Database',
  'JSON & Data',
  'Files, Diff & Git',
  'Architecture & Docs',
  'Patterns & Security',
];

export const UNIFIED_TOOLS: UnifiedToolDef[] = [
  // API & Protocols
  {
    id: 'http',
    label: 'HTTP / REST Client',
    railLabel: 'HTTP',
    desc: 'Send REST requests, scripts, auth & schemas',
    category: 'API & Protocols',
    route: 'http',
    icon: Send,
  },
  {
    id: 'ws',
    label: 'WebSocket & SSE',
    railLabel: 'WS/SSE',
    desc: 'Real-time WebSocket & Server-Sent Events',
    category: 'API & Protocols',
    route: 'ws',
    icon: Radio,
  },
  {
    id: 'grpc',
    label: 'gRPC Studio',
    railLabel: 'gRPC',
    desc: 'Proto-driven gRPC unary & reflection calls',
    category: 'API & Protocols',
    route: 'grpc',
    icon: FileCode2,
  },
  {
    id: 'mcp',
    label: 'MCP Studio',
    railLabel: 'MCP',
    desc: 'Test stdio & Streamable HTTP MCP servers',
    category: 'API & Protocols',
    route: 'mcp',
    icon: Cpu,
  },

  // Automation & Testing
  {
    id: 'flows',
    label: 'API Flows',
    railLabel: 'Flows',
    desc: 'Visual multi-step API sequence builder',
    category: 'Automation & Testing',
    route: 'flows',
    icon: GitBranch,
  },
  {
    id: 'runner',
    label: 'Collection Runner',
    railLabel: 'Runner',
    desc: 'Run collections with assertions & stats',
    category: 'Automation & Testing',
    route: 'runner',
    icon: ListChecks,
  },
  {
    id: 'load-test',
    label: 'HTTP Load Tester',
    railLabel: 'Load',
    desc: 'Concurrent stress testing & p95/p99 latency',
    category: 'Automation & Testing',
    route: 'load-test',
    icon: Gauge,
  },
  {
    id: 'monitors',
    label: 'Scheduled Monitors',
    railLabel: 'Monitor',
    desc: 'Periodic health checks & alerts',
    category: 'Automation & Testing',
    route: 'monitors',
    icon: Activity,
  },
  {
    id: 'shadow-replay',
    label: 'Shadow Traffic Replay',
    railLabel: 'Shadow',
    desc: 'Dual-target parity & drift diff',
    category: 'Automation & Testing',
    route: 'tools/shadow-replay',
    icon: GitCompareArrows,
  },
  {
    id: 'contract-guard',
    label: 'Contract Drift Guard',
    railLabel: 'Contract',
    desc: 'Breaking schema change gate',
    category: 'Automation & Testing',
    route: 'tools/contract-guard',
    icon: ShieldAlert,
  },

  // Servers, Mocks & Cloud
  {
    id: 'mock',
    label: 'Local Mock Server',
    railLabel: 'Mock',
    desc: 'Mock endpoints, stateful CRUD & JS rules',
    category: 'Servers, Mocks & Cloud',
    route: 'mock',
    icon: Radio,
  },
  {
    id: 'service-bus-emulator',
    label: 'Service Bus Emulator',
    railLabel: 'SvcBus',
    desc: 'Local Azure AMQP 1.0 broker (.NET SDK ready)',
    category: 'Servers, Mocks & Cloud',
    route: 'tools/service-bus-emulator',
    icon: Inbox,
  },
  {
    id: 'browser-recorder',
    label: 'Browser Tab Recorder',
    railLabel: 'Recorder',
    desc: 'Record tab APIs & timings -> Collection',
    category: 'Servers, Mocks & Cloud',
    route: 'tools/browser-recorder',
    icon: Chrome,
  },
  {
    id: 'live-sequence',
    label: 'Live Sequence & Flow Gen',
    railLabel: 'Sequence',
    desc: 'Capture proxy traffic -> Diagram & Flow',
    category: 'Servers, Mocks & Cloud',
    route: 'tools/live-sequence',
    icon: Activity,
  },
  {
    id: 'smtp-catcher',
    label: 'SMTP / Email Catcher',
    railLabel: 'SMTP',
    desc: 'Local SMTP server to capture & preview emails',
    category: 'Servers, Mocks & Cloud',
    route: 'tools/smtp-catcher',
    icon: Mail,
    featureKey: 'smtpCatcher',
    keywords: ['email', 'mail', 'inbox', 'test mail'],
  },
  {
    id: 'webhook-catcher',
    label: 'Webhook & Callback Catcher',
    railLabel: 'Webhooks',
    desc: 'Local RequestBin endpoints with HMAC verification & replay',
    category: 'Servers, Mocks & Cloud',
    route: 'tools/webhook-catcher',
    icon: Webhook,
    featureKey: 'webhookCatcher',
    keywords: ['requestbin', 'callback', 'hook', 'stripe', 'github', 'hmac'],
  },

  // Architecture & Docs
  {
    id: 'architecture-designer',
    label: 'Architecture Designer',
    railLabel: 'Arch',
    desc: 'Draw.io-style canvas with Azure/AWS/GCP icons',
    category: 'Architecture & Docs',
    route: 'tools/architecture-designer',
    icon: Layers,
  },
  {
    id: 'diagrams',
    label: 'Diagrams (Mermaid)',
    railLabel: 'Diagrams',
    desc: 'Sequence, Flowchart, ERD & State diagrams',
    category: 'Architecture & Docs',
    route: 'tools/diagrams',
    icon: Workflow,
  },
  {
    id: 'md-preview',
    label: 'Markdown Preview',
    railLabel: 'Markdown',
    desc: 'GFM tables, code blocks & PDF export',
    category: 'Architecture & Docs',
    route: 'tools/md-preview',
    icon: FileText,
  },

  // Files, Diff & Git
  {
    id: 'folder-compare',
    label: 'Folder Compare',
    railLabel: 'Folders',
    desc: 'WinMerge-style directory diff & sync',
    category: 'Files, Diff & Git',
    route: 'tools/folder-compare',
    icon: FolderSearch,
  },
  {
    id: 'diff',
    label: 'Deep Diff',
    railLabel: 'Diff',
    desc: 'JSON, .env & plain text compare',
    category: 'Files, Diff & Git',
    route: 'tools/diff',
    icon: GitCompare,
  },
  {
    id: 'json-preview',
    label: 'JSON Preview',
    railLabel: 'JSON Tree',
    desc: 'Tree viewer, search & copy JSONPath',
    category: 'JSON & Data',
    route: 'tools/json-preview',
    icon: Eye,
  },
  {
    id: 'json-query',
    label: 'JSON Query',
    railLabel: 'JSON SQL',
    desc: 'SQL-over-JSON & JSONPath queries',
    category: 'JSON & Data',
    route: 'tools/json-query',
    icon: Braces,
  },
  {
    id: 'json',
    label: 'JSON \u2192 Code',
    railLabel: 'CodeGen',
    desc: 'Generate C#, TS, Python, Go, Java, SQL & YAML',
    category: 'JSON & Data',
    route: 'tools/json',
    icon: Code2,
  },
  {
    id: 'data-format',
    label: 'Data Converter',
    railLabel: 'Convert',
    desc: 'Convert between JSON, CSV, Markdown Table, YAML & SQL',
    category: 'JSON & Data',
    route: 'tools/data-format',
    icon: Table2,
  },
  {
    id: 'code-formatter',
    label: 'Code & Data Formatter',
    railLabel: 'Formatter',
    desc: 'Format & minify JSON, SQL, XML/HTML, CSS & YAML',
    category: 'JSON & Data',
    route: 'tools/code-formatter',
    icon: Sparkles,
  },
  {
    id: 'fake-data',
    label: 'Fake Data & Seed Gen',
    railLabel: 'FakeData',
    desc: 'Generate realistic JSON, CSV & SQL seed datasets',
    category: 'JSON & Data',
    route: 'tools/fake-data',
    icon: Database,
    featureKey: 'fakeDataGen',
  },
  {
    id: 'har-curl-analyzer',
    label: 'HAR & cURL Analyzer',
    railLabel: 'HAR/cURL',
    desc: 'Inspect HAR waterfalls & parse batch cURL commands',
    category: 'Files, Diff & Git',
    route: 'tools/har-curl-analyzer',
    icon: FileCode2,
    featureKey: 'harCurlAnalyzer',
  },
  {
    id: 'port-inspector',
    label: 'Local Port & Process Inspector',
    railLabel: 'Ports',
    desc: 'Inspect active local ports/PIDs, ping TCP & stop processes',
    category: 'Servers, Mocks & Cloud',
    route: 'tools/port-inspector',
    icon: Network,
    featureKey: 'portInspector',
    keywords: ['pid', 'kill', 'tcp', 'netstat', 'listening'],
  },
  {
    id: 'table-designer',
    label: 'Database Table Designer',
    railLabel: 'Tables',
    desc: 'Design SQL tables, relationships, JOIN queries & ER diagrams',
    category: 'SQL & Database',
    route: 'tools/table-designer',
    icon: Table,
    featureKey: 'tableDesigner',
    keywords: ['sql', 'schema', 'erd', 'postgres', 'mysql', 'mssql', 'ddl'],
  },
  {
    id: 'smart-notes',
    label: 'Smart Dev Notes & Runbooks',
    railLabel: 'Notes',
    desc: 'Markdown notes, checklists, tags & runbooks',
    category: 'Architecture & Docs',
    route: 'tools/smart-notes',
    icon: StickyNote,
    featureKey: 'smartNotes',
  },
  {
    id: 'release-checklist',
    label: 'Release & PR Checklist',
    railLabel: 'Checklist',
    desc: 'Workspace-scoped release checklists with priorities & progress',
    category: 'Architecture & Docs',
    route: 'tools/release-checklist',
    icon: CheckSquare,
    featureKey: 'releaseChecklist',
  },
  {
    id: 'svg-color-studio',
    label: 'SVG, Base64 & Color',
    railLabel: 'SVG/Color',
    desc: 'SVG preview/JSX, image Base64 & WCAG contrast',
    category: 'Architecture & Docs',
    route: 'tools/svg-color-studio',
    icon: Palette,
    keywords: ['icon', 'vector', 'image', 'hex', 'rgb', 'palette', 'contrast'],
  },
  {
    id: 'image-compressor',
    label: 'Image Size Reducer',
    railLabel: 'ImgShrink',
    desc: 'Compress & resize PNG, JPEG, WebP images locally in browser',
    category: 'Architecture & Docs',
    route: 'tools/image-compressor',
    icon: ImageDown,
    keywords: ['image', 'compress', 'reduce', 'resize', 'webp', 'jpeg', 'png', 'optimize', 'shrink', 'size'],
  },
  {
    id: 'text-transformer',
    label: 'Text & Case Transformer',
    railLabel: 'Text Ops',
    desc: 'Dedupe, sort, case convert, SQL IN & extractors',
    category: 'Files, Diff & Git',
    route: 'tools/text-transformer',
    icon: Type,
  },
  {
    id: 'log-viewer',
    label: 'Log & NDJSON Viewer',
    railLabel: 'Logs',
    desc: 'Filter logs by level, parse NDJSON & stack traces',
    category: 'Files, Diff & Git',
    route: 'tools/log-viewer',
    icon: ScrollText,
  },
  {
    id: 'git-helper',
    label: 'Git Helper',
    railLabel: 'Git',
    desc: 'Draft commit messages, PR descriptions & release notes from diffs',
    category: 'Files, Diff & Git',
    route: 'tools/git-helper',
    icon: GitBranch,
  },

  {
    id: 'json-to-sql',
    label: 'JSON to SQL Insert',
    railLabel: 'JSON\u2192SQL',
    desc: 'Map JSON arrays to multi-dialect SQL INSERTs & bulk dummy data',
    category: 'SQL & Database',
    route: 'tools/json-to-sql',
    icon: Database,
    keywords: ['json-to-sql', 'json to sql insert', 'insert', 'bulk', 'sql', 'seed', 'mapping'],
  },

  {
    id: 'stack-trace-analyzer',
    label: 'Stack Trace Analyzer',
    railLabel: 'StackTrace',
    desc: 'Parse JS, .NET, Java, Python & Go traces to pinpoint root cause',
    category: 'Patterns & Security',
    route: 'tools/stack-trace-analyzer',
    icon: Bug,
    keywords: ['stack', 'trace', 'error', 'exception', 'crash', 'traceback', 'panic', 'debug'],
  },

  {
    id: 'image-color-picker',
    label: 'Image Color Picker',
    railLabel: 'Image',
    desc: 'Image Color Picker developer tool',
    category: 'Architecture & Docs',
    route: 'tools/image-color-picker',
    icon: Sparkles,
    keywords: ['image-color-picker', 'image color picker', 'image', 'color', 'picker', 'eyedropper', 'palette', 'hex', 'rgb', 'hsl', 'swatch'],
  },

  {
    id: 'timezone-converter',
    label: 'Timezone & Timestamp',
    railLabel: 'Timezone',
    desc: 'Timezone & Timestamp developer tool',
    category: 'Patterns & Security',
    route: 'tools/timezone-converter',
    icon: Sparkles,
    keywords: ['timezone-converter', 'timezone & timestamp', 'timezone', 'converter', 'timestamp', 'utc', 'ist', 'est', 'pst', 'epoch', 'iso', 'date', 'time', 'convert'],
  },

  // Patterns & Security
  {
    id: 'regex-cron',
    label: 'Regex & Cron Lab',
    railLabel: 'Regex',
    desc: 'Pattern tester & next 10 cron runs',
    category: 'Patterns & Security',
    route: 'tools/regex-cron',
    icon: Regex,
  },
  {
    id: 'toolbox-jwt',
    label: 'JWT Decoder',
    railLabel: 'JWT',
    desc: 'Inspect JWT claims & expiry',
    category: 'Patterns & Security',
    route: 'tools/toolbox-jwt',
    icon: KeyRound,
    keywords: ['token', 'bearer', 'auth', 'claims', 'decode', 'signature'],
  },
  {
    id: 'toolbox-conv',
    label: 'Quick Converters',
    railLabel: 'Convert',
    desc: 'Base64, URL, UUID & Epoch converters',
    category: 'Patterns & Security',
    route: 'tools/toolbox-conv',
    icon: Code2,
    keywords: ['encode', 'decode', 'hash', 'sha256', 'timestamp', 'epoch'],
  },
  {
    id: 'qr-studio',
    label: 'QR Code Studio',
    railLabel: 'QR Code',
    desc: 'Generate PNG/SVG QR codes & decode QR images locally',
    category: 'Patterns & Security',
    route: 'tools/qr-studio',
    icon: QrCode,
    keywords: ['qr', 'qrcode', 'barcode', 'wifi', 'scan', 'decode', 'svg', 'png'],
  },
];

const PINNED_EVENT = 'devforge:pinned-tools-changed';
export const DEFAULT_PINNED_TOOL_IDS = ['http', 'mcp'];

let cachedPinnedIds: string[] = [...DEFAULT_PINNED_TOOL_IDS];
let hydratedFromServer = false;

export function getPinnedToolIds(): string[] {
  return cachedPinnedIds;
}

export async function hydratePinnedToolsFromServer(): Promise<string[]> {
  if (hydratedFromServer) return cachedPinnedIds;
  try {
    const { config: cfg } = await api.bootstrap();
    const saved = cfg.settings?.pinnedTools;
    if (Array.isArray(saved)) {
      const valid = saved.filter((id) => UNIFIED_TOOLS.some((t) => t.id === id));
      if (valid.length > 0) {
        cachedPinnedIds = valid;
        window.dispatchEvent(new CustomEvent(PINNED_EVENT, { detail: valid }));
      }
    }
    hydratedFromServer = true;
  } catch {
    // keep defaults
  }
  return cachedPinnedIds;
}

export function setPinnedToolIds(ids: string[]): void {
  cachedPinnedIds = ids;
  window.dispatchEvent(new CustomEvent(PINNED_EVENT, { detail: ids }));
  void (async () => {
    try {
      const { config: cfg } = await api.bootstrap();
      await api.saveConfig({
        ...cfg,
        settings: {
          ...(cfg.settings ?? {}),
          pinnedTools: ids,
        } as typeof cfg.settings,
      });
    } catch {
      // ignore
    }
  })();
}

export function togglePinnedTool(id: string): string[] {
  const curr = getPinnedToolIds();
  const next = curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id];
  setPinnedToolIds(next);
  return next;
}

export function usePinnedTools(): [string[], (id: string) => void] {
  const [pinned, setPinned] = useState<string[]>(() => getPinnedToolIds());

  useEffect(() => {
    void hydratePinnedToolsFromServer().then((ids) => setPinned([...ids]));
    const onChange = (e: Event) => {
      const custom = e as CustomEvent<string[]>;
      if (Array.isArray(custom.detail)) setPinned([...custom.detail]);
      else setPinned([...getPinnedToolIds()]);
    };
    window.addEventListener(PINNED_EVENT, onChange);
    return () => window.removeEventListener(PINNED_EVENT, onChange);
  }, []);

  return [pinned, (id: string) => setPinned(togglePinnedTool(id))];
}
