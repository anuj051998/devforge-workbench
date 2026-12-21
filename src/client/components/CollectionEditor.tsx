import {
  ChevronDown,
  Download,
  FileText,
  FolderGit2,
  Globe,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AuthConfig,
  Collection,
  CollectionFolder,
  HttpRequestItem,
  KeyValuePair,
  MockRouteConfig,
} from '../../shared/types';
import { collectionToHttpFile } from '../../shared/httpFileExporter';
import { api } from '../api';
import { CodeEditor } from './CodeEditor';
import { KeyValueEditor } from './KeyValueEditor';
import { HttpMethodBadge, HttpMethodSelect } from './shared/HttpMethod';
import { ScriptEditorPanel } from './shared/ScriptEditorPanel';
import { InfoHint, MOCK_VALIDATION_SNIPPETS } from './shared/InfoHint';
import { ToggleSwitch } from './shared/ToggleSwitch';
import { useToast } from './ToastProvider';

type CollectionTab = 'overview' | 'headers' | 'auth' | 'variables' | 'scripts' | 'mock' | 'docs';

function collectAllRequests(
  col: Collection
): Array<{ group: string; req: HttpRequestItem }> {
  const out: Array<{ group: string; req: HttpRequestItem }> = [];
  for (const r of col.requests) out.push({ group: col.name, req: r });
  const walk = (f: CollectionFolder, prefix: string) => {
    const label = `${prefix} / ${f.name}`;
    for (const r of f.requests) out.push({ group: label, req: r });
    for (const sub of f.folders) walk(sub, label);
  };
  for (const f of col.folders) walk(f, col.name);
  return out;
}

function buildCollectionDocsMarkdown(col: Collection): string {
  const lines: string[] = [`# ${col.name}`, ''];
  if (col.description?.trim()) {
    lines.push(col.description.trim(), '');
  }
  const items = collectAllRequests(col);
  lines.push(`**Total Endpoints:** ${items.length}`, '');
  for (const { group, req } of items) {
    lines.push(`## \`${req.method}\` ${req.name}`);
    lines.push(`- **Group:** ${group}`);
    lines.push(`- **URL:** \`${req.url || '(none)'}\``);
    const params = (req.params ?? []).filter((p) => p.enabled && p.key.trim());
    if (params.length > 0) {
      lines.push('- **Query Params:**');
      for (const p of params) lines.push(`  - \`${p.key}\`: \`${p.value}\``);
    }
    const headers = (req.headers ?? []).filter((h) => h.enabled && h.key.trim());
    if (headers.length > 0) {
      lines.push('- **Headers:**');
      for (const h of headers) lines.push(`  - \`${h.key}\`: \`${h.value}\``);
    }
    if (req.body.mode !== 'none' && req.body.raw) {
      lines.push('', '**Body:**', '```json', req.body.raw, '```');
    }
    if (req.examples && req.examples.length > 0) {
      const ex = req.examples[0];
      lines.push('', `**Example Response (${ex.status} ${ex.statusText}):**`, '```json', ex.body, '```');
    }
    lines.push('');
  }
  return lines.join('\n');
}

function countRequestsInFolders(folders: CollectionFolder[]): number {
  return folders.reduce(
    (sum, f) => sum + f.requests.length + countRequestsInFolders(f.folders),
    0
  );
}

