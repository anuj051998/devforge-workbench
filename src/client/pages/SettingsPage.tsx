import {
  Activity,
  Bot,
  Cloud,
  Copy,
  Cpu,
  Database,
  Keyboard,
  Monitor,
  Network,
  RotateCcw,
  Save,
  Sliders,
  ToggleRight,
} from 'lucide-react';
import { useState } from 'react';
import type { AppSettings, FeatureToggles, GlobalConfig, KeyValuePair } from '../../shared/types';
import { KeyValueEditor } from '../components/KeyValueEditor';
import { useToast } from '../components/ToastProvider';
import { ToggleSettingRow, ToggleSwitch } from '../components/shared/ToggleSwitch';
import { CollapsibleSidePanel } from '../components/shared/CollapsibleSidePanel';
import { GoogleDriveSyncCard } from '../components/shared/GoogleDriveSyncCard';

type SettingsCategory =
  | 'appearance'
  | 'editor'
  | 'network'
  | 'runner'
  | 'features'
  | 'agent-mcp'
  | 'cloud-sync'
  | 'storage'
  | 'shortcuts';

const DEFAULT_FEATURES: FeatureToggles = {
  http: true,
  flows: true,
  mcp: true,
  ws: false,
  grpc: false,
  runner: false,
  monitors: false,
  mock: false,
  loadTest: false,
  environments: false,
  workbench: true,
  gitHelper: true,
  browserRecorder: true,
  folderCompare: true,
  smtpCatcher: true,
  fakeDataGen: true,
  harCurlAnalyzer: true,
  smartNotes: true,
  releaseChecklist: true,
  tableDesigner: true,
  portInspector: true,
};

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  accent: 'indigo',
  splitLayout: 'vertical',
  compactSidebar: false,
  colorizeMethods: true,
  editorFontSize: 12,
  tabSize: 2,
  wordWrap: true,
  showLineNumbers: true,
  autoClosePairs: true,
  autoFormatJson: true,
  defaultTimeoutMs: 30000,
  defaultVerifySsl: true,
  defaultFollowRedirects: true,
  maxRedirects: 10,
  defaultUserAgent: 'DevForgeWorkbench/0.1.0',
  noCacheHeader: false,
  historyLimit: 100,
  proxyUrl: '',
  previewCapKb: 200,
  defaultConcurrency: 10,
  defaultFlowDelayMs: 0,
  flowStopOnError: true,
  mcpTimeoutMs: 15000,
  features: { ...DEFAULT_FEATURES },
};

const CATEGORIES: Array<{
  id: SettingsCategory;
  label: string;
  desc: string;
  Icon: typeof Monitor;
}> = [
    { id: 'appearance', label: 'Appearance', desc: 'Theme, accent & layout', Icon: Monitor },
    { id: 'editor', label: 'Code Editor', desc: 'Fonts, tabs & formatting', Icon: Sliders },
    { id: 'network', label: 'Network & Proxy', desc: 'SSL, redirects & headers', Icon: Network },
    { id: 'agent-mcp', label: 'AI Agent MCP', desc: 'Expose DevForgeWorkbench tools to agents', Icon: Bot },
    { id: 'cloud-sync', label: 'Google Drive Sync', desc: 'Sign in with Google to sync workspace data', Icon: Cloud },
    { id: 'runner', label: 'Runner, Flows & MCP', desc: 'Concurrency & timeouts', Icon: Cpu },
    { id: 'features', label: 'Feature Toggle', desc: 'Enable or hide studio modules', Icon: ToggleRight },
    { id: 'storage', label: 'Storage & Health', desc: 'Workspace & diagnostics', Icon: Database },
    { id: 'shortcuts', label: 'Shortcuts', desc: 'Keyboard bindings', Icon: Keyboard },
  ];

