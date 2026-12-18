import { Save, X } from 'lucide-react';
import { useState } from 'react';
import type { AuthConfig, Collection } from '../../shared/types';
import { CodeEditor } from './CodeEditor';
import { KeyValueEditor } from './KeyValueEditor';

export function CollectionSettingsModal({
  collection,
  onClose,
  onSave,
}: {
  collection: Collection;
  onClose: () => void;
  onSave: (updated: Collection) => Promise<void>;
}) {
  const [tab, setTab] = useState<'auth' | 'headers' | 'variables' | 'scripts'>('headers');
  const [draft, setDraft] = useState<Collection>(() => structuredClone(collection));
  const [saving, setSaving] = useState(false);

  const auth: AuthConfig = draft.auth ?? { type: 'none' };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            Collection Settings — {draft.name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex border-b border-zinc-800 px-4 text-xs">
          {(
            [
              ['headers', `Shared Headers (${draft.headers?.length ?? 0})`],
              ['auth', 'Shared Auth'],
              ['variables', `Variables (${draft.variables.length})`],
              ['scripts', 'Pre / Post Scripts'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`border-b-2 px-3 py-2 font-medium ${
                tab === k
                  ? 'border-indigo-500 text-zinc-100'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="max-h-96 overflow-y-auto p-4 text-xs">
          {tab === 'headers' && (
            <KeyValueEditor
              items={draft.headers ?? []}
              onChange={(headers) => setDraft({ ...draft, headers })}
              keyPlaceholder="Shared Header"
              valuePlaceholder="Value"
              showDescription
            />
          )}

          {tab === 'auth' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <label className="w-28 text-zinc-400">Auth Type</label>
                <select
                  value={auth.type}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      auth: { ...auth, type: e.target.value as AuthConfig['type'] },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
                >
                  <option value="none">No Auth (Inherit Project)</option>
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
                    setDraft({ ...draft, auth: { ...auth, bearerToken: e.target.value } })
                  }
                  placeholder="{{API_TOKEN}}"
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                />
              )}
              {auth.type === 'basic' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={auth.basicUsername ?? ''}
                    placeholder="Username"
                    onChange={(e) =>
                      setDraft({ ...draft, auth: { ...auth, basicUsername: e.target.value } })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="password"
                    value={auth.basicPassword ?? ''}
                    placeholder="Password"
                    onChange={(e) =>
                      setDraft({ ...draft, auth: { ...auth, basicPassword: e.target.value } })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
              )}
              {auth.type === 'apikey' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={auth.apiKeyName ?? ''}
                    placeholder="X-API-Key"
                    onChange={(e) =>
                      setDraft({ ...draft, auth: { ...auth, apiKeyName: e.target.value } })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={auth.apiKeyValue ?? ''}
                    placeholder="Value"
                    onChange={(e) =>
                      setDraft({ ...draft, auth: { ...auth, apiKeyValue: e.target.value } })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
              )}
            </div>
          )}

          {tab === 'variables' && (
            <KeyValueEditor
              items={draft.variables}
              onChange={(variables) => setDraft({ ...draft, variables })}
              keyPlaceholder="Collection Variable"
              valuePlaceholder="Value"
              showSecretToggle
            />
          )}

          {tab === 'scripts' && (
            <div className="flex flex-col gap-3">
              <div>
                <div className="mb-1 font-semibold text-zinc-400">
                  Collection Pre-Request Script (runs before every request in this collection)
                </div>
                <CodeEditor
                  rows={5}
                  value={draft.preRequestScript ?? ''}
                  onChange={(preRequestScript) =>
                    setDraft({ ...draft, preRequestScript })
                  }
                  className="text-amber-200"
                />
              </div>
              <div>
                <div className="mb-1 font-semibold text-zinc-400">
                  Collection Post-Response Script (runs after every request in this collection)
                </div>
                <CodeEditor
                  rows={5}
                  value={draft.postResponseScript ?? ''}
                  onChange={(postResponseScript) =>
                    setDraft({ ...draft, postResponseScript })
                  }
                  className="text-amber-200"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-800 px-4 py-3 text-xs">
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
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(draft);
                onClose();
              } finally {
                setSaving(false);
              }
            }}
            className="inline-flex items-center gap-1 rounded bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Collection Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}
