import {
  Cookie,
  Download,
  FolderOpen,
  FolderSearch,
  Play,
  Server,
  Shield,
  Sliders,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AuthConfig,
  GlobalConfig,
  KeyValuePair,
  ProjectData,
  ProjectMeta,
  StoredCookie,
} from '../../shared/types';
import { api } from '../api';
import { CodeEditor } from '../components/CodeEditor';
import { KeyValueEditor } from '../components/KeyValueEditor';
import { ToggleSettingRow } from '../components/shared/ToggleSwitch';
import { CollapsibleSidePanel } from '../components/shared/CollapsibleSidePanel';
import { useToast } from '../components/ToastProvider';

type ProjectCategory = 'folders' | 'defaults' | 'mtls' | 'runtime' | 'export';

const PROJECT_CATEGORIES: Array<{
  id: ProjectCategory;
  label: string;
  desc: string;
  Icon: typeof FolderOpen;
}> = [
    { id: 'folders', label: 'Folders & Storage', desc: 'Open or switch project folders', Icon: FolderOpen },
    { id: 'defaults', label: 'Network & Defaults', desc: 'SSL, headers, auth & scripts', Icon: Sliders },
    { id: 'mtls', label: 'mTLS Certificates', desc: 'Client PEM / PFX certificates', Icon: Shield },
    { id: 'runtime', label: 'Mock & Cookies', desc: 'Local mock server & cookie jar', Icon: Server },
    { id: 'export', label: 'Export Workspace', desc: 'Bundle collections & envs', Icon: Download },
  ];