export function SettingsPage({
  config,
  onSaveConfig,
  onOpenProjects,
}: {
  config: GlobalConfig;
  onSaveConfig: (updated: GlobalConfig) => Promise<void>;
  onOpenProjects?: () => void;
}) {
  const [category, setCategory] = useState<SettingsCategory>('appearance');
  const [settings, setSettings] = useState<AppSettings>({
    ...DEFAULT_SETTINGS,
    ...(config.settings ?? {}),
    theme: config.settings?.theme ?? config.theme ?? 'dark',
  });
  const [saving, setSaving] = useState(false);
  const [healthStatus, setHealthStatus] = useState('');
  const { notify } = useToast();

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveConfig({
        ...config,
        theme: settings.theme,
        settings,
      });
      notify('Settings saved', 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSettings({ ...DEFAULT_SETTINGS });
    await onSaveConfig({
      ...config,
      theme: DEFAULT_SETTINGS.theme,
      settings: { ...DEFAULT_SETTINGS },
    });
    notify('Settings reset to defaults', 'info');
  };

  const checkHealth = async () => {
    try {
      const res = await fetch('/api/health');
      const data = (await res.json()) as { ok: boolean; version?: string };
      setHealthStatus(data.ok ? `Healthy (v${data.version ?? '0.1.0'})` : 'Unhealthy');
      notify('Backend server is healthy', 'success');
    } catch {
      setHealthStatus('Unreachable');
      notify('Could not reach backend server', 'error');
    }
  };

  return (
    <div className="flex h-full flex-1 overflow-hidden bg-zinc-950 text-xs">
      {/* Settings Category Sidepanel */}
      <CollapsibleSidePanel title="Settings" widthClass="w-64" className="p-3">
        <div className="mb-3 px-2">
          <h1 className="text-sm font-bold text-zinc-100">Settings</h1>
          <p className="mt-0.5 text-[11px] text-zinc-500">DevForgeWorkbench preferences</p>
        </div>

        <div className="flex flex-1 flex-col gap-1">
          {CATEGORIES.map(({ id, label, desc, Icon }) => {
            const active = category === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setCategory(id)}
                className={`flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${active
                    ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/40'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold">{label}</div>
                  <div className="truncate text-[10px] text-zinc-500">{desc}</div>
                </div>
              </button>
            );
          })}

          {onOpenProjects && (
            <div className="mt-2 border-t border-zinc-800 pt-2">
              <button
                type="button"
                onClick={onOpenProjects}
                className="flex w-full items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-2 text-left text-xs font-medium text-zinc-200 hover:border-indigo-500/50 hover:text-white"
              >
                <Database className="h-4 w-4 shrink-0 text-indigo-400" />
                <span>Workspaces / Projects</span>
              </button>
            </div>
          )}
        </div>
      </CollapsibleSidePanel>

      {/* Main Category Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-3">
          <div>
            <h2 className="text-base font-bold text-zinc-100">
              {CATEGORIES.find((c) => c.id === category)?.label}
            </h2>
            <p className="text-[11px] text-zinc-500">
              {CATEGORIES.find((c) => c.id === category)?.desc}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset All
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="flex w-full flex-col gap-5">
            {category === 'appearance' && (
              <div className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div className="grid grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Theme Mode</span>
                    <select
                      value={settings.theme}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          theme: e.target.value as 'dark' | 'light',
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="dark">Dark Mode</option>
                      <option value="light">Light Mode</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Accent Color</span>
                    <select
                      value={settings.accent}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          accent: e.target.value as AppSettings['accent'],
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="indigo">Indigo</option>
                      <option value="emerald">Emerald</option>
                      <option value="amber">Amber</option>
                      <option value="rose">Rose</option>
                    </select>
                  </label>

                  <label className="col-span-2 flex flex-col gap-1.5">
                    <span className="text-zinc-400">Request / Response Split Layout</span>
                    <select
                      value={settings.splitLayout}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          splitLayout: e.target.value as 'vertical' | 'horizontal',
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="vertical">Top / Bottom (Vertical)</option>
                      <option value="horizontal">Left / Right (Side-by-Side)</option>
                    </select>
                  </label>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-zinc-800 pt-3">
                  <ToggleRow
                    label="Compact sidebar spacing"
                    checked={Boolean(settings.compactSidebar)}
                    onChange={(compactSidebar) => setSettings({ ...settings, compactSidebar })}
                  />
                  <ToggleRow
                    label="Color-code HTTP method badges (GET, POST, DELETE...)"
                    checked={settings.colorizeMethods !== false}
                    onChange={(colorizeMethods) => setSettings({ ...settings, colorizeMethods })}
                  />
                </div>
              </div>
            )}

            {category === 'editor' && (
              <div className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div className="grid grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Font Size (px)</span>
                    <input
                      type="number"
                      min={10}
                      max={20}
                      value={settings.editorFontSize}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          editorFontSize: Number(e.target.value) || 12,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Tab Size</span>
                    <select
                      value={settings.tabSize}
                      onChange={(e) =>
                        setSettings({ ...settings, tabSize: Number(e.target.value) || 2 })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    >
                      <option value={2}>2 spaces</option>
                      <option value={4}>4 spaces</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Response Cap (KB)</span>
                    <input
                      type="number"
                      min={50}
                      max={2048}
                      value={settings.previewCapKb}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          previewCapKb: Number(e.target.value) || 200,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-zinc-800 pt-3">
                  <ToggleRow
                    label="Show line numbers in code editor"
                    checked={settings.showLineNumbers !== false}
                    onChange={(showLineNumbers) => setSettings({ ...settings, showLineNumbers })}
                  />
                  <ToggleRow
                    label="Word-wrap long lines in response viewer"
                    checked={settings.wordWrap}
                    onChange={(wordWrap) => setSettings({ ...settings, wordWrap })}
                  />
                  <ToggleRow
                    label="Auto-close brackets & quotes while typing"
                    checked={settings.autoClosePairs !== false}
                    onChange={(autoClosePairs) => setSettings({ ...settings, autoClosePairs })}
                  />
                  <ToggleRow
                    label="Auto-format JSON responses in Pretty tab"
                    checked={settings.autoFormatJson !== false}
                    onChange={(autoFormatJson) => setSettings({ ...settings, autoFormatJson })}
                  />
                </div>
              </div>
            )}

            {category === 'network' && (
              <div className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div className="grid grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Default Timeout (ms)</span>
                    <input
                      type="number"
                      min={1000}
                      max={120000}
                      value={settings.defaultTimeoutMs}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultTimeoutMs: Number(e.target.value) || 30000,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Max Redirects</span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={settings.maxRedirects ?? 10}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          maxRedirects: Number(e.target.value) || 10,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Default User-Agent</span>
                    <input
                      type="text"
                      value={settings.defaultUserAgent ?? ''}
                      onChange={(e) =>
                        setSettings({ ...settings, defaultUserAgent: e.target.value })
                      }
                      placeholder="DevForgeWorkbench/0.1.0"
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">HTTP Proxy URL (optional)</span>
                    <input
                      type="text"
                      value={settings.proxyUrl ?? ''}
                      onChange={(e) => setSettings({ ...settings, proxyUrl: e.target.value })}
                      placeholder="http://127.0.0.1:8888"
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-zinc-800 pt-3">
                  <ToggleRow
                    label="Verify SSL certificates by default"
                    checked={settings.defaultVerifySsl !== false}
                    onChange={(defaultVerifySsl) => setSettings({ ...settings, defaultVerifySsl })}
                  />
                  <ToggleRow
                    label="Follow HTTP redirects by default"
                    checked={settings.defaultFollowRedirects !== false}
                    onChange={(defaultFollowRedirects) =>
                      setSettings({ ...settings, defaultFollowRedirects })
                    }
                  />
                  <ToggleRow
                    label="Send Cache-Control: no-cache header by default"
                    checked={Boolean(settings.noCacheHeader)}
                    onChange={(noCacheHeader) => setSettings({ ...settings, noCacheHeader })}
                  />
                </div>

                <div className="flex flex-col gap-2 border-t border-zinc-800 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-zinc-200">
                        Application Default Request Headers
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Sent automatically on all HTTP requests unless overridden on the request. Supports <code className="text-indigo-400">{'{{variables}}'}</code>.
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ['Accept', 'application/json'],
                          ['Accept-Encoding', 'gzip, deflate, br'],
                          ['Accept-Language', 'en-US,en;q=0.9'],
                          ['X-Requested-With', 'XMLHttpRequest'],
                          ['X-Request-ID', '{{$guid}}'],
                        ] as const
                      ).map(([k, v]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            const existing = settings.defaultHeaders ?? [];
                            if (existing.some((h) => h.key.toLowerCase() === k.toLowerCase())) {
                              return;
                            }
                            const nextItem: KeyValuePair = {
                              id: crypto.randomUUID(),
                              key: k,
                              value: v,
                              enabled: true,
                            };
                            setSettings({
                              ...settings,
                              defaultHeaders: [...existing, nextItem],
                            });
                          }}
                          className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-indigo-500/50 hover:text-indigo-300"
                        >
                          + {k}
                        </button>
                      ))}
                    </div>
                  </div>
                  <KeyValueEditor
                    items={settings.defaultHeaders ?? []}
                    onChange={(defaultHeaders) => setSettings({ ...settings, defaultHeaders })}
                    keyPlaceholder="Header Name (e.g. X-API-Version)"
                    valuePlaceholder="Header Value"
                    keySuggestions={[
                      'Accept',
                      'Accept-Encoding',
                      'Accept-Language',
                      'Authorization',
                      'Cache-Control',
                      'Connection',
                      'Content-Type',
                      'Origin',
                      'Pragma',
                      'Referer',
                      'User-Agent',
                      'X-API-Key',
                      'X-Correlation-ID',
                      'X-Request-ID',
                      'X-Requested-With',
                    ]}
                    showDescription
                  />
                </div>
              </div>
            )}

            {category === 'runner' && (
              <div className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div className="grid grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Default Load Test Concurrency</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={settings.defaultConcurrency ?? 10}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultConcurrency: Number(e.target.value) || 10,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Default Flow Step Delay (ms)</span>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={settings.defaultFlowDelayMs ?? 0}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultFlowDelayMs: Number(e.target.value) || 0,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">MCP Connection Timeout (ms)</span>
                    <input
                      type="number"
                      min={1000}
                      max={60000}
                      value={settings.mcpTimeoutMs ?? 15000}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          mcpTimeoutMs: Number(e.target.value) || 15000,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-zinc-400">Max History Entries</span>
                    <input
                      type="number"
                      min={10}
                      max={500}
                      value={settings.historyLimit ?? 100}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          historyLimit: Number(e.target.value) || 100,
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
                    />
                  </label>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-zinc-800 pt-3">
                  <ToggleRow
                    label="Stop API Flow execution on first step error by default"
                    checked={settings.flowStopOnError !== false}
                    onChange={(flowStopOnError) => setSettings({ ...settings, flowStopOnError })}
                  />
                </div>
              </div>
            )}

            {category === 'storage' && (
              <div className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div className="flex flex-col gap-2 text-zinc-300">
                  <div>
                    <span className="text-zinc-500">Global Config:</span>{' '}
                    <code className="text-zinc-200">~/.local-api-client/config.json</code>
                  </div>
                  <div>
                    <span className="text-zinc-500">Active Workspace:</span>{' '}
                    <code className="text-zinc-200">
                      {config.activeFolderPath ?? 'Default Workspace'}
                    </code>
                  </div>
                  <div>
                    <span className="text-zinc-500">Remembered Projects:</span>{' '}
                    <strong>{config.recentFolders.length}</strong> ·{' '}
                    <span className="text-zinc-500">Global Variables:</span>{' '}
                    <strong>{config.globalVariables.length}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3">
                  <span className="text-zinc-400">
                    {healthStatus ? (
                      <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-emerald-400">
                        {healthStatus}
                      </span>
                    ) : (
                      'Verify local Node.js backend status or switch workspace'
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    {onOpenProjects && (
                      <button
                        type="button"
                        onClick={onOpenProjects}
                        className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
                      >
                        <Database className="h-3.5 w-3.5" />
                        Manage Workspaces / Projects
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={checkHealth}
                      className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
                    >
                      <Activity className="h-3.5 w-3.5 text-emerald-400" />
                      Check Server Health
                    </button>
                  </div>
                </div>
              </div>
            )}

            {category === 'shortcuts' && (
              <div className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <ShortcutRow keys="Ctrl + Enter" desc="Send active HTTP request" />
                <ShortcutRow keys="Ctrl + S" desc="Save active request to collection" />
                <ShortcutRow keys="Ctrl + K" desc="Open Quick Switcher command palette" />
                <ShortcutRow keys="Tab" desc="Indent inside Code Editor" />
              </div>
            )}

            {category === 'features' && (
              <div className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <div>
                    <div className="font-semibold text-zinc-200">
                      Feature Toggles
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Choose which DevForgeWorkbench studio modules appear in the left navigation rail.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings({
                          ...settings,
                          features: {
                            http: true,
                            flows: true,
                            mcp: true,
                            ws: true,
                            grpc: true,
                            runner: true,
                            monitors: true,
                            mock: true,
                            loadTest: true,
                            environments: true,
                          },
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                    >
                      Enable All
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings({
                          ...settings,
                          features: { ...DEFAULT_FEATURES },
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      Defaults (HTTP, Flows, MCP)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['http', 'HTTP / REST Studio', 'Core HTTP/REST requests, collections, & response viewer'],
                      ['flows', 'API Flows', 'Visual multi-step sequential/parallel API workflows'],
                      ['mcp', 'MCP Studio', 'Model Context Protocol tools, resources, prompts & logs'],
                      ['ws', 'WebSocket & SSE', 'Real-time WebSocket and Server-Sent Events tester'],
                      ['grpc', 'gRPC Studio', 'Proto inspection and unary gRPC calls'],
                      ['runner', 'Collection Runner & Stats', 'Batch runner, charts, and performance dashboard'],
                      ['monitors', 'Scheduled Monitors', 'Recurring background collection & flow checks'],
                      ['mock', 'Local Mock Server', 'Mock routes with params, query, and JS validation'],
                      ['loadTest', 'HTTP Load Tester', 'Concurrent load benchmarking & latency percentiles'],
                      ['environments', 'Environments & Variables', 'Environment & global variable management'],
                      ['workbench', 'Developer Tools Page', 'Diagrams, Shadow Replay, Live Sequence, Contract Guard, JSON Query & Code Gen'],
                      ['gitHelper', 'Git Helper Workbench', 'Repo history, diffs, conflict resolution, branch/merge/pull/push & PR drafts'],
                      ['browserRecorder', 'Browser Tab Recorder (CDP)', 'Capture live browser HTTP/WebSocket traffic & export HAR'],
                      ['folderCompare', 'Folder Compare & Sync', 'Two-way folder diffing, patch generation & sync'],
                      ['smtpCatcher', 'SMTP / Email Catcher', 'Local SMTP server to capture and inspect outgoing dev emails'],
                      ['fakeDataGen', 'Fake Data & Seed Generator', 'Generate realistic JSON, CSV, and SQL seed datasets'],
                      ['harCurlAnalyzer', 'HAR & cURL Analyzer', 'Inspect HAR network waterfalls and batch-parse cURL commands'],
                      ['smartNotes', 'Smart Dev Notes & Runbooks', 'Markdown notes with executable HTTP/cURL blocks & checklists'],
                      ['releaseChecklist', 'Release & PR Checklist', 'Workspace-scoped release readiness & incident checklists'],
                      ['tableDesigner', 'Database Table Designer', 'Visual ER table designer with SQL DDL & JOIN query generator'],
                      ['portInspector', 'Local Port & Process Inspector', 'Inspect active local ports/PIDs, ping TCP ports, and stop stuck processes'],
                    ] as const
                  ).map(([key, title, desc]) => {
                    const currentFeatures = {
                      ...DEFAULT_FEATURES,
                      ...(settings.features ?? {}),
                    };
                    const enabled = Boolean(currentFeatures[key]);
                    return (
                      <div
                        key={key}
                        onClick={() =>
                          setSettings({
                            ...settings,
                            features: {
                              ...currentFeatures,
                              [key]: !enabled,
                            },
                          })
                        }
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 transition ${enabled
                            ? 'border-indigo-500/40 bg-indigo-500/10'
                            : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                          }`}
                      >
                        <div>
                          <div className="font-medium text-zinc-200">{title}</div>
                          <div className="mt-0.5 text-[11px] text-zinc-500">{desc}</div>
                        </div>
                        <div onClick={(e) => e.stopPropagation()}>
                          <ToggleSwitch
                            checked={enabled}
                            ariaLabel={title}
                            onChange={(next) =>
                              setSettings({
                                ...settings,
                                features: {
                                  ...currentFeatures,
                                  [key]: next,
                                },
                              })
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {category === 'cloud-sync' && (
              <div className="space-y-4">
                <GoogleDriveSyncCard />
              </div>
            )}

            {category === 'agent-mcp' && (
              <div className="flex flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div>
                  <div className="font-semibold text-zinc-200">
                    DevForgeWorkbench MCP Server (For AI Agents)
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    Connect Claude, Cursor, Antigravity, or any MCP client to create collections,
                    write API tests &amp; flows, execute requests, configure mocks, and run load tests.
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-200">
                      1. Streamable HTTP (While DevForgeWorkbench is running)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          JSON.stringify(
                            {
                              mcpServers: {
                                DevForgeWorkbench: {
                                  url: 'http://127.0.0.1:4310/mcp',
                                },
                              },
                            },
                            null,
                            2
                          )
                        );
                        notify('Copied Streamable HTTP MCP config', 'success');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                    >
                      <Copy className="h-3 w-3" /> Copy Config
                    </button>
                  </div>
                  <pre className="mt-2 overflow-x-auto rounded bg-zinc-900/80 p-2.5 font-mono text-[11px] text-emerald-300">
                    {JSON.stringify(
                      { mcpServers: { DevForgeWorkbench: { url: 'http://127.0.0.1:4310/mcp' } } },
                      null,
                      2
                    )}
                  </pre>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-200">
                      2. Stdio Transport (Headless CLI)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(
                          JSON.stringify(
                            {
                              mcpServers: {
                                DevForgeWorkbench: {
                                  command: 'node',
                                  args: ['dist/DevForgeWorkbench.cjs', 'mcp'],
                                },
                              },
                            },
                            null,
                            2
                          )
                        );
                        notify('Copied Stdio MCP config', 'success');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                    >
                      <Copy className="h-3 w-3" /> Copy Config
                    </button>
                  </div>
                  <pre className="mt-2 overflow-x-auto rounded bg-zinc-900/80 p-2.5 font-mono text-[11px] text-indigo-300">
                    {JSON.stringify(
                      {
                        mcpServers: {
                          DevForgeWorkbench: {
                            command: 'node',
                            args: ['dist/DevForgeWorkbench.cjs', 'mcp'],
                          },
                        },
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>

                <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                  <div className="font-semibold text-zinc-200">
                    Exposed Tools (16)
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px]">
                    {[
                      'get_workspace',
                      'create_collection',
                      'delete_collection',
                      'create_request',
                      'execute_http_request',
                      'run_collection',
                      'list_flows',
                      'create_flow',
                      'run_flow',
                      'set_environment_variable',
                      'import_curl',
                      'import_openapi',
                      'export_openapi',
                      'configure_mock_route',
                      'stop_mock_server',
                      'run_load_test',
                    ].map((tool) => (
                      <span
                        key={tool}
                        className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300"
                      >
                        {tool}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return <ToggleSettingRow label={label} checked={checked} onChange={onChange} />;
}

function ShortcutRow({ keys, desc }: { keys: string; desc: string }) {
  return (
    <div className="flex items-center justify-between rounded border border-zinc-800/80 bg-zinc-950/60 px-3 py-2.5">
      <span className="text-zinc-400">{desc}</span>
      <kbd className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-200">
        {keys}
      </kbd>
    </div>
  );
}