export function CollectionEditor({
  collection,
  folderPath,
  isDirty,
  tabSize = 2,
  showLineNumbers = true,
  autoClosePairs = true,
  onChange,
  onSave,
}: {
  collection: Collection;
  folderPath: string;
  isDirty: boolean;
  tabSize?: number;
  showLineNumbers?: boolean;
  autoClosePairs?: boolean;
  onChange: (updated: Collection) => void;
  onSave: () => Promise<void>;
}) {
  const [tab, setTab] = useState<CollectionTab>('overview');
  const [saving, setSaving] = useState(false);
  const [mockPort, setMockPort] = useState(4311);
  const [mockStatus, setMockStatus] = useState<{
    running: boolean;
    port: number;
    url: string;
    collectionName: string;
    routeCount: number;
  } | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    void api.getMockStatus().then(setMockStatus).catch(() => {});
  }, []);

  const auth: AuthConfig = collection.auth ?? { type: 'none' };
  const totalRequests =
    collection.requests.length + countRequestsInFolders(collection.folders);

  const [syncing, setSyncing] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const handleSaveClick = async () => {
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      {/* Header with editable Collection Title & Save */}
      <div className="flex items-center justify-between gap-4 border-b border-zinc-800 px-5 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300">
            <FolderGit2 className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={collection.name}
              onChange={(e) => onChange({ ...collection, name: e.target.value })}
              placeholder="Collection Name"
              className="w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-zinc-100 outline-none hover:border-zinc-800 focus:border-indigo-500 focus:bg-zinc-900"
            />
            <div className="mt-0.5 flex flex-wrap items-center gap-3 px-1.5 text-[11px] text-zinc-500">
              <span>{totalRequests} requests</span>
              <span>•</span>
              <span>{collection.folders.length} folders</span>
              <span>•</span>
              <span>{collection.variables.length} variables</span>
              {collection.importSource?.location && (
                <>
                  <span>•</span>
                  <span className="truncate font-mono text-[10px] text-indigo-300" title={collection.importSource.location}>
                    Source ({collection.importSource.kind}): {collection.importSource.location}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing || !collection.importSource?.location?.trim()}
            onClick={async () => {
              setSyncing(true);
              try {
                const res = await api.syncCollection(folderPath, collection.id);
                onChange(res.collection);
                notify(
                  res.addedCount > 0
                    ? `Fetched ${res.addedCount} new endpoint(s) without modifying existing ones`
                    : 'Collection is already up to date (0 new endpoints)',
                  'success'
                );
              } catch (err) {
                notify((err as Error).message, 'error');
              } finally {
                setSyncing(false);
              }
            }}
            title={
              collection.importSource?.location
                ? `Fetch new endpoints from ${collection.importSource.location}`
                : 'Set an Import Source URL or File Path below to enable Fetch'
            }
            className="flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20 disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Fetching...' : 'Fetch'}
          </button>
          {/* Collection-Bounded Environment Selector */}
          <div className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs">
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            <select
              aria-label={`Active Environment for ${collection.name}`}
              value={collection.activeEnvironmentId ?? ''}
              onChange={(e) =>
                onChange({
                  ...collection,
                  activeEnvironmentId: e.target.value || null,
                })
              }
              className="bg-transparent text-zinc-200 focus:outline-none"
            >
              <option value="" className="bg-zinc-900">
                No Env
              </option>
              {(collection.environments ?? []).map((ce) => (
                <option key={ce.id} value={ce.id} className="bg-zinc-900">
                  {ce.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setTab('variables')}
              className="ml-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-zinc-800"
              title="Manage collection environments"
            >
              Envs
            </button>
          </div>

          {/* Unified Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5 text-indigo-400" />
              <span>Export</span>
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            </button>
            {showExportMenu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowExportMenu(false)} />
                <div className="absolute right-0 top-9 z-40 w-52 rounded-lg border border-zinc-800 bg-zinc-950 p-1 shadow-2xl">
                  <button
                    type="button"
                    onClick={async () => {
                      setShowExportMenu(false);
                      try {
                        const { code } = await api.exportTypedSdk(folderPath, collection.id);
                        const blob = new Blob([code], { type: 'text/typescript' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${collection.name.replace(/[^a-z0-9-_]+/gi, '_') || 'client'}.sdk.ts`;
                        a.click();
                        URL.revokeObjectURL(url);
                        notify('Exported Typed TypeScript SDK (.ts)', 'success');
                      } catch (err) {
                        notify((err as Error).message, 'error');
                      }
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-400" />
                    Export Typed SDK (.ts)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setShowExportMenu(false);
                      try {
                        const { code } = await api.exportBackendStub(folderPath, collection.id);
                        const blob = new Blob([code], { type: 'text/javascript' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${collection.name.replace(/[^a-z0-9-_]+/gi, '_') || 'stub'}.server.mjs`;
                        a.click();
                        URL.revokeObjectURL(url);
                        notify('Exported runnable Node.js Stub Server (.mjs)', 'success');
                      } catch (err) {
                        notify((err as Error).message, 'error');
                      }
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" />
                    Export Node Stub (.mjs)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      const content = collectionToHttpFile(collection);
                      const blob = new Blob([content], { type: 'text/plain' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${collection.name.replace(/[^a-z0-9-_]+/gi, '_') || 'collection'}.http`;
                      a.click();
                      URL.revokeObjectURL(url);
                      notify('Exported VS Code / JetBrains .http file', 'success');
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                  >
                    <Download className="h-3.5 w-3.5 text-amber-400" />
                    Export .http File
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setShowExportMenu(false);
                      try {
                        const { openapi } = await api.exportOpenApi(folderPath, collection.id);
                        const blob = new Blob([JSON.stringify(openapi, null, 2)], {
                          type: 'application/json',
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${collection.name.replace(/[^a-z0-9-_]+/gi, '_') || 'collection'}.openapi.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                        notify('Exported OpenAPI 3.0.3 JSON', 'success');
                      } catch (err) {
                        notify((err as Error).message, 'error');
                      }
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                  >
                    <Download className="h-3.5 w-3.5 text-indigo-400" />
                    Export OpenAPI 3.0.3
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveClick}
            disabled={saving || !isDirty}
            title="Save collection (Ctrl+S)"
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
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex border-b border-zinc-800 px-5 text-xs">
        {(
          [
            ['overview', 'Overview'],
            ['headers', `Headers (${collection.headers?.length ?? 0})`],
            ['auth', 'Authorization'],
            ['variables', `Environments & Vars (${(collection.environments?.length ?? 0)})`],
            ['scripts', 'Scripts'],
            ['mock', `Mock Server (${collection.mockRoutes?.length ?? 0})`],
            ['docs', 'API Docs'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`border-b-2 px-3 py-2.5 font-medium transition ${
              tab === key
                ? 'border-indigo-500 text-zinc-100'
                : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-5 text-xs">
        {tab === 'overview' && (
          <div className="flex w-full flex-col gap-4">
            <div>
              <label className="mb-1.5 block font-medium text-zinc-300">
                Collection Title
              </label>
              <input
                type="text"
                value={collection.name}
                onChange={(e) => onChange({ ...collection, name: e.target.value })}
                placeholder="Collection Name"
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium text-zinc-300">
                  Import Source (for non-destructive Fetch)
                </span>
                {collection.importSource?.lastSyncedAt && (
                  <span className="font-mono text-[10px] text-zinc-500">
                    Last synced: {new Date(collection.importSource.lastSyncedAt).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Import source type"
                  value={collection.importSource?.kind ?? 'url'}
                  onChange={(e) =>
                    onChange({
                      ...collection,
                      importSource: {
                        kind: e.target.value as 'url' | 'file',
                        location: collection.importSource?.location ?? '',
                        format: collection.importSource?.format ?? 'openapi',
                      },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <option value="url">Endpoint / Spec URL</option>
                  <option value="file">Local File Path</option>
                </select>
                <input
                  type="text"
                  value={collection.importSource?.location ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...collection,
                      importSource: {
                        kind: collection.importSource?.kind ?? 'url',
                        location: e.target.value,
                        format: collection.importSource?.format,
                        lastSyncedAt: collection.importSource?.lastSyncedAt,
                      },
                    })
                  }
                  placeholder={
                    collection.importSource?.kind === 'file'
                      ? 'C:\\specs\\openapi.json'
                      : 'https://petstore3.swagger.io/api/v3/openapi.json'
                  }
                  className="min-w-[220px] flex-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-zinc-300">
                Description / Documentation
              </label>
              <textarea
                rows={6}
                value={collection.description ?? ''}
                onChange={(e) =>
                  onChange({ ...collection, description: e.target.value })
                }
                placeholder="Describe this collection, base URL conventions, auth flow, or usage notes..."
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-3 text-xs leading-relaxed text-zinc-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3">
              <div>
                <div className="text-[11px] text-zinc-500">Shared Auth</div>
                <div className="mt-0.5 font-mono text-xs text-zinc-200">
                  {auth.type === 'none' ? 'Inherit Project' : auth.type.toUpperCase()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Shared Headers</div>
                <div className="mt-0.5 font-mono text-xs text-zinc-200">
                  {collection.headers?.filter((h) => h.enabled).length ?? 0} active
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Scripts</div>
                <div className="mt-0.5 font-mono text-xs text-zinc-200">
                  {[
                    collection.preRequestScript?.trim() ? 'Pre' : null,
                    collection.postResponseScript?.trim() ? 'Post' : null,
                  ]
                    .filter(Boolean)
                    .join(' + ') || 'None'}
                </div>
              </div>
            </div>

            {/* One-Click Local Mock Server */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
              <div className="flex items-center gap-3">
                <Radio
                  className={`h-4 w-4 ${
                    mockStatus?.running && mockStatus.collectionName === collection.name
                      ? 'text-emerald-400'
                      : 'text-zinc-500'
                  }`}
                />
                <div>
                  <div className="font-semibold text-zinc-200">
                    Local Mock Server (Saved Examples)
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {mockStatus?.running && mockStatus.collectionName === collection.name ? (
                      <>
                        Serving {mockStatus.routeCount} routes on{' '}
                        <span className="font-mono text-emerald-300">
                          {mockStatus.url}
                        </span>
                      </>
                    ) : (
                      'Serve saved request examples locally for frontend development.'
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={mockPort}
                  onChange={(e) => setMockPort(Number(e.target.value) || 4311)}
                  disabled={Boolean(mockStatus?.running)}
                  className="w-20 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-zinc-200 disabled:opacity-50"
                />
                {mockStatus?.running && mockStatus.collectionName === collection.name ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const s = await api.stopMock();
                      setMockStatus(s);
                      notify('Mock server stopped', 'info');
                    }}
                    className="inline-flex items-center gap-1 rounded bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-500"
                  >
                    <Square className="h-3 w-3 fill-current" /> Stop Mock
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      const s = await api.startMock(folderPath, collection.id, mockPort);
                      setMockStatus(s);
                      notify(`Mock server started on ${s.url ?? `port ${mockPort}`}`, 'success');
                    }}
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
                  >
                    <Play className="h-3 w-3 fill-current" /> Start Mock
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'headers' && (
          <div className="w-full">
            <p className="mb-3 text-zinc-400">
              Shared headers are automatically attached to every request in this collection
              unless overridden on the request itself.
            </p>
            <KeyValueEditor
              items={collection.headers ?? []}
              onChange={(headers) => onChange({ ...collection, headers })}
              keyPlaceholder="Header Name (e.g. X-Client-Version)"
              valuePlaceholder="Value"
              showDescription
            />
          </div>
        )}

        {tab === 'auth' && (
          <div className="flex w-full flex-col gap-4">
            <p className="text-zinc-400">
              Requests set to <span className="text-zinc-200">Inherit Auth</span> will use
              this collection&apos;s authorization configuration.
            </p>
            <div className="flex items-center gap-3">
              <label className="w-28 text-zinc-400">Auth Type</label>
              <select
                value={auth.type}
                onChange={(e) =>
                  onChange({
                    ...collection,
                    auth: { ...auth, type: e.target.value as AuthConfig['type'] },
                  })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-indigo-500"
              >
                <option value="none">No Auth (Inherit Project)</option>
                <option value="bearer">Bearer Token</option>
                <option value="basic">Basic Auth</option>
                <option value="apikey">API Key</option>
              </select>
            </div>
            {auth.type === 'bearer' && (
              <div className="flex items-center gap-3">
                <label className="w-28 text-zinc-400">Token</label>
                <input
                  type="text"
                  value={auth.bearerToken ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...collection,
                      auth: { ...auth, bearerToken: e.target.value },
                    })
                  }
                  placeholder="{{API_TOKEN}}"
                  className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
                />
              </div>
            )}
            {auth.type === 'basic' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={auth.basicUsername ?? ''}
                  placeholder="Username"
                  onChange={(e) =>
                    onChange({
                      ...collection,
                      auth: { ...auth, basicUsername: e.target.value },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
                />
                <input
                  type="password"
                  value={auth.basicPassword ?? ''}
                  placeholder="Password"
                  onChange={(e) =>
                    onChange({
                      ...collection,
                      auth: { ...auth, basicPassword: e.target.value },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
                />
              </div>
            )}
            {auth.type === 'apikey' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={auth.apiKeyName ?? ''}
                  placeholder="Header Name (e.g. X-API-Key)"
                  onChange={(e) =>
                    onChange({
                      ...collection,
                      auth: { ...auth, apiKeyName: e.target.value },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  value={auth.apiKeyValue ?? ''}
                  placeholder="API Key Value"
                  onChange={(e) =>
                    onChange({
                      ...collection,
                      auth: { ...auth, apiKeyValue: e.target.value },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
                />
              </div>
            )}
          </div>
        )}

        {tab === 'variables' && (
          <div className="flex w-full flex-col gap-5">
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-zinc-200">
                    Collection-Specific Environments
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Create Dev/Staging/Prod environments scoped strictly to {collection.name}.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={collection.activeEnvironmentId ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...collection,
                        activeEnvironmentId: e.target.value || null,
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-200"
                  >
                    <option value="">No Active Collection Env</option>
                    {(collection.environments ?? []).map((env) => (
                      <option key={env.id} value={env.id}>
                        {env.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const list = collection.environments ?? [];
                      // Clone all unique variable keys from existing envs with empty values
                      const seenKeys = new Set<string>();
                      const clonedVars: KeyValuePair[] = [];
                      for (const existingEnv of list) {
                        for (const v of existingEnv.variables ?? []) {
                          const k = v.key.trim();
                          if (!k || seenKeys.has(k)) continue;
                          seenKeys.add(k);
                          clonedVars.push({
                            id: crypto.randomUUID(),
                            key: k,
                            value: '',
                            enabled: true,
                            secret: v.secret,
                            description: v.description,
                          });
                        }
                      }
                      const env = {
                        id: crypto.randomUUID(),
                        name: `Env ${list.length + 1}`,
                        variables: clonedVars,
                      };
                      onChange({
                        ...collection,
                        environments: [...list, env],
                        activeEnvironmentId: env.id,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-3 w-3" /> New Env
                  </button>
                </div>
              </div>

              {(() => {
                const colEnvs = collection.environments ?? [];
                const activeColEnv =
                  colEnvs.find((e) => e.id === collection.activeEnvironmentId) ?? colEnvs[0];
                if (!activeColEnv) return null;
                return (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={activeColEnv.name}
                        onChange={(e) =>
                          onChange({
                            ...collection,
                            environments: colEnvs.map((x) =>
                              x.id === activeColEnv.id ? { ...x, name: e.target.value } : x
                            ),
                          })
                        }
                        className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-medium text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...collection,
                            environments: colEnvs.filter((x) => x.id !== activeColEnv.id),
                            activeEnvironmentId:
                              collection.activeEnvironmentId === activeColEnv.id
                                ? null
                                : collection.activeEnvironmentId,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3 w-3" /> Delete Env
                      </button>
                    </div>
                    <KeyValueEditor
                      items={activeColEnv.variables}
                      onChange={(variables) =>
                        onChange({
                          ...collection,
                          environments: colEnvs.map((x) =>
                            x.id === activeColEnv.id ? { ...x, variables } : x
                          ),
                        })
                      }
                      keyPlaceholder="Env Variable"
                      valuePlaceholder="Value"
                      showSecretToggle
                    />
                  </div>
                );
              })()}
            </div>

            <div>
              <p className="mb-2 text-zinc-400">
                Collection shared variables are available via{' '}
                <code className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-200">
                  {'{{VAR_NAME}}'}
                </code>{' '}
                across all requests in this collection.
              </p>
              <KeyValueEditor
                items={collection.variables}
                onChange={(variables) => onChange({ ...collection, variables })}
                keyPlaceholder="Collection Variable"
                valuePlaceholder="Value"
                showSecretToggle
              />
            </div>
          </div>
        )}

        {tab === 'scripts' && (
          <div className="flex w-full flex-col gap-5">
            <ScriptEditorPanel
              phase="pre"
              title="Pre-Request Script"
              description="Runs before every request in this collection"
              value={collection.preRequestScript ?? ''}
              onChange={(preRequestScript) =>
                onChange({ ...collection, preRequestScript })
              }
              tabSize={tabSize}
              showLineNumbers={showLineNumbers}
              autoClosePairs={autoClosePairs}
            />
            <ScriptEditorPanel
              phase="post"
              title="Post-Response Script"
              description="Runs after every request in this collection"
              value={collection.postResponseScript ?? ''}
              onChange={(postResponseScript) =>
                onChange({ ...collection, postResponseScript })
              }
              tabSize={tabSize}
              showLineNumbers={showLineNumbers}
              autoClosePairs={autoClosePairs}
            />
          </div>
        )}

        {tab === 'mock' && (
          <div className="flex w-full flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
              <div>
                <div className="font-semibold text-zinc-200">
                  Custom Mock Routes &amp; JS Validation
                </div>
                <div className="text-[11px] text-zinc-400">
                  Configure HTTP method, path params (e.g. <code>/users/:id</code>), required query/path params,
                  response body, and custom JavaScript validation (<code>assert()</code> / <code>reject()</code>).
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextRoute: MockRouteConfig = {
                    id: crypto.randomUUID(),
                    enabled: true,
                    name: 'New Mock Route',
                    method: 'GET',
                    path: '/api/items/:id',
                    status: 200,
                    delayMs: 0,
                    headers: [
                      {
                        id: crypto.randomUUID(),
                        key: 'Content-Type',
                        value: 'application/json',
                        enabled: true,
                      },
                    ],
                    requiredParams: [],
                    requiredQuery: [],
                    responseBody: '{\n  "ok": true,\n  "id": "{{params.id}}"\n}',
                    validationScript:
                      '// Available: req { method, path, params, query, headers, body }, res, assert(cond, msg), reject(status, msg)\nassert(req.params.id, "id param is required");',
                  };
                  onChange({
                    ...collection,
                    mockRoutes: [...(collection.mockRoutes ?? []), nextRoute],
                  });
                }}
                className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
              >
                <Plus className="h-3.5 w-3.5" /> Add Mock Route
              </button>
            </div>

            {(collection.mockRoutes ?? []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
                No custom mock routes configured. Saved request examples still work automatically, or click
                &ldquo;Add Mock Route&rdquo; to define custom routes with JS validation.
              </div>
            ) : (
              (collection.mockRoutes ?? []).map((route, idx) => {
                const updateRoute = (patch: Partial<MockRouteConfig>) => {
                  onChange({
                    ...collection,
                    mockRoutes: (collection.mockRoutes ?? []).map((r) =>
                      r.id === route.id ? { ...r, ...patch } : r
                    ),
                  });
                };
                return (
                  <div
                    key={route.id}
                    className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <ToggleSwitch
                        checked={route.enabled}
                        ariaLabel="Enable route"
                        onChange={(enabled) => updateRoute({ enabled })}
                      />
                      <span className="font-mono text-[11px] text-zinc-500">#{idx + 1}</span>
                      <HttpMethodSelect
                        value={route.method}
                        includeWildcard
                        onChange={(method) => updateRoute({ method })}
                      />
                      <input
                        type="text"
                        value={route.path}
                        onChange={(e) => updateRoute({ path: e.target.value })}
                        placeholder="/api/users/:id"
                        className="min-w-48 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-zinc-100 outline-none focus:border-indigo-500"
                      />
                      <div className="flex items-center gap-1.5">
                        <span className="text-zinc-500">Status</span>
                        <input
                          type="number"
                          value={route.status}
                          onChange={(e) =>
                            updateRoute({ status: Number(e.target.value) || 200 })
                          }
                          className="w-16 rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono text-zinc-100"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-zinc-500">Delay(ms)</span>
                        <input
                          type="number"
                          min={0}
                          value={route.delayMs ?? 0}
                          onChange={(e) =>
                            updateRoute({ delayMs: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-16 rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono text-zinc-100"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...collection,
                            mockRoutes: (collection.mockRoutes ?? []).filter(
                              (r) => r.id !== route.id
                            ),
                          })
                        }
                        className="rounded p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400"
                        title="Delete mock route"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[11px] font-medium text-zinc-400">
                          Required Path Params (optional exact match or non-empty)
                        </div>
                        <KeyValueEditor
                          items={route.requiredParams ?? []}
                          onChange={(requiredParams) => updateRoute({ requiredParams })}
                          keyPlaceholder="Param name"
                          valuePlaceholder="Expected value (blank = any)"
                        />
                      </div>
                      <div>
                        <div className="mb-1 text-[11px] font-medium text-zinc-400">
                          Required Query Params (optional exact match or non-empty)
                        </div>
                        <KeyValueEditor
                          items={route.requiredQuery ?? []}
                          onChange={(requiredQuery) => updateRoute({ requiredQuery })}
                          keyPlaceholder="Query key"
                          valuePlaceholder="Expected value (blank = any)"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 text-[11px] font-medium text-zinc-400">
                        Response Headers
                      </div>
                      <KeyValueEditor
                        items={route.headers}
                        onChange={(headers) => updateRoute({ headers })}
                        keyPlaceholder="Header"
                        valuePlaceholder="Value"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[11px] font-medium text-zinc-400">
                          Response Body (supports <code>{'{{params.x}}'}</code>, <code>{'{{query.x}}'}</code>, <code>{'{{body.x}}'}</code>)
                        </div>
                        <CodeEditor
                          rows={6}
                          value={route.responseBody}
                          onChange={(responseBody) => updateRoute({ responseBody })}
                          tabSize={tabSize}
                          showLineNumbers={showLineNumbers}
                          autoClosePairs={autoClosePairs}
                          className="text-emerald-200"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-medium text-zinc-400">
                          <span className="inline-flex items-center gap-1.5">
                            JS Request Validation Script
                            <InfoHint
                              title="Mock Validation & Scenarios"
                              description={
                                'Use assert(cond, msg) to return 400 when false.\nUse reject(status, msg) to return 401/403/404/422/500.\nMutate res.status, res.headers, or res.body for dynamic responses.'
                              }
                              example={
                                'assert(req.body?.email, "email required");\nif (req.params.id === "999") reject(404, "Not found");'
                              }
                            />
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {MOCK_VALIDATION_SNIPPETS.map((s) => (
                              <button
                                key={s.label}
                                type="button"
                                onClick={() =>
                                  updateRoute({
                                    validationScript: route.validationScript?.trim()
                                      ? `${route.validationScript.trimEnd()}\n${s.code}`
                                      : s.code,
                                  })
                                }
                                className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:border-indigo-500/40 hover:bg-zinc-800"
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <CodeEditor
                          rows={6}
                          value={route.validationScript ?? ''}
                          onChange={(validationScript) => updateRoute({ validationScript })}
                          tabSize={tabSize}
                          showLineNumbers={showLineNumbers}
                          autoClosePairs={autoClosePairs}
                          className="text-amber-200"
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'docs' && (
          <div className="flex w-full flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-sky-400" />
                <div>
                  <div className="font-semibold text-zinc-200">
                    Generated API Documentation
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Auto-generated from {collection.name} endpoints, parameters, headers, and saved examples.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const md = buildCollectionDocsMarkdown(collection);
                    const blob = new Blob([md], { type: 'text/markdown' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${collection.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-docs.md`;
                    a.click();
                    URL.revokeObjectURL(url);
                    notify('Exported Markdown API docs', 'success');
                  }}
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-zinc-200 hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" /> Export Markdown
                </button>
              </div>
            </div>

            {collectAllRequests(collection).map(({ group, req }) => (
              <div
                key={req.id}
                className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HttpMethodBadge method={req.method} />
                    <span className="text-sm font-semibold text-zinc-100">{req.name}</span>
                  </div>
                  <span className="text-[11px] text-zinc-500">{group}</span>
                </div>
                <div className="rounded bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-zinc-300">
                  {req.url || '(no URL)'}
                </div>
                {(req.params ?? []).filter((p) => p.enabled && p.key).length > 0 && (
                  <div className="text-[11px] text-zinc-400">
                    <span className="font-medium text-zinc-300">Query Params: </span>
                    {(req.params ?? [])
                      .filter((p) => p.enabled && p.key)
                      .map((p) => `${p.key}=${p.value}`)
                      .join(', ')}
                  </div>
                )}
                {req.body.mode !== 'none' && req.body.raw && (
                  <pre className="max-h-40 overflow-auto rounded bg-zinc-950 p-2 font-mono text-[11px] text-emerald-200">
                    {req.body.raw}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
