import { Download, FileCode2, Play, Plus, Radio, Save, Square, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  Collection,
  CollectionFolder,
  HttpRequestItem,
  MockRouteConfig,
  ProjectData,
  StatefulMockResource,
} from '../../../shared/types';
import { api } from '../../api';
import { CodeEditor } from '../../components/CodeEditor';
import { KeyValueEditor } from '../../components/KeyValueEditor';
import { ResizableSplit } from '../../components/ResizableSplit';
import { HttpMethodSelect } from '../../components/shared/HttpMethod';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { InfoHint, MOCK_VALIDATION_SNIPPETS } from '../../components/shared/InfoHint';
import { ToggleSwitch } from '../../components/shared/ToggleSwitch';
import { useToast } from '../../components/ToastProvider';
import { useRealtimeEvent } from '../../realtime';

function flattenRequests(col: Collection): HttpRequestItem[] {
  const out: HttpRequestItem[] = [...col.requests];
  const walk = (folders: CollectionFolder[]) => {
    for (const f of folders) {
      out.push(...f.requests);
      walk(f.folders);
    }
  };
  walk(col.folders);
  return out;
}

function extractRoutePath(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/^\{\{[^}]+\}\}/, '');
  if (!cleaned) return '/';
  try {
    if (/^https?:\/\//i.test(cleaned)) {
      const u = new URL(cleaned);
      return u.pathname || '/';
    }
  } catch {
    // ignore URL parse error for templated URLs
  }
  const withoutQuery = cleaned.split('?')[0] || '/';
  return withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
}

