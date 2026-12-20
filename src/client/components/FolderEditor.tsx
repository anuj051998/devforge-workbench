import { FolderOpen, Save } from 'lucide-react';
import { useState } from 'react';
import type { AuthConfig, CollectionFolder } from '../../shared/types';
import { KeyValueEditor } from './KeyValueEditor';

export function FolderEditor({
  folder,
  collectionName,
  isDirty,
  onChange,
  onSave,
}: {
  folder: CollectionFolder;
  collectionName: string;
  isDirty: boolean;
  onChange: (updated: CollectionFolder) => void;
  onSave: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const auth: AuthConfig = folder.auth ?? { type: 'inherit' };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      <div className="flex items-center justify-between gap-4 border-b border-zinc-800 px-5 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-300">
            <FolderOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={folder.name}
              onChange={(e) => onChange({ ...folder, name: e.target.value })}
              placeholder="Folder Name"
              className="w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-zinc-100 outline-none hover:border-zinc-800 focus:border-indigo-500 focus:bg-zinc-900"
            />
            <div className="mt-0.5 flex items-center gap-2 px-1.5 text-[11px] text-zinc-500">
              <span>in {collectionName}</span>
              <span>•</span>
              <span>{folder.requests.length} requests</span>
              <span>•</span>
              <span>{folder.folders.length} subfolders</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !isDirty}
          className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
            isDirty
              ? 'bg-indigo-600 text-white hover:bg-indigo-500'
              : 'border border-zinc-800 bg-zinc-900 text-zinc-500'
          } disabled:opacity-60`}
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving...' : isDirty ? 'Save' : 'Saved'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 text-xs">
        <div className="flex w-full flex-col gap-5">
          <div>
            <label className="mb-1.5 block font-medium text-zinc-300">
              Folder Title
            </label>
            <input
              type="text"
              value={folder.name}
              onChange={(e) => onChange({ ...folder, name: e.target.value })}
              className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
            <div className="font-semibold text-zinc-200">Folder Authorization</div>
            <p className="text-zinc-400">
              Requests inside this folder set to <span className="text-zinc-200">Inherit Auth</span> will
              use this configuration (or inherit from the parent collection if set to Inherit).
            </p>
            <div className="flex items-center gap-3">
              <label className="w-28 text-zinc-400">Auth Type</label>
              <select
                value={auth.type}
                onChange={(e) =>
                  onChange({
                    ...folder,
                    auth: { ...auth, type: e.target.value as AuthConfig['type'] },
                  })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-indigo-500"
              >
                <option value="inherit">Inherit from Collection</option>
                <option value="none">No Auth</option>
                <option value="bearer">Bearer Token</option>
                <option value="basic">Basic Auth</option>
                <option value="apikey">API Key</option>
              </select>
            </div>

            {auth.type === 'bearer' && (
              <input
                type="text"
                value={auth.bearerToken ?? ''}
                onChange={(e) =>
                  onChange({ ...folder, auth: { ...auth, bearerToken: e.target.value } })
                }
                placeholder="{{API_TOKEN}}"
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
              />
            )}

            {auth.type === 'basic' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={auth.basicUsername ?? ''}
                  placeholder="Username"
                  onChange={(e) =>
                    onChange({ ...folder, auth: { ...auth, basicUsername: e.target.value } })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
                <input
                  type="password"
                  value={auth.basicPassword ?? ''}
                  placeholder="Password"
                  onChange={(e) =>
                    onChange({ ...folder, auth: { ...auth, basicPassword: e.target.value } })
                  }
                  className="rounded border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 border"
                />
              </div>
            )}

            {auth.type === 'apikey' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={auth.apiKeyName ?? ''}
                  placeholder="X-API-Key"
                  onChange={(e) =>
                    onChange({ ...folder, auth: { ...auth, apiKeyName: e.target.value } })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
                <input
                  type="text"
                  value={auth.apiKeyValue ?? ''}
                  placeholder="Value"
                  onChange={(e) =>
                    onChange({ ...folder, auth: { ...auth, apiKeyValue: e.target.value } })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-zinc-800 pt-5">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Shared Folder Headers (Inherited by Requests & Subfolders)
            </h3>
            <p className="mb-3 text-[11px] text-zinc-500">
              Automatically sent with every request inside this folder unless overridden.
            </p>
            <KeyValueEditor
              items={folder.headers ?? []}
              onChange={(headers) => onChange({ ...folder, headers })}
              keyPlaceholder="Shared Folder Header"
              valuePlaceholder="Value"
              showDescription
            />
          </div>
        </div>
      </div>
    </div>
  );
}
