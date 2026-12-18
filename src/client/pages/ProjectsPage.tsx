import { Download, FolderOpen, FolderSearch, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { GlobalConfig, ProjectData, ProjectMeta } from '../../shared/types';
import { api } from '../api';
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
  const [stripSecrets, setStripSecrets] = useState(true);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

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
                  settings: { verifySsl, followRedirects, timeoutMs },
                });
                notify('Project settings saved', 'success');
              }}
              className="ml-auto rounded bg-zinc-800 px-3 py-1.5 font-medium text-zinc-100 hover:bg-zinc-700"
            >
              Save Project Settings
            </button>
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
      </div>
    </div>
  );
}