export function MockPage({
  project,
  onSaveCollection,
}: {
  project: ProjectData;
  onSaveCollection: (updated: Collection) => Promise<void>;
}) {
  const [collectionId, setCollectionId] = useState(project.collections[0]?.id ?? '');
  const sourceCol = project.collections.find((c) => c.id === collectionId) ?? null;
  const [draft, setDraft] = useState<Collection | null>(() =>
    sourceCol ? structuredClone(sourceCol) : null
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [port, setPort] = useState(4311);
  const [mockStatus, setMockStatus] = useState<{
    running: boolean;
    port: number;
    url: string;
    collectionName: string;
    routeCount: number;
  } | null>(null);
  const [mockHits, setMockHits] = useState<
    Array<{ id: string; timestamp: string; summary: string; level: string }>
  >([]);
  const [showOpenApiModal, setShowOpenApiModal] = useState(false);
  const [openApiUrl, setOpenApiUrl] = useState('');
  const [openApiText, setOpenApiText] = useState('');
  const [generatingOpenApi, setGeneratingOpenApi] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    const found = project.collections.find((c) => c.id === collectionId) ?? null;
    setDraft(found ? structuredClone(found) : null);
    setDirty(false);
  }, [collectionId, project.collections]);

  useEffect(() => {
    void api.getMockStatus().then(setMockStatus).catch(() => {});
    void api
      .getConsoleLogs()
      .then((res) => {
        const hits = res.logs
          .filter((l) => l.summary.startsWith('Mock '))
          .slice(-50)
          .reverse()
          .map((l) => ({
            id: l.id,
            timestamp: l.timestamp,
            summary: l.summary,
            level: l.level,
          }));
        setMockHits(hits);
      })
      .catch(() => {});
  }, []);

  useRealtimeEvent('console', (ev) => {
    if (ev.entry.summary.startsWith('Mock ')) {
      setMockHits((prev) => [
        {
          id: ev.entry.id,
          timestamp: ev.entry.timestamp,
          summary: ev.entry.summary,
          level: ev.entry.level,
        },
        ...prev.slice(0, 49),
      ]);
    }
  });

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await onSaveCollection(draft);
      setDirty(false);
      notify(`Saved mock routes for "${draft.name}"`, 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleStart = async () => {
    if (!draft) return;
    if (dirty) {
      await onSaveCollection(draft);
      setDirty(false);
    }
    const status = await api.startMock(project.folderPath, draft.id, port);
    setMockStatus(status);
    notify(`Mock server started on ${status.url}`, 'success');
  };

  const handleStop = async () => {
    const status = await api.stopMock();
    setMockStatus(status);
    notify('Mock server stopped', 'info');
  };

  const addRoute = () => {
    if (!draft) return;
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
    setDraft({
      ...draft,
      mockRoutes: [...(draft.mockRoutes ?? []), nextRoute],
    });
    setDirty(true);
  };

  const importCollectionRoutes = () => {
    if (!draft) return;
    const existing = draft.mockRoutes ?? [];
    const existingKeys = new Set(
      existing.map((r) => `${r.method.toUpperCase()} ${r.path}`)
    );
    const reqs = flattenRequests(draft);
    const added: MockRouteConfig[] = [];

    for (const req of reqs) {
      const path = extractRoutePath(req.url);
      const key = `${req.method.toUpperCase()} ${path}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);

      const ex = req.examples?.[0];
      added.push({
        id: crypto.randomUUID(),
        enabled: true,
        name: req.name,
        method: req.method,
        path,
        status: ex?.status ?? 200,
        delayMs: 0,
        headers:
          ex?.headers && Object.keys(ex.headers).length > 0
            ? Object.entries(ex.headers).map(([key, value]) => ({
                id: crypto.randomUUID(),
                key,
                value,
                enabled: true,
              }))
            : [
                {
                  id: crypto.randomUUID(),
                  key: 'Content-Type',
                  value: 'application/json',
                  enabled: true,
                },
              ],
        requiredParams: [],
        requiredQuery: (req.params ?? [])
          .filter((p) => p.enabled && p.key.trim())
          .map((p) => ({
            id: crypto.randomUUID(),
            key: p.key.trim(),
            value: p.value,
            enabled: true,
          })),
        responseBody:
          ex?.body || `{\n  "ok": true,\n  "endpoint": "${req.name}"\n}`,
        validationScript: '',
      });
    }

    if (added.length === 0) {
      notify(
        reqs.length === 0
          ? 'No requests found in this collection.'
          : 'All collection routes are already imported.',
        'info'
      );
      return;
    }

    setDraft({
      ...draft,
      mockRoutes: [...existing, ...added],
    });
    setDirty(true);
    notify(`Imported ${added.length} route(s) from "${draft.name}"`, 'success');
  };

  return (
    <div className="flex h-full w-full flex-1 flex-col overflow-hidden bg-zinc-950 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Radio className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-zinc-100">
                Local Mock Server &amp; JS Validation
              </h1>
              {mockStatus?.running && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  Serving {mockStatus.routeCount} routes on {mockStatus.url}
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-500">
              Configure mock endpoints by HTTP method, path params, query params, response body, delay, and JS validation scripts.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
            className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 outline-none focus:border-indigo-500"
          >
            {project.collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={port}
            onChange={(e) => setPort(Number(e.target.value) || 4311)}
            disabled={Boolean(mockStatus?.running)}
            className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-zinc-100 disabled:opacity-50"
            title="Mock Server Port"
          />
          {draft && (
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty || saving}
              className={`inline-flex items-center gap-1 rounded px-3 py-1.5 font-medium ${
                dirty
                  ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-500'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : dirty ? 'Save Routes' : 'Saved'}
            </button>
          )}
          {mockStatus?.running ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 rounded bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop Mock
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStart}
              disabled={!draft}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Start Mock
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <ResizableSplit
        storageKey="lp-split-mock"
        defaultRatio={72}
        minLeftPct={45}
        maxLeftPct={85}
        left={
          <div className="h-full flex-1 overflow-y-auto p-5">
          {!draft ? (
            <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
              Create a collection first to configure mock routes.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="text-zinc-400">
                  Routes for <span className="font-semibold text-zinc-200">{draft.name}</span> (
                  {draft.mockRoutes?.length ?? 0} custom routes + saved request examples)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOpenApiModal(true)}
                    className="inline-flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 font-medium text-indigo-300 hover:bg-indigo-500/20"
                    title="Auto-generate mock routes & stateful CRUD resources from an OpenAPI/Swagger spec"
                  >
                    <FileCode2 className="h-3.5 w-3.5" /> Generate from OpenAPI
                  </button>
                  <button
                    type="button"
                    onClick={importCollectionRoutes}
                    className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-medium text-zinc-200 hover:bg-zinc-800"
                    title="Populate editable mock routes from this collection's requests"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" /> Import Collection Routes
                  </button>
                  <button
                    type="button"
                    onClick={addRoute}
                    className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Mock Route
                  </button>
                </div>
              </div>

              {(draft.mockRoutes ?? []).length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
                  <p>
                    No custom mock routes yet. Import routes from &ldquo;{draft.name}&rdquo; or
                    click &ldquo;Add Mock Route&rdquo; to define endpoints with method, path/query
                    params, response body, and JS validation.
                  </p>
                  <button
                    type="button"
                    onClick={importCollectionRoutes}
                    className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <Download className="h-3.5 w-3.5" /> Import Routes from &ldquo;{draft.name}&rdquo; (
                    {flattenRequests(draft).length} request(s))
                  </button>
                </div>
              ) : (
                (draft.mockRoutes ?? []).map((route, idx) => {
                  const updateRoute = (patch: Partial<MockRouteConfig>) => {
                    setDraft({
                      ...draft,
                      mockRoutes: (draft.mockRoutes ?? []).map((r) =>
                        r.id === route.id ? { ...r, ...patch } : r
                      ),
                    });
                    setDirty(true);
                  };
                  return (
                    <div
                      key={route.id}
                      className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <ToggleSwitch
                          checked={route.enabled}
                          ariaLabel="Enable mock route"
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
                          <StatusBadge status={route.status} />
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
                              updateRoute({
                                delayMs: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 font-mono text-zinc-100"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDraft({
                              ...draft,
                              mockRoutes: (draft.mockRoutes ?? []).filter(
                                (r) => r.id !== route.id
                              ),
                            });
                            setDirty(true);
                          }}
                          className="rounded p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        <div>
                          <div className="mb-1 text-[11px] font-medium text-zinc-400">
                            Required Path Params
                          </div>
                          <KeyValueEditor
                            items={route.requiredParams ?? []}
                            onChange={(requiredParams) => updateRoute({ requiredParams })}
                            keyPlaceholder="Param name"
                            valuePlaceholder="Expected value (or blank)"
                          />
                        </div>
                        <div>
                          <div className="mb-1 text-[11px] font-medium text-zinc-400">
                            Required Query Params
                          </div>
                          <KeyValueEditor
                            items={route.requiredQuery ?? []}
                            onChange={(requiredQuery) => updateRoute({ requiredQuery })}
                            keyPlaceholder="Query key"
                            valuePlaceholder="Expected value (or blank)"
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

                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        <div>
                          <div className="mb-1 text-[11px] font-medium text-zinc-400">
                            Response Body (supports <code>{'{{params.x}}'}</code>, <code>{'{{query.x}}'}</code>, <code>{'{{body.x}}'}</code>)
                          </div>
                          <CodeEditor
                            rows={6}
                            language="json"
                            value={route.responseBody}
                            onChange={(responseBody) => updateRoute({ responseBody })}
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
                            onChange={(validationScript) =>
                              updateRoute({ validationScript })
                            }
                            className="text-amber-200"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {/* Stateful In-Memory CRUD Resources */}
              <div className="mt-4 rounded-lg border border-zinc-800 bg-zinc-900/20 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-zinc-100">
                      Stateful In-Memory CRUD Resources ({draft.statefulResources?.length ?? 0})
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      Automatically serves GET (list/filter/:id), POST, PUT/PATCH, and DELETE in memory.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch('/api/mock/reset-state', { method: 'POST' });
                          const data = (await res.json()) as { count: number };
                          notify(`Reset ${data.count} stateful resource(s) to seed`, 'success');
                        } catch {
                          notify('Failed to reset state', 'error');
                        }
                      }}
                      className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                    >
                      Reset Seed State
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextRes: StatefulMockResource = {
                          id: crypto.randomUUID(),
                          enabled: true,
                          name: 'Users Resource',
                          basePath: '/api/users',
                          idField: 'id',
                          seedJson: JSON.stringify(
                            [
                              { id: '1', name: 'Alice', role: 'admin' },
                              { id: '2', name: 'Bob', role: 'member' },
                            ],
                            null,
                            2
                          ),
                        };
                        setDraft({
                          ...draft,
                          statefulResources: [...(draft.statefulResources ?? []), nextRes],
                        });
                        setDirty(true);
                      }}
                      className="flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add CRUD Resource
                    </button>
                  </div>
                </div>

                {(draft.statefulResources ?? []).length === 0 ? (
                  <p className="text-[11px] text-zinc-500">
                    No stateful resources yet. Click &ldquo;Add CRUD Resource&rdquo; to mock full REST endpoints offline.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(draft.statefulResources ?? []).map((sr) => {
                      const updateSr = (patch: Partial<StatefulMockResource>) => {
                        setDraft({
                          ...draft,
                          statefulResources: (draft.statefulResources ?? []).map((x) =>
                            x.id === sr.id ? { ...x, ...patch } : x
                          ),
                        });
                        setDirty(true);
                      };
                      return (
                        <div
                          key={sr.id}
                          className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 space-y-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <ToggleSwitch
                              checked={sr.enabled}
                              onChange={(enabled) => updateSr({ enabled })}
                              ariaLabel={`Enable ${sr.name}`}
                            />
                            <input
                              type="text"
                              value={sr.name}
                              onChange={(e) => updateSr({ name: e.target.value })}
                              placeholder="Resource Name"
                              className="w-40 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                            />
                            <input
                              type="text"
                              value={sr.basePath}
                              onChange={(e) => updateSr({ basePath: e.target.value })}
                              placeholder="/api/users"
                              className="flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-xs text-emerald-300"
                            />
                            <input
                              type="text"
                              value={sr.idField ?? 'id'}
                              onChange={(e) => updateSr({ idField: e.target.value })}
                              placeholder="id"
                              title="Primary ID field name"
                              className="w-20 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-300"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setDraft({
                                  ...draft,
                                  statefulResources: (draft.statefulResources ?? []).filter(
                                    (x) => x.id !== sr.id
                                  ),
                                });
                                setDirty(true);
                              }}
                              className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-rose-400"
                              title="Delete resource"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <CodeEditor
                            rows={4}
                            language="json"
                            value={sr.seedJson}
                            onChange={(seedJson) => updateSr({ seedJson })}
                            className="text-sky-300"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        }
        right={
          /* Live Mock Traffic Panel */
          <div className="flex h-full flex-col bg-zinc-900/20">
          <div className="border-b border-zinc-800 px-4 py-3 font-semibold text-zinc-200">
            Live Mock Traffic ({mockHits.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60 p-2">
            {mockHits.length === 0 ? (
              <div className="p-4 text-center text-zinc-500">
                Start the mock server and send requests to see live hits and validation errors here.
              </div>
            ) : (
              mockHits.map((hit) => (
                <div key={hit.id} className="px-2 py-2 font-mono text-[11px]">
                  <div className="text-[10px] text-zinc-500">
                    {new Date(hit.timestamp).toLocaleTimeString()}
                  </div>
                  <div
                    className={
                      hit.level === 'warn' ? 'text-amber-300' : 'text-emerald-300'
                    }
                  >
                    {hit.summary}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        }
      />

      {showOpenApiModal && draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                Generate Mock Routes & Stateful CRUD from OpenAPI
              </h3>
              <button
                type="button"
                onClick={() => setShowOpenApiModal(false)}
                className="text-xs text-zinc-400 hover:text-zinc-100"
              >
                Close
              </button>
            </div>
            <div className="flex flex-col gap-3 p-4 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  OpenAPI Spec URL (JSON or YAML)
                </label>
                <input
                  type="text"
                  value={openApiUrl}
                  onChange={(e) => setOpenApiUrl(e.target.value)}
                  placeholder="https://petstore3.swagger.io/api/v3/openapi.json"
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-zinc-100"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-zinc-400">
                    Or Paste / Load OpenAPI Spec
                  </label>
                  <label className="cursor-pointer text-[11px] text-indigo-400 hover:underline">
                    Load .json / .yaml file
                    <input
                      type="file"
                      accept=".json,.yaml,.yml"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) setOpenApiText(await f.text());
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={8}
                  value={openApiText}
                  onChange={(e) => setOpenApiText(e.target.value)}
                  placeholder="openapi: 3.0.0&#10;paths: ..."
                  className="w-full rounded border border-zinc-800 bg-zinc-900 p-2.5 font-mono text-[11px] text-zinc-100"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-4 py-3">
              <button
                type="button"
                onClick={() => setShowOpenApiModal(false)}
                className="rounded border border-zinc-800 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={generatingOpenApi || (!openApiUrl.trim() && !openApiText.trim())}
                onClick={async () => {
                  setGeneratingOpenApi(true);
                  try {
                    const res = await api.generateMocksFromOpenApi({
                      url: openApiUrl.trim() || undefined,
                      specText: openApiText.trim() || undefined,
                    });
                    setDraft({
                      ...draft,
                      mockRoutes: [...(draft.mockRoutes ?? []), ...res.mockRoutes],
                      statefulResources: [
                        ...(draft.statefulResources ?? []),
                        ...res.statefulResources,
                      ],
                    });
                    setDirty(true);
                    setShowOpenApiModal(false);
                    notify(
                      `Generated ${res.mockRoutes.length} mock routes & ${res.statefulResources.length} stateful CRUD resources`,
                      'success'
                    );
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : 'OpenAPI generation failed',
                      'error'
                    );
                  } finally {
                    setGeneratingOpenApi(false);
                  }
                }}
                className="rounded bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                {generatingOpenApi ? 'Generating...' : 'Generate Mocks'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