export function ProjectsPage({
  config,
  project,
  onOpenFolder,
  onForgetFolder,
  onSaveMeta,
}: {
  config: GlobalConfig;
  project: ProjectData;
  onOpenFolder: (folderPath: string, name?: string) => Promise<void>;
  onForgetFolder: (folderPath: string) => Promise<void>;
  onSaveMeta: (meta: ProjectMeta) => Promise<void>;
}) {
  const [category, setCategory] = useState<ProjectCategory>('folders');
  const [folderPath, setFolderPath] = useState('');
  const [projectName, setProjectName] = useState('');
  const [verifySsl, setVerifySsl] = useState(project.settings.verifySsl);
  const [followRedirects, setFollowRedirects] = useState(project.settings.followRedirects);
  const [timeoutMs, setTimeoutMs] = useState(project.settings.timeoutMs);
  const [certPemPath, setCertPemPath] = useState(project.settings.certPemPath ?? '');
  const [keyPemPath, setKeyPemPath] = useState(project.settings.keyPemPath ?? '');
  const [pfxPath, setPfxPath] = useState(project.settings.pfxPath ?? '');
  const [passphrase, setPassphrase] = useState(project.settings.passphrase ?? '');
  const [projAuth, setProjAuth] = useState<AuthConfig>(project.auth ?? { type: 'none' });
  const [projHeaders, setProjHeaders] = useState<KeyValuePair[]>(project.headers ?? []);
  const [projPreScript, setProjPreScript] = useState(project.preRequestScript ?? '');
  const [projPostScript, setProjPostScript] = useState(project.postResponseScript ?? '');
  const [stripSecrets, setStripSecrets] = useState(true);
  const [busy, setBusy] = useState(false);

  const [mockColId, setMockColId] = useState(project.collections[0]?.id ?? '');

  useEffect(() => {
    if (!mockColId || !project.collections.some((c) => c.id === mockColId)) {
      setMockColId(project.collections[0]?.id ?? '');
    }
  }, [project.collections, mockColId]);
  const [mockPort, setMockPort] = useState(4311);
  const [mockStatus, setMockStatus] = useState<{
    running: boolean;
    port: number;
    url: string;
    collectionName: string;
    routeCount: number;
  } | null>(null);
  const [cookies, setCookies] = useState<StoredCookie[]>([]);

  const { notify } = useToast();

  useEffect(() => {
    api.getMockStatus().then(setMockStatus).catch(() => { });
    api.getCookies(project.folderPath).then((r) => setCookies(r.cookies)).catch(() => { });
  }, [project.folderPath]);

  const handleBrowse = async () => {
    const res = await api.pickFolder();
    if (res.folderPath) setFolderPath(res.folderPath);
  };

  const handleOpen = async (target: string, name?: string) => {
    if (!target.trim()) return;
    setBusy(true);
    try {
      await onOpenFolder(target.trim(), name?.trim() || undefined);
      notify(`Opened project "${name?.trim() || target}"`, 'success');
      setFolderPath('');
      setProjectName('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to open folder', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    await onSaveMeta({
      id: project.id,
      name: project.name,
      activeEnvironmentId: project.activeEnvironmentId,
      auth: projAuth,
      headers: projHeaders,
      preRequestScript: projPreScript,
      postResponseScript: projPostScript,
      settings: {
        verifySsl,
        followRedirects,
        timeoutMs,
        certPemPath: certPemPath || undefined,
        keyPemPath: keyPemPath || undefined,
        pfxPath: pfxPath || undefined,
        passphrase: passphrase || undefined,
      },
    });
    notify('Project settings, mTLS & defaults saved', 'success');
  };

  const handleExportWorkspace = async () => {
    const bundle = await api.exportWorkspace(project.folderPath, stripSecrets);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.workspace.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Workspace exported', 'success');
  };

  const missingCount = config.recentFolders.filter(
    (rf) => rf.exists === false && rf.path.toLowerCase() !== project.folderPath.toLowerCase()
  ).length;

  return (
    <div className="flex h-full flex-1 overflow-hidden bg-zinc-950 text-xs">
      {/* Left Category Sidepanel */}
      <CollapsibleSidePanel title="Projects" widthClass="w-64" className="p-3">
        <div className="mb-3 px-2">
          <h1 className="text-sm font-bold text-zinc-100">Projects</h1>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500" title={project.folderPath}>
            Active: {project.name}
          </p>
        </div>

        <div className="flex flex-1 flex-col gap-1">
          {PROJECT_CATEGORIES.map(({ id, label, desc, Icon }) => {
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
        </div>
      </CollapsibleSidePanel>

      {/* Main Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-3">
          <div>
            <h2 className="text-base font-bold text-zinc-100">
              {PROJECT_CATEGORIES.find((c) => c.id === category)?.label}
            </h2>
            <p className="text-[11px] text-zinc-500">
              Every project saves collections and environments inside its local folder for Git version control.
            </p>
          </div>
          {(category === 'defaults' || category === 'mtls') && (
            <button
              type="button"
              onClick={handleSaveSettings}
              className="rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500"
            >
              Save Project Settings
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="flex w-full flex-col gap-5">
            {category === 'folders' && (
              <>
                <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <h3 className="mb-3 font-semibold text-zinc-200">
                    Open or Create Project Folder
                  </h3>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={folderPath}
                      onChange={(e) => setFolderPath(e.target.value)}
                      placeholder="C:\Users\...\my-api\collections"
                      className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleBrowse}
                      className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-200 hover:bg-zinc-700"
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
                      placeholder="Project Name (optional)"
                      className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || !folderPath.trim()}
                      onClick={() => handleOpen(folderPath, projectName)}
                      className="rounded bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      Open Folder
                    </button>
                  </div>
                </section>

                <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-semibold text-zinc-200">
                      Remembered Project Folders ({config.recentFolders.length})
                    </h3>
                    {missingCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          for (const rf of config.recentFolders) {
                            if (
                              rf.exists === false &&
                              rf.path.toLowerCase() !== project.folderPath.toLowerCase()
                            ) {
                              await onForgetFolder(rf.path);
                            }
                          }
                          notify(`Cleaned ${missingCount} missing folder(s)`, 'info');
                        }}
                        className="rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                      >
                        Clean Missing ({missingCount})
                      </button>
                    )}
                  </div>
                  <div className="rounded-md border border-zinc-800 bg-zinc-950/60">
                    {config.recentFolders.map((rf) => {
                      const isCurrent =
                        rf.path.toLowerCase() === project.folderPath.toLowerCase();
                      return (
                        <div
                          key={rf.path}
                          className="flex items-center justify-between gap-2 border-b border-zinc-800/70 px-3 py-2.5 last:border-b-0 hover:bg-zinc-900/50"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpen(rf.path)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-2 font-medium text-zinc-200">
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
                              className="rounded p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400"
                              title="Forget folder"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {category === 'defaults' && (
              <>
                <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <h3 className="mb-3 font-semibold text-zinc-200">
                    HTTP Execution Settings ({project.name})
                  </h3>
                  <div className="flex flex-col gap-2.5">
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
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-zinc-800/70 bg-zinc-950/50 px-3 py-2">
                      <span className="text-xs font-medium text-zinc-200">Timeout (ms)</span>
                      <input
                        type="number"
                        value={timeoutMs}
                        onChange={(e) => setTimeoutMs(Number(e.target.value) || 30000)}
                        className="w-28 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-zinc-100"
                      />
                    </div>
                  </div>
                </section>

                <section className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <h3 className="font-semibold text-zinc-200">
                    Project-Level Defaults (inherited by all collections &amp; requests)
                  </h3>
                  <details open className="rounded border border-zinc-800/80 bg-zinc-950/50 p-3">
                    <summary className="cursor-pointer font-medium text-zinc-300">
                      Project Default Headers ({projHeaders.length})
                    </summary>
                    <div className="mt-2">
                      <KeyValueEditor items={projHeaders} onChange={setProjHeaders} />
                    </div>
                  </details>
                  <details className="rounded border border-zinc-800/80 bg-zinc-950/50 p-3">
                    <summary className="cursor-pointer font-medium text-zinc-300">
                      Project Shared Auth ({projAuth.type})
                    </summary>
                    <div className="mt-2 flex items-center gap-2">
                      <select
                        value={projAuth.type}
                        onChange={(e) =>
                          setProjAuth({ ...projAuth, type: e.target.value as AuthConfig['type'] })
                        }
                        className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100"
                      >
                        <option value="none">No Auth</option>
                        <option value="bearer">Bearer Token</option>
                        <option value="apikey">API Key</option>
                      </select>
                      {projAuth.type === 'bearer' && (
                        <input
                          type="text"
                          value={projAuth.bearerToken ?? ''}
                          onChange={(e) =>
                            setProjAuth({ ...projAuth, bearerToken: e.target.value })
                          }
                          placeholder="{{API_TOKEN}}"
                          className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                        />
                      )}
                    </div>
                  </details>
                  <details className="rounded border border-zinc-800/80 bg-zinc-950/50 p-3">
                    <summary className="cursor-pointer font-medium text-zinc-300">
                      Project Pre / Post Scripts
                    </summary>
                    <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                      <CodeEditor
                        rows={5}
                        value={projPreScript}
                        onChange={setProjPreScript}
                        placeholder="// Project Pre-request script"
                        className="text-amber-200"
                      />
                      <CodeEditor
                        rows={5}
                        value={projPostScript}
                        onChange={setProjPostScript}
                        placeholder="// Project Post-response script"
                        className="text-amber-200"
                      />
                    </div>
                  </details>
                </section>
              </>
            )}

            {category === 'mtls' && (
              <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <div className="mb-3 flex items-center gap-1.5 font-semibold text-zinc-200">
                  <Shield className="h-4 w-4 text-emerald-400" />
                  <span>mTLS Client Certificates (Mutual TLS)</span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <input
                    type="text"
                    value={certPemPath}
                    onChange={(e) => setCertPemPath(e.target.value)}
                    placeholder="Client Cert PEM path (e.g. C:\certs\client.pem)"
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-2 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={keyPemPath}
                    onChange={(e) => setKeyPemPath(e.target.value)}
                    placeholder="Client Key PEM path (e.g. C:\certs\client.key)"
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-2 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={pfxPath}
                    onChange={(e) => setPfxPath(e.target.value)}
                    placeholder="Or PFX/P12 path (e.g. C:\certs\client.pfx)"
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-2 font-mono text-zinc-100"
                  />
                  <input
                    type="password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="PFX Passphrase (optional)"
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-2 font-mono text-zinc-100"
                  />
                </div>
              </section>
            )}

            {category === 'runtime' && (
              <>
                <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold text-zinc-200">
                      <Server className="h-4 w-4 text-sky-400" />
                      <span>Local Mock Server (serves Saved Examples)</span>
                    </div>
                    {mockStatus?.running && (
                      <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-400">
                        Running at {mockStatus.url} ({mockStatus.routeCount} routes)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={mockColId}
                      onChange={(e) => setMockColId(e.target.value)}
                      className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-100"
                    >
                      {project.collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={mockPort}
                      onChange={(e) => setMockPort(Number(e.target.value) || 4311)}
                      className="w-24 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                    />
                    {!mockStatus?.running ? (
                      <button
                        type="button"
                        disabled={!mockColId}
                        onClick={async () => {
                          const st = await api.startMock(project.folderPath, mockColId, mockPort);
                          setMockStatus(st);
                          notify(`Mock server started at ${st.url}`, 'success');
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Start Mock
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const st = await api.stopMock();
                          setMockStatus(st);
                          notify('Mock server stopped', 'info');
                        }}
                        className="inline-flex items-center gap-1 rounded bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        Stop Mock
                      </button>
                    )}
                  </div>
                </section>

                <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold text-zinc-200">
                      <Cookie className="h-4 w-4 text-amber-400" />
                      <span>Persistent Cookie Jar ({cookies.length})</span>
                    </div>
                    {cookies.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.clearCookies(project.folderPath);
                          setCookies([]);
                          notify('Cleared project cookies', 'info');
                        }}
                        className="text-rose-400 hover:underline"
                      >
                        Clear All Cookies
                      </button>
                    )}
                  </div>
                  {cookies.length === 0 ? (
                    <p className="text-zinc-500">
                      Cookies from Set-Cookie headers are automatically saved per domain and sent on matching requests.
                    </p>
                  ) : (
                    <div className="max-h-60 overflow-y-auto rounded border border-zinc-800 bg-zinc-950/60">
                      {cookies.map((c, i) => (
                        <div
                          key={`${c.domain}-${c.name}-${i}`}
                          className="flex items-center gap-3 border-b border-zinc-800/70 px-3 py-1.5 font-mono text-[11px] last:border-b-0"
                        >
                          <span className="w-36 truncate text-indigo-300">{c.domain}</span>
                          <span className="w-32 truncate text-zinc-200">{c.name}</span>
                          <span className="flex-1 truncate text-zinc-400">{c.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}

            {category === 'export' && (
              <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
                <h3 className="mb-3 font-semibold text-zinc-200">
                  Export Workspace Bundle ({project.name})
                </h3>
                <div className="flex flex-col gap-3">
                  <ToggleSettingRow
                    label="Strip secret variable values when exporting workspace"
                    checked={stripSecrets}
                    onChange={setStripSecrets}
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-4 py-2 font-semibold text-zinc-200 hover:bg-zinc-800">
                      <Upload className="h-3.5 w-3.5" />
                      Import Workspace JSON
                      <input
                        type="file"
                        accept=".json,.DevForgeWorkbench.json"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
                            await api.importProjectBundle(project.folderPath, parsed);
                            await onOpenFolder(project.folderPath);
                            notify('Imported workspace bundle into project', 'success');
                          } catch (err) {
                            notify(
                              err instanceof Error ? err.message : 'Invalid workspace bundle',
                              'error'
                            );
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleExportWorkspace}
                      className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Workspace JSON
                    </button>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
