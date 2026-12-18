import { Globe, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import type { Environment, GlobalConfig, ProjectData } from '../../shared/types';
import { api } from '../api';
import { ConfirmDialog } from '../components/Dialogs';
import { KeyValueEditor } from '../components/KeyValueEditor';
import { useToast } from '../components/ToastProvider';

export function EnvironmentsPage({
  config,
  project,
  onSaveGlobalConfig,
  onSaveEnvironment,
  onDeleteEnvironment,
}: {
  config: GlobalConfig;
  project: ProjectData;
  onSaveGlobalConfig: (updated: GlobalConfig) => Promise<void>;
  onSaveEnvironment: (env: Environment) => Promise<void>;
  onDeleteEnvironment: (envId: string) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<'global' | string>(
    project.activeEnvironmentId ?? project.environments[0]?.id ?? 'global'
  );
  const [globalVars, setGlobalVars] = useState(config.globalVariables);
  const [envs, setEnvs] = useState<Environment[]>(project.environments);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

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
    notify(`Created "${newEnv.name}"`, 'success');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveGlobalConfig({ ...config, globalVariables: globalVars });
      if (selectedEnv) {
        await onSaveEnvironment(selectedEnv);
      }
      notify('Variables saved', 'success');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-1 overflow-hidden bg-zinc-950 text-xs">
      <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-800 p-3">
        <div className="mb-3 flex items-center gap-2 font-semibold text-zinc-100">
          <Globe className="h-4 w-4 text-indigo-400" />
          <span>Variables & Environments</span>
        </div>

        <button
          type="button"
          onClick={() => setSelectedId('global')}
          className={`mb-3 rounded px-3 py-2 text-left font-medium ${
            selectedId === 'global'
              ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
              : 'text-zinc-300 hover:bg-zinc-900'
          }`}
        >
          Global Variables
        </button>

        <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          <span>Project Environments</span>
          <div className="flex items-center gap-1">
            <label
              className="cursor-pointer rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              title="Import .env file"
            >
              <Upload className="h-3.5 w-3.5" />
              <input
                type="file"
                accept=".env,.txt"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const content = await f.text();
                  const res = await api.importDotenv(
                    project.folderPath,
                    f.name.replace(/^\./, '') || 'dotenv',
                    content
                  );
                  setEnvs((prev) => [...prev, res.environment]);
                  setSelectedId(res.environment.id);
                  await onSaveEnvironment(res.environment);
                  notify(`Imported ${res.environment.variables.length} vars from ${f.name}`, 'success');
                }}
              />
            </label>
            <button
              type="button"
              onClick={createEnv}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              title="New Environment"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {envs.map((env) => (
            <div
              key={env.id}
              className={`group mb-1 flex items-center justify-between rounded px-2.5 py-2 ${
                selectedId === env.id
                  ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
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
                onClick={() => setConfirmDeleteId(env.id)}
                className="hidden text-zinc-500 hover:text-rose-400 group-hover:block"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-hidden p-6">
        <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
          {selectedId === 'global' ? (
            <div>
              <h2 className="text-base font-bold text-zinc-100">Global Variables</h2>
              <p className="text-zinc-500">Shared across all projects and requests.</p>
            </div>
          ) : selectedEnv ? (
            <div className="flex flex-1 items-center gap-3 pr-4">
              <span className="text-zinc-400">Environment:</span>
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
                className="max-w-sm flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          ) : null}

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Variables'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {selectedId === 'global' ? (
            <KeyValueEditor
              items={globalVars}
              onChange={setGlobalVars}
              keyPlaceholder="Variable Name"
              valuePlaceholder="Value"
              showSecretToggle
            />
          ) : selectedEnv ? (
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
          ) : null}
        </div>
      </div>

      {confirmDeleteId && (
        <ConfirmDialog
          title="Delete Environment"
          message="Remove this environment JSON file from the project folder?"
          onCancel={() => setConfirmDeleteId(null)}
          onConfirm={async () => {
            await onDeleteEnvironment(confirmDeleteId);
            const remaining = envs.filter((e) => e.id !== confirmDeleteId);
            setEnvs(remaining);
            setSelectedId(remaining[0]?.id ?? 'global');
            setConfirmDeleteId(null);
            notify('Environment deleted', 'info');
          }}
        />
      )}
    </div>
  );
}
