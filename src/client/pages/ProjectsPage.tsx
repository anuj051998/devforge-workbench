import { Cookie, Download, FolderOpen, FolderSearch, Play, Server, Shield, Square, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AuthConfig, GlobalConfig, KeyValuePair, ProjectData, ProjectMeta, StoredCookie } from '../../shared/types';
import { api } from '../api';
import { CodeEditor } from '../components/CodeEditor';
import { KeyValueEditor } from '../components/KeyValueEditor';
import { useToast } from '../components/ToastProvider';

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
    api.getMockStatus().then(setMockStatus).catch(() => {});
    api.getCookies(project.folderPath).then((r) => setCookies(r.cookies)).catch(() => {});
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

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-zinc-950 p-6 text-xs">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <div className="border-b border-zinc-800 pb-4">
          <h1 className="text-lg font-bold text-zinc-100">Projects & Folder Storage</h1>
          <p className="mt-0.5 text-zinc-500">
            Every project saves its collections and environments directly inside a local folder so you can version-control them with Git.
          </p>
        </div>

        {/* Open / Create Folder */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <h2 className="mb-3 font-semibold text-zinc-200">Open or Create Project Folder</h2>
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

        {/* Remembered Folders */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <h2 className="mb-3 font-semibold text-zinc-200">Remembered Project Folders</h2>
          <div className="rounded-md border border-zinc-800 bg-zinc-950/60">
            {config.recentFolders.map((rf) => {
              const isCurrent = rf.path.toLowerCase() === project.folderPath.toLowerCase();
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
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Project Settings & Export */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
          <h2 className="mb-3 font-semibold text-zinc-200">
            Active Project Settings ({project.name})
          </h2>
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={verifySsl}
                onChange={(e) => setVerifySsl(e.target.checked)}
                className="accent-indigo-500"
              />
              Verify SSL Certificates
            </label>
            <label className="inline-flex items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={followRedirects}
                onChange={(e) => setFollowRedirects(e.target.checked)}
                className="accent-indigo-500"
              />
              Follow Redirects
            </label>
            <label className="inline-flex items-center gap-2 text-zinc-300">
              Timeout (ms):
              <input
                type="number"
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value) || 30000)}
                className="w-24 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-zinc-100"
              />
            </label>
            <button
              type="button"
              onClick={async () => {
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
                    certPemPath: certPemPath.trim() || undefined,
                    keyPemPath: keyPemPath.trim() || undefined,
                    pfxPath: pfxPath.trim() || undefined,
                    passphrase: passphrase || undefined,
                  },
                });
                notify('Project settings, mTLS & defaults saved', 'success');
              }}
              className="ml-auto rounded bg-zinc-800 px-3 py-1.5 font-medium text-zinc-100 hover:bg-zinc-700"
            >
              Save Project Settings
            </button>
          </div>

          {/* Project-Level Default Headers, Auth & Scripts */}
          <div className="mt-4 flex flex-col gap-3 border-t border-zinc-800 pt-4">
            <div className="font-semibold text-zinc-300">
              Project-Level Defaults (applied to all collections &amp; requests)
            </div>
            <details className="rounded border border-zinc-800/80 bg-zinc-950/50 p-2.5">
              <summary className="cursor-pointer font-medium text-zinc-400">
                Project Default Headers ({projHeaders.length})
              </summary>
              <div className="mt-2">
                <KeyValueEditor items={projHeaders} onChange={setProjHeaders} />
              </div>
            </details>
            <details className="rounded border border-zinc-800/80 bg-zinc-950/50 p-2.5">
              <summary className="cursor-pointer font-medium text-zinc-400">
                Project Shared Auth ({projAuth.type})
              </summary>
              <div className="mt-2 flex items-center gap-2">
                <select
                  value={projAuth.type}
                  onChange={(e) =>
                    setProjAuth({ ...projAuth, type: e.target.value as AuthConfig['type'] })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100"
                >
                  <option value="none">No Auth</option>
                  <option value="bearer">Bearer Token</option>
                  <option value="apikey">API Key</option>
                </select>
                {projAuth.type === 'bearer' && (
                  <input
                    type="text"
                    value={projAuth.bearerToken ?? ''}
                    onChange={(e) => setProjAuth({ ...projAuth, bearerToken: e.target.value })}
                    placeholder="{{API_TOKEN}}"
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-zinc-100"
                  />
                )}
              </div>
            </details>
            <details className="rounded border border-zinc-800/80 bg-zinc-950/50 p-2.5">
              <summary className="cursor-pointer font-medium text-zinc-400">
                Project Pre / Post Scripts
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <CodeEditor
                  rows={4}
                  value={projPreScript}
                  onChange={setProjPreScript}
                  placeholder="// Project Pre-request script"
                  className="text-amber-200"
                />
                <CodeEditor
                  rows={4}
                  value={projPostScript}
                  onChange={setProjPostScript}
                  placeholder="// Project Post-response script"
                  className="text-amber-200"
                />
              </div>
            </details>
          </div>

          {/* mTLS Client Certificates */}
          <div className="mt-4 border-t border-zinc-800 pt-4">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-zinc-300">
              <Shield className="h-3.5 w-3.5 text-emerald-400" />
              <span>mTLS Client Certificates (optional)</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={certPemPath}
                onChange={(e) => setCertPemPath(e.target.value)}
                placeholder="Client Cert PEM path (e.g. C:\certs\client.pem)"
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
              <input
                type="text"
                value={keyPemPath}
                onChange={(e) => setKeyPemPath(e.target.value)}
                placeholder="Client Key PEM path (e.g. C:\certs\client.key)"
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
              <input
                type="text"
                value={pfxPath}
                onChange={(e) => setPfxPath(e.target.value)}
                placeholder="Or PFX/P12 path (e.g. C:\certs\client.pfx)"
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="PFX Passphrase (optional)"
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-zinc-800 pt-4">
            <label className="inline-flex items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={stripSecrets}
                onChange={(e) => setStripSecrets(e.target.checked)}
                className="accent-indigo-500"
              />
              Strip secret variable values when exporting workspace
            </label>
            <button
              type="button"
              onClick={handleExportWorkspace}
              className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500"
            >
              <Download className="h-3.5 w-3.5" />
              Export Workspace JSON
            </button>
          </div>
        </section>

        {/* Local Mock Server */}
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

        {/* Persistent Cookie Jar */}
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
            <div className="max-h-36 overflow-y-auto rounded border border-zinc-800 bg-zinc-950/60">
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
      </div>
    </div>
  );
}
