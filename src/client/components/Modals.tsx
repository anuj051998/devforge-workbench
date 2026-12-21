import {
  ClipboardPaste,
  Download,
  FileCode2,
  FolderOpen,
  FolderSearch,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  Collection,
  Environment,
  GlobalConfig,
  HttpRequestItem,
  ProjectData,
  ProjectMeta,
} from '../../shared/types';
import { api } from '../api';
import { KeyValueEditor } from './KeyValueEditor';
import { ToggleSettingRow } from './shared/ToggleSwitch';

// ============================================================================
// Project Folder Modal
// ============================================================================

export function ProjectModal({
  config,
  project,
  onClose,
  onOpenFolder,
  onForgetFolder,
  onSaveMeta,
}: {
  config: GlobalConfig;
  project: ProjectData;
  onClose: () => void;
  onOpenFolder: (folderPath: string, name?: string) => Promise<void>;
  onForgetFolder: (folderPath: string) => Promise<void>;
  onSaveMeta: (meta: ProjectMeta) => Promise<void>;
}) {
  const [folderPath, setFolderPath] = useState('');
  const [projectName, setProjectName] = useState('');
  const [verifySsl, setVerifySsl] = useState(project.settings.verifySsl);
  const [followRedirects, setFollowRedirects] = useState(project.settings.followRedirects);
  const [timeoutMs, setTimeoutMs] = useState(project.settings.timeoutMs);
  const [stripSecrets, setStripSecrets] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleExportWorkspace = async () => {
    const bundle = await api.exportWorkspace(project.folderPath, stripSecrets);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.workspace.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBrowse = async () => {
    const res = await api.pickFolder();
    if (res.folderPath) {
      setFolderPath(res.folderPath);
    }
  };

  const handleOpen = async (targetPath: string, name?: string) => {
    if (!targetPath.trim()) return;
    setBusy(true);
    setError('');
    try {
      await onOpenFolder(targetPath.trim(), name?.trim() || undefined);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open folder');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    setBusy(true);
    try {
      await onSaveMeta({
        id: project.id,
        name: project.name,
        activeEnvironmentId: project.activeEnvironmentId,
        settings: { verifySsl, followRedirects, timeoutMs },
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title="Projects & Folder Storage" onClose={onClose}>
      <div className="flex flex-col gap-5 text-xs">
        {error && (
          <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
            {error}
          </div>
        )}

        {/* Open / Create Project Folder */}
        <div>
          <h3 className="mb-2 font-semibold text-zinc-200">
            Open or Create Project Folder
          </h3>
          <p className="mb-2 text-[11px] text-zinc-500">
            Collections and environments are saved as Git-friendly JSON files inside the chosen folder.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={folderPath}
              onChange={(e) => setFolderPath(e.target.value)}
              placeholder="C:\Users\...\my-api\collections"
              className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleBrowse}
              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-zinc-200 hover:bg-zinc-700"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              Browse
            </button>
          </div>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Project Name (optional, defaults to folder name)"
              className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={busy || !folderPath.trim()}
              onClick={() => handleOpen(folderPath, projectName)}
              className="rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              Open Folder
            </button>
          </div>
        </div>

        {/* Recent / Remembered Folders */}
        <div>
          <h3 className="mb-2 font-semibold text-zinc-200">
            Remembered Project Folders
          </h3>
          <div className="max-h-44 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-900/40">
            {config.recentFolders.length === 0 ? (
              <div className="p-3 text-center text-zinc-500">No remembered folders yet.</div>
            ) : (
              config.recentFolders.map((rf) => {
                const isCurrent =
                  rf.path.toLowerCase() === project.folderPath.toLowerCase();
                return (
                  <div
                    key={rf.path}
                    className="flex items-center justify-between gap-2 border-b border-zinc-800/70 px-3 py-2 last:border-b-0 hover:bg-zinc-800/40"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpen(rf.path)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5 font-medium text-zinc-200">
                        <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
                        <span>{rf.name}</span>
                        {isCurrent && (
                          <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                            Active
                          </span>
                        )}
                        {rf.exists === false && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                            Missing on disk
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                        {rf.path}
                      </div>
                    </button>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onForgetFolder(rf.path)}
                        className="rounded p-1 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400"
                        title="Forget folder"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Current Project Settings */}
        <div className="border-t border-zinc-800 pt-4">
          <h3 className="mb-2 font-semibold text-zinc-200">
            Current Project Settings ({project.name})
          </h3>
          <div className="flex flex-col gap-2">
            <ToggleSettingRow
              label="Verify SSL Certificates"
              checked={verifySsl}
              onChange={setVerifySsl}
            />
            <ToggleSettingRow
              label="Follow Redirects"
              checked={followRedirects}
              onChange={setFollowRedirects}
            />
            <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800/70 bg-zinc-950/50 px-3 py-2">
              <span className="text-xs font-medium text-zinc-200">Timeout (ms)</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(Number(e.target.value) || 30000)}
                  className="w-24 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={busy}
                  className="rounded bg-zinc-800 px-3 py-1.5 font-medium text-zinc-100 hover:bg-zinc-700"
                >
                  Save Settings
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2">
            <div className="flex-1">
              <ToggleSettingRow
                label="Strip secret variable values when exporting workspace"
                checked={stripSecrets}
                onChange={setStripSecrets}
              />
            </div>
            <button
              type="button"
              onClick={handleExportWorkspace}
              className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500"
            >
              <Download className="h-3.5 w-3.5" />
              Export Workspace JSON
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

// ============================================================================
// Environments & Global Variables Modal
// ============================================================================

export function EnvironmentModal({
  config,
  project,
  onClose,
  onSaveGlobalConfig,
  onSaveEnvironment,
  onDeleteEnvironment,
}: {
  config: GlobalConfig;
  project: ProjectData;
  onClose: () => void;
  onSaveGlobalConfig: (updated: GlobalConfig) => Promise<void>;
  onSaveEnvironment: (env: Environment) => Promise<void>;
  onDeleteEnvironment: (envId: string) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<'global' | string>(
    project.activeEnvironmentId ?? project.environments[0]?.id ?? 'global'
  );
  const [globalVars, setGlobalVars] = useState(config.globalVariables);
  const [envs, setEnvs] = useState<Environment[]>(project.environments);
  const [saving, setSaving] = useState(false);

  const selectedEnv = envs.find((e) => e.id === selectedId);

  const createEnv = async () => {
    const newEnv: Environment = {
      id: crypto.randomUUID(),
      name: `Environment ${envs.length + 1}`,
      variables: [],
    };
    setEnvs([...envs, newEnv]);
    setSelectedId(newEnv.id);
    await onSaveEnvironment(newEnv);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveGlobalConfig({ ...config, globalVariables: globalVars });
      if (selectedEnv) {
        await onSaveEnvironment(selectedEnv);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await onDeleteEnvironment(id);
    const remaining = envs.filter((e) => e.id !== id);
    setEnvs(remaining);
    setSelectedId(remaining[0]?.id ?? 'global');
  };

  return (
    <ModalShell title="Environments & Variables" onClose={onClose}>
      <div className="flex h-96 gap-4 text-xs">
        {/* Left List */}
        <div className="flex w-48 shrink-0 flex-col border-r border-zinc-800 pr-3">
          <button
            type="button"
            onClick={() => setSelectedId('global')}
            className={`mb-2 rounded px-2.5 py-1.5 text-left font-medium ${
              selectedId === 'global'
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'text-zinc-300 hover:bg-zinc-900'
            }`}
          >
            Global Variables
          </button>

          <div className="mb-1 flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <span>Environments</span>
            <button
              type="button"
              onClick={createEnv}
              className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              title="New Environment"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {envs.map((env) => (
              <div
                key={env.id}
                className={`group flex items-center justify-between rounded px-2 py-1.5 ${
                  selectedId === env.id
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'text-zinc-300 hover:bg-zinc-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(env.id)}
                  className="min-w-0 flex-1 truncate text-left"
                >
                  {env.name}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(env.id)}
                  className="hidden text-zinc-500 hover:text-rose-400 group-hover:block"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Right Editor */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {selectedId === 'global' ? (
            <>
              <div className="mb-2 font-semibold text-zinc-200">
                Global Variables (available across all projects)
              </div>
              <div className="flex-1 overflow-y-auto">
                <KeyValueEditor
                  items={globalVars}
                  onChange={setGlobalVars}
                  keyPlaceholder="Variable Name"
                  valuePlaceholder="Value"
                  showSecretToggle
                />
              </div>
            </>
          ) : selectedEnv ? (
            <>
              <div className="mb-2 flex items-center gap-2">
                <span className="text-zinc-400">Name:</span>
                <input
                  type="text"
                  value={selectedEnv.name}
                  onChange={(e) =>
                    setEnvs(
                      envs.map((item) =>
                        item.id === selectedEnv.id
                          ? { ...item, name: e.target.value }
                          : item
                      )
                    )
                  }
                  className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-medium text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex-1 overflow-y-auto">
                <KeyValueEditor
                  items={selectedEnv.variables}
                  onChange={(variables) =>
                    setEnvs(
                      envs.map((item) =>
                        item.id === selectedEnv.id ? { ...item, variables } : item
                      )
                    )
                  }
                  keyPlaceholder="Variable Name"
                  valuePlaceholder="Value"
                  showSecretToggle
                />
              </div>
            </>
          ) : null}

          <div className="mt-3 flex justify-end gap-2 border-t border-zinc-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Variables'}
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

// ============================================================================
// Import Modal (Postman / Swagger / OpenAPI / cURL)
// ============================================================================

export function ImportModal({
  folderPath,
  onClose,
  onImportedCollection,
  onImportedEnvironment,
  onImportedWorkspace,
  onImportedCurl,
}: {
  folderPath: string;
  onClose: () => void;
  onImportedCollection: (col: Collection) => void;
  onImportedEnvironment: (env: Environment) => void;
  onImportedWorkspace: (project: ProjectData) => void;
  onImportedCurl: (req: HttpRequestItem) => void;
}) {
  const [kind, setKind] = useState<'openapi' | 'postman-col' | 'postman-env' | 'har' | 'workspace' | 'curl'>(
    'openapi'
  );
  const [content, setContent] = useState('');
  const [specUrl, setSpecUrl] = useState('');
  const [filePath, setFilePath] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const autoDetectKind = (text: string): typeof kind | null => {
    const t = text.trim();
    if (!t) return null;
    if (/^curl\s+/i.test(t)) return 'curl';
    if (t.startsWith('{')) {
      try {
        const obj = JSON.parse(t) as Record<string, unknown>;
        if (obj.log && typeof obj.log === 'object' && Array.isArray((obj.log as { entries?: unknown }).entries)) {
          return 'har';
        }
        if (obj.openapi || obj.swagger) return 'openapi';
        if (obj._postman_variable_scope || (Array.isArray(obj.values) && obj.name)) return 'postman-env';
        if (Array.isArray(obj.item) || (obj.info && typeof obj.info === 'object')) return 'postman-col';
        if (Array.isArray(obj.collections)) return 'workspace';
      } catch {
        // ignore partial JSON
      }
    } else if (/^(openapi|swagger)\s*:/m.test(t)) {
      return 'openapi';
    }
    return null;
  };

  const applyText = (text: string, fName?: string) => {
    setContent(text);
    if (fName) setFileName(fName);
    const detected = autoDetectKind(text);
    if (detected) setKind(detected);
    setError('');
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    applyText(text, file.name);
  };

  const previewInfo = useMemo(() => {
    const t = content.trim();
    if (!t) return null;
    if (kind === 'curl' || /^curl\s+/i.test(t)) {
      const m = t.match(/-X\s+([A-Z]+)/i)?.[1]?.toUpperCase() ?? 'GET';
      const u = t.match(/https?:\/\/[^\s'"]+/i)?.[0] ?? '';
      return {
        badge: 'cURL',
        summary: u ? `${m} ${u}` : 'cURL command ready to import',
      };
    }
    try {
      const obj = JSON.parse(t) as Record<string, unknown>;
      if (kind === 'har' && obj.log && typeof obj.log === 'object') {
        const entries = ((obj.log as { entries?: unknown[] }).entries ?? []).length;
        return { badge: 'HAR 1.2', summary: `${entries} captured HTTP entries` };
      }
      if (kind === 'openapi' && (obj.openapi || obj.swagger)) {
        const title = ((obj.info as { title?: string })?.title) ?? 'OpenAPI Spec';
        const paths = Object.keys((obj.paths as Record<string, unknown>) ?? {}).length;
        return { badge: `OpenAPI ${String(obj.openapi ?? obj.swagger)}`, summary: `${title} · ${paths} paths` };
      }
      if (kind === 'postman-col' && Array.isArray(obj.item)) {
        const title = ((obj.info as { name?: string })?.name) ?? 'Postman Collection';
        return { badge: 'Postman v2', summary: `${title} · ${obj.item.length} top-level items` };
      }
      if (kind === 'postman-env' && Array.isArray(obj.values)) {
        return { badge: 'Postman Env', summary: `${String(obj.name ?? 'Environment')} · ${obj.values.length} variables` };
      }
      if (kind === 'workspace' && Array.isArray(obj.collections)) {
        return { badge: 'Workspace', summary: `${obj.collections.length} collections` };
      }
    } catch {
      if (kind === 'openapi' && /^(openapi|swagger)\s*:/m.test(t)) {
        return { badge: 'OpenAPI YAML', summary: `${t.split('\n').length} lines` };
      }
    }
    return null;
  }, [content, kind]);

  const handleImport = async () => {
    setBusy(true);
    setError('');
    try {
      if (kind === 'postman-col') {
        const res = await api.importPostmanCollection(folderPath, content, filePath);
        onImportedCollection(res.collection);
      } else if (kind === 'postman-env') {
        const res = await api.importPostmanEnvironment(folderPath, content);
        onImportedEnvironment(res.environment);
      } else if (kind === 'openapi') {
        const res = await api.importOpenApi(folderPath, content, specUrl, filePath);
        onImportedCollection(res.collection);
      } else if (kind === 'har') {
        const res = await api.importHar(folderPath, content, undefined, filePath);
        onImportedCollection(res.collection);
      } else if (kind === 'workspace') {
        const res = await api.importWorkspace(folderPath, content);
        onImportedWorkspace(res.project);
      } else if (kind === 'curl') {
        const res = await api.importCurl(content);
        onImportedCurl(res.request);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title="Import Collection, Spec, Environment, HAR, or cURL" onClose={onClose} wide>
      <div className="flex flex-col gap-3 text-xs">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
          {(
            [
              ['openapi', 'OpenAPI / Swagger', 'JSON or YAML'],
              ['postman-col', 'Postman Col', 'v2.0 / v2.1'],
              ['postman-env', 'Postman Env', 'Variables JSON'],
              ['har', 'Browser HAR', '.har capture'],
              ['workspace', 'Workspace', 'LocalPost bundle'],
              ['curl', 'cURL', 'Shell command'],
            ] as const
          ).map(([k, label, sub]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                setError('');
              }}
              className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition ${
                kind === k
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/30'
                  : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              <span className="font-semibold">{label}</span>
              <span className="text-[10px] text-zinc-500">{sub}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
            {error}
          </div>
        )}

        {kind === 'openapi' && (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={specUrl}
              onChange={(e) => setSpecUrl(e.target.value)}
              placeholder="Fetch from URL: https://petstore3.swagger.io/api/v3/openapi.json"
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        )}

        {kind !== 'curl' && kind !== 'postman-env' && kind !== 'workspace' && (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              placeholder="Optional local file path (remembered for Fetch Updates): e.g. C:\specs\openapi.json"
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        )}

        {kind !== 'curl' && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-dashed px-4 py-3 transition ${
              dragOver
                ? 'border-indigo-400 bg-indigo-500/10'
                : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center gap-2.5 text-zinc-300">
              <Upload className="h-4 w-4 text-indigo-400" />
              <div>
                <div className="font-medium">
                  {fileName ? `Loaded: ${fileName}` : 'Drag & drop .json, .yaml, or .har file here'}
                </div>
                <div className="text-[11px] text-zinc-500">
                  Format is auto-detected when you drop or paste
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const clip = await navigator.clipboard.readText();
                    if (clip) applyText(clip);
                  } catch {
                    // ignore clipboard permission errors
                  }
                }}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700">
                <FileCode2 className="h-3.5 w-3.5" />
                Browse File
                <input
                  type="file"
                  accept=".json,.yaml,.yml,.har"
                  onChange={(e) => void handleFile(e.target.files?.[0])}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        )}

        <textarea
          rows={11}
          value={content}
          onChange={(e) => applyText(e.target.value)}
          placeholder={
            kind === 'curl'
              ? 'curl -X POST https://httpbin.org/post -H "Content-Type: application/json" -d \'{"hello":"world"}\''
              : 'Paste JSON, YAML, or HAR content here...'
          }
          className="w-full rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {previewInfo && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300">
                <Sparkles className="h-3 w-3" />
                <span className="font-semibold">{previewInfo.badge}:</span>
                <span>{previewInfo.summary}</span>
              </span>
            )}
            {content && (
              <button
                type="button"
                onClick={() => {
                  setContent('');
                  setFileName(null);
                  setError('');
                }}
                className="text-[11px] text-zinc-500 hover:text-zinc-300"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-3.5 py-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || (!content.trim() && !specUrl.trim() && !filePath.trim())}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-5 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {busy ? 'Importing...' : 'Import'}
            </button>
          </div>
          {busy && (
            <div className="flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-[11px] text-indigo-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Importing and parsing specification...</span>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

function ModalShell({
  title,
  onClose,
  wide = false,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        className={`flex w-full ${wide ? 'max-w-4xl' : 'max-w-2xl'} flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl`}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
