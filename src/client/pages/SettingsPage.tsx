import { Keyboard, Monitor, RotateCcw, Save, Sliders } from 'lucide-react';
import { useState } from 'react';
import type { AppSettings, GlobalConfig } from '../../shared/types';
import { useToast } from '../components/ToastProvider';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  accent: 'indigo',
  splitLayout: 'vertical',
  editorFontSize: 12,
  tabSize: 2,
  wordWrap: true,
  defaultTimeoutMs: 30000,
  previewCapKb: 200,
};

export function SettingsPage({
  config,
  onSaveConfig,
}: {
  config: GlobalConfig;
  onSaveConfig: (updated: GlobalConfig) => Promise<void>;
}) {
  const [settings, setSettings] = useState<AppSettings>({
    ...DEFAULT_SETTINGS,
    ...(config.settings ?? {}),
    theme: config.settings?.theme ?? config.theme ?? 'dark',
  });
  const [saving, setSaving] = useState(false);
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

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-950 p-6 text-xs">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div>
            <h1 className="text-lg font-bold text-zinc-100">App Settings</h1>
            <p className="mt-0.5 text-zinc-500">
              Stored locally in <code className="text-zinc-400">~/.local-api-client/config.json</code>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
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

        {/* Appearance & Layout */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <div className="mb-3 flex items-center gap-2 font-semibold text-zinc-200">
            <Monitor className="h-4 w-4 text-indigo-400" />
            <span>Appearance & Layout</span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-zinc-400">Theme</span>
              <select
                value={settings.theme}
                onChange={(e) =>
                  setSettings({ ...settings, theme: e.target.value as 'dark' | 'light' })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="dark">Dark Mode</option>
                <option value="light">Light Mode</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-zinc-400">Request / Response Split</span>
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
        </section>

        {/* Editor & Performance */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <div className="mb-3 flex items-center gap-2 font-semibold text-zinc-200">
            <Sliders className="h-4 w-4 text-emerald-400" />
            <span>Editor & Performance</span>
          </div>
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
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-zinc-400">Response Preview Cap (KB)</span>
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
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </label>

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
                className="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="mt-4">
            <label className="inline-flex items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={settings.wordWrap}
                onChange={(e) => setSettings({ ...settings, wordWrap: e.target.checked })}
                className="accent-indigo-500"
              />
              Word-wrap long lines in JSON/Response viewer
            </label>
          </div>
        </section>

        {/* Keyboard Shortcuts */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <div className="mb-3 flex items-center gap-2 font-semibold text-zinc-200">
            <Keyboard className="h-4 w-4 text-amber-400" />
            <span>Keyboard Shortcuts</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-zinc-300">
            <ShortcutRow keys="Ctrl + Enter" desc="Send active HTTP request" />
            <ShortcutRow keys="Ctrl + S" desc="Save active request to collection" />
          </div>
        </section>
      </div>
    </div>
  );
}

function ShortcutRow({ keys, desc }: { keys: string; desc: string }) {
  return (
    <div className="flex items-center justify-between rounded border border-zinc-800/80 bg-zinc-950/60 px-3 py-2">
      <span className="text-zinc-400">{desc}</span>
      <kbd className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-200">
        {keys}
      </kbd>
    </div>
  );
}
