import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  Import,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  Collection,
  CollectionFolder,
  HistoryEntry,
  HttpMethod,
  HttpRequestItem,
  ProjectData,
} from '../../shared/types';
import { CollapsibleSidePanel } from './shared/CollapsibleSidePanel';
import { useAppContextMenu } from './ContextMenuProvider';

export function methodColor(method: HttpMethod): string {
  switch (method) {
    case 'GET':
      return 'text-emerald-400';
    case 'POST':
      return 'text-amber-400';
    case 'PUT':
      return 'text-sky-400';
    case 'PATCH':
      return 'text-violet-400';
    case 'DELETE':
      return 'text-rose-400';
    default:
      return 'text-zinc-400';
  }
}

interface SidebarProps {
  project: ProjectData;
  history: HistoryEntry[];
  activeRequestId?: string;
  activeCollectionId?: string;
  activeFolderId?: string;
  onOpenProjectModal: () => void;
  onOpenEnvModal: () => void;
  onOpenImportModal: () => void;
  onSelectEnvironment: (envId: string | null) => void;
  onSelectCollectionEnvironment?: (collectionId: string, envId: string | null) => void;
  onCreateCollection: () => void;
  onEditCollection: (collectionId: string) => void;
  onEditFolder: (collectionId: string, folderId: string) => void;
  onMoveRequest: (
    requestId: string,
    fromCollectionId: string,
    toCollectionId: string,
    toFolderId?: string,
    beforeRequestId?: string
  ) => void;
  onRenameCollection: (collectionId: string) => void;
  onCreateFolder: (collectionId: string) => void;
  onRenameFolder: (collectionId: string, folderId: string) => void;
  onDeleteFolder: (collectionId: string, folderId: string) => void;
  onExportCollection: (collectionId: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onCreateRequest: (collectionId: string, folderId?: string) => void;
  onRenameRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDuplicateRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
  onSelectHistory: (entry: HistoryEntry) => void;
  onClearHistory: () => void;
  onBulkDelete: (selection: {
    collectionIds: string[];
    requests: Array<{ requestId: string; collectionId: string }>;
  }) => void;
  onBulkDuplicate: (selection: {
    collectionIds: string[];
    requests: Array<{ requestId: string; collectionId: string }>;
  }) => void;
  onBulkMoveRequests: (
    requests: Array<{ requestId: string; collectionId: string }>,
    toCollectionId: string,
    toFolderId?: string
  ) => void;
  onBulkExportCollections: (collectionIds: string[]) => void;
}

export function Sidebar({
  project,
  history,
  activeRequestId,
  activeCollectionId,
  activeFolderId,
  onOpenProjectModal,
  onOpenEnvModal,
  onOpenImportModal,
  onSelectEnvironment,
  onSelectCollectionEnvironment,
  onCreateCollection,
  onEditCollection,
  onEditFolder,
  onMoveRequest,
  onRenameCollection,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onExportCollection,
  onDeleteCollection,
  onCreateRequest,
  onRenameRequest,
  onDuplicateRequest,
  onDeleteRequest,
  onSelectRequest,
  onSelectHistory,
  onClearHistory,
  onBulkDelete,
  onBulkDuplicate,
  onBulkMoveRequests,
  onBulkExportCollections,
}: SidebarProps) {
  const [tab, setTab] = useState<'collections' | 'history'>('collections');
  const [filter, setFilter] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedCollections, setSelectedCollections] = useState<Set<string>>(new Set());
  const [selectedRequests, setSelectedRequests] = useState<Map<string, string>>(new Map());
  const [showMovePicker, setShowMovePicker] = useState(false);
  const [moveTargetColId, setMoveTargetColId] = useState('');
  const [moveTargetFolderId, setMoveTargetFolderId] = useState('');
  const { openCustomMenu } = useAppContextMenu();

  const showCheckboxes =
    selectionMode || selectedCollections.size > 0 || selectedRequests.size > 0;

  const collectFolderRequestIds = (folder: CollectionFolder): string[] => {
    const ids = folder.requests.map((r) => r.id);
    for (const sub of folder.folders) ids.push(...collectFolderRequestIds(sub));
    return ids;
  };

  const collectCollectionRequestIds = (col: Collection): string[] => {
    const ids = col.requests.map((r) => r.id);
    for (const f of col.folders) ids.push(...collectFolderRequestIds(f));
    return ids;
  };

  const toggleSelectCollection = (colId: string) => {
    const col = project.collections.find((c) => c.id === colId);
    const willSelect = !selectedCollections.has(colId);
    setSelectedCollections((prev) => {
      const next = new Set(prev);
      if (willSelect) next.add(colId);
      else next.delete(colId);
      return next;
    });
    if (col) {
      const reqIds = collectCollectionRequestIds(col);
      setSelectedRequests((prev) => {
        const next = new Map(prev);
        for (const rid of reqIds) {
          if (willSelect) next.set(rid, colId);
          else next.delete(rid);
        }
        return next;
      });
    }
  };

  const toggleSelectFolder = (folder: CollectionFolder, colId: string) => {
    const reqIds = collectFolderRequestIds(folder);
    if (reqIds.length === 0) return;
    setSelectedRequests((prev) => {
      const allSelected = reqIds.every((id) => prev.has(id));
      const next = new Map(prev);
      for (const rid of reqIds) {
        if (allSelected) next.delete(rid);
        else next.set(rid, colId);
      }
      return next;
    });
  };

  const toggleSelectRequest = (reqId: string, colId: string) => {
    setSelectedRequests((prev) => {
      const next = new Map(prev);
      if (next.has(reqId)) next.delete(reqId);
      else next.set(reqId, colId);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedCollections(new Set());
    setSelectedRequests(new Map());
    setShowMovePicker(false);
    setSelectionMode(false);
  };

  const selectAllVisible = () => {
    const nextCols = new Set<string>();
    const nextReqs = new Map<string, string>();
    const collectFolderReqs = (f: CollectionFolder, colId: string) => {
      for (const r of f.requests) nextReqs.set(r.id, colId);
      for (const sub of f.folders) collectFolderReqs(sub, colId);
    };
    for (const c of project.collections) {
      nextCols.add(c.id);
      for (const r of c.requests) nextReqs.set(r.id, c.id);
      for (const f of c.folders) collectFolderReqs(f, c.id);
    }
    setSelectedCollections(nextCols);
    setSelectedRequests(nextReqs);
  };

  const toggle = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  const isOpen = (id: string) => expanded[id] ?? true;

  const lowerFilter = filter.trim().toLowerCase();

  return (
    <CollapsibleSidePanel title="Workspace" widthClass="w-72">
      {/* Project Folder Switcher */}
      <div className="border-b border-zinc-800 p-2.5">
        <button
          type="button"
          onClick={onOpenProjectModal}
          className="flex w-full items-center justify-between rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-2 text-left hover:border-zinc-700 hover:bg-zinc-900"
          title={project.folderPath}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span className="truncate">{project.name}</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
              {project.folderPath}
            </div>
          </div>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
        </button>

        {/* Active Collection Environment Selector */}
        <div className="mt-2 flex items-center gap-1.5">
          <div className="flex flex-1 flex-col gap-1">
            {onSelectCollectionEnvironment &&
            project.collections.some((c) => (c.environments?.length ?? 0) > 0) ? (
              project.collections
                .filter((c) => (c.environments?.length ?? 0) > 0)
                .map((col) => (
                  <div key={col.id} className="relative">
                    <select
                      value={col.activeEnvironmentId ?? ''}
                      onChange={(e) =>
                        onSelectCollectionEnvironment(
                          col.id,
                          e.target.value ? e.target.value : null
                        )
                      }
                      className="w-full appearance-none rounded border border-zinc-800/80 bg-zinc-900/90 px-2 py-1 pr-6 text-[11px] text-amber-200 focus:border-amber-500 focus:outline-none"
                      title={`Active Environment for ${col.name}`}
                    >
                      <option value="" className="bg-zinc-900 text-zinc-200">
                        {col.name}: No Env
                      </option>
                      {(col.environments ?? []).map((ce) => (
                        <option key={ce.id} value={ce.id} className="bg-zinc-900 text-zinc-100">
                          {col.name} / {ce.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-1.5 top-1.5 h-3 w-3 text-zinc-500" />
                  </div>
                ))
            ) : (
              <button
                type="button"
                onClick={onOpenEnvModal}
                className="w-full rounded border border-zinc-800 bg-zinc-900/70 px-2 py-1 text-left text-[11px] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              >
                Manage Project Vars &amp; Collection Envs
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenEnvModal}
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
            title="Manage Project Variables & Collection Environments"
          >
            <Globe className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Sidebar Mode Tabs */}
      <div className="flex border-b border-zinc-800 text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab('collections')}
          className={`flex-1 py-2 text-center transition ${
            tab === 'collections'
              ? 'border-b-2 border-indigo-500 text-zinc-100'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          Collections ({project.collections.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`flex-1 py-2 text-center transition ${
            tab === 'history'
              ? 'border-b-2 border-indigo-500 text-zinc-100'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          History ({history.length})
        </button>
      </div>

      {tab === 'collections' ? (
        <>
          {/* Actions & Search */}
          <div className="flex flex-col gap-2 border-b border-zinc-800/80 p-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onCreateCollection}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-zinc-900 px-2 py-1.5 text-xs font-medium text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800"
              >
                <FolderPlus className="h-3.5 w-3.5 text-indigo-400" />
                New Collection
              </button>
              <button
                type="button"
                onClick={onOpenImportModal}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-zinc-900 px-2 py-1.5 text-xs font-medium text-zinc-200 ring-1 ring-zinc-800 hover:bg-zinc-800"
              >
                <Import className="h-3.5 w-3.5 text-emerald-400" />
                Import
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter requests..."
                  className="w-full rounded border border-zinc-800 bg-zinc-900/60 py-1.5 pl-7 pr-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (showCheckboxes) clearSelection();
                  else setSelectionMode(true);
                }}
                title="Toggle Multi-Select (or Ctrl+Click items)"
                className={`rounded border p-1.5 transition ${
                  showCheckboxes
                    ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-300'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Tree */}
          <div className="flex-1 overflow-y-auto p-1.5">
            {project.collections.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-zinc-500">
                No collections yet. Create one or import Postman / Swagger / OpenAPI.
              </div>
            ) : (
              project.collections.map((col) => (
                <CollectionNode
                  key={col.id}
                  collection={col}
                  filter={lowerFilter}
                  activeRequestId={activeRequestId}
                  activeCollectionId={activeCollectionId}
                  activeFolderId={activeFolderId}
                  isOpen={isOpen}
                  toggle={toggle}
                  onCreateRequest={onCreateRequest}
                  onEditCollection={onEditCollection}
                  onEditFolder={onEditFolder}
                  onMoveRequest={onMoveRequest}
                  onRenameCollection={onRenameCollection}
                  onCreateFolder={onCreateFolder}
                  onRenameFolder={onRenameFolder}
                  onDeleteFolder={onDeleteFolder}
                  onExportCollection={onExportCollection}
                  onDeleteCollection={onDeleteCollection}
                  onRenameRequest={onRenameRequest}
                  onDuplicateRequest={onDuplicateRequest}
                  onDeleteRequest={onDeleteRequest}
                  onSelectRequest={onSelectRequest}
                  showCheckboxes={showCheckboxes}
                  selectedCollections={selectedCollections}
                  selectedRequests={selectedRequests}
                  onToggleSelectCollection={toggleSelectCollection}
                  onToggleSelectFolder={toggleSelectFolder}
                  onToggleSelectRequest={toggleSelectRequest}
                />
              ))
            )}
          </div>

          {showCheckboxes && (
            <div className="flex flex-col gap-2 border-t border-zinc-800 bg-zinc-900/90 p-2 text-[11px]">
              <div className="flex items-center justify-between text-zinc-300">
                <span className="font-medium">
                  {selectedCollections.size} col · {selectedRequests.size} req selected
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllVisible}
                    className="rounded px-1.5 py-0.5 text-indigo-300 hover:bg-zinc-800"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                    title="Clear selection"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {(selectedCollections.size > 0 || selectedRequests.size > 0) && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onBulkDuplicate({
                        collectionIds: Array.from(selectedCollections),
                        requests: Array.from(selectedRequests.entries()).map(
                          ([requestId, collectionId]) => ({ requestId, collectionId })
                        ),
                      });
                      clearSelection();
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
                    title="Duplicate selected items"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>

                  {selectedRequests.size > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoveTargetColId(project.collections[0]?.id ?? '');
                        setMoveTargetFolderId('');
                        setShowMovePicker((v) => !v);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-sky-300 hover:bg-zinc-800"
                      title="Move selected requests"
                    >
                      <FolderInput className="h-3 w-3" /> Move
                    </button>
                  )}

                  {selectedCollections.size > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onBulkExportCollections(Array.from(selectedCollections));
                        clearSelection();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-emerald-300 hover:bg-zinc-800"
                      title="Export selected collections"
                    >
                      <Download className="h-3 w-3" /> Export
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onBulkDelete({
                        collectionIds: Array.from(selectedCollections),
                        requests: Array.from(selectedRequests.entries()).map(
                          ([requestId, collectionId]) => ({ requestId, collectionId })
                        ),
                      });
                      clearSelection();
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-rose-300 hover:bg-rose-500/20"
                    title="Delete selected items"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              )}

              {showMovePicker && selectedRequests.size > 0 && (
                <div className="flex flex-col gap-1.5 rounded border border-zinc-800 bg-zinc-950 p-2">
                  <select
                    value={moveTargetColId}
                    onChange={(e) => {
                      setMoveTargetColId(e.target.value);
                      setMoveTargetFolderId('');
                    }}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                  >
                    {project.collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={moveTargetFolderId}
                    onChange={(e) => setMoveTargetFolderId(e.target.value)}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                  >
                    <option value="">Collection Root</option>
                    {(
                      project.collections.find((c) => c.id === moveTargetColId)?.folders ??
                      []
                    ).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!moveTargetColId) return;
                      onBulkMoveRequests(
                        Array.from(selectedRequests.entries()).map(
                          ([requestId, collectionId]) => ({ requestId, collectionId })
                        ),
                        moveTargetColId,
                        moveTargetFolderId || undefined
                      );
                      clearSelection();
                    }}
                    className="rounded bg-indigo-600 px-2 py-1 font-medium text-white hover:bg-indigo-500"
                  >
                    Move {selectedRequests.size} Request(s)
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 px-2 py-1.5">
            <input
              type="text"
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
              placeholder="Filter history..."
              className="flex-1 rounded border border-zinc-800 bg-zinc-900/60 px-2 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
            />
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="text-[11px] text-zinc-500 hover:text-rose-400"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-1.5">
            {history.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-zinc-500">
                <Clock className="mx-auto mb-2 h-5 w-5 text-zinc-700" />
                No history yet. Send a request to see it here.
              </div>
            ) : (
              history
                .filter((e) => {
                  const q = historyFilter.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    e.method.toLowerCase().includes(q) ||
                    (e.resolvedUrl || e.url).toLowerCase().includes(q) ||
                    String(e.status).includes(q)
                  );
                })
                .map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelectHistory(entry)}
                  onContextMenu={(e) =>
                    openCustomMenu(e, [
                      {
                        title: 'History Entry',
                        items: [
                          {
                            id: 'h-open',
                            label: 'Open in New Tab',
                            icon: Clock,
                            onClick: () => onSelectHistory(entry),
                          },
                          {
                            id: 'h-copy',
                            label: 'Copy URL',
                            icon: Copy,
                            onClick: () =>
                              navigator.clipboard.writeText(
                                entry.resolvedUrl || entry.url
                              ),
                          },
                          {
                            id: 'h-clear',
                            label: 'Clear All History',
                            icon: Trash2,
                            danger: true,
                            onClick: onClearHistory,
                          },
                        ],
                      },
                    ])
                  }
                  className="mb-0.5 flex w-full flex-col rounded px-2 py-1.5 text-left hover:bg-zinc-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[10px] font-bold ${methodColor(entry.method)}`}
                    >
                      {entry.method}
                    </span>
                    <span
                      className={`font-mono text-[10px] ${
                        entry.status >= 200 && entry.status < 300
                          ? 'text-emerald-400'
                          : entry.status >= 400 || entry.status === 0
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {entry.status || 'ERR'} · {entry.durationMs}ms
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-300">
                    {entry.resolvedUrl || entry.url}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </CollapsibleSidePanel>
  );
}

function CollectionNode({
  collection,
  filter,
  activeRequestId,
  activeCollectionId,
  activeFolderId,
  isOpen,
  toggle,
  onCreateRequest,
  onEditCollection,
  onEditFolder,
  onMoveRequest,
  onRenameCollection,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onExportCollection,
  onDeleteCollection,
  onRenameRequest,
  onDuplicateRequest,
  onDeleteRequest,
  onSelectRequest,
  showCheckboxes,
  selectedCollections,
  selectedRequests,
  onToggleSelectCollection,
  onToggleSelectFolder,
  onToggleSelectRequest,
}: {
  collection: Collection;
  filter: string;
  activeRequestId?: string;
  activeCollectionId?: string;
  activeFolderId?: string;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  onCreateRequest: (collectionId: string, folderId?: string) => void;
  onEditCollection: (collectionId: string) => void;
  onEditFolder: (collectionId: string, folderId: string) => void;
  onMoveRequest: (
    requestId: string,
    fromCollectionId: string,
    toCollectionId: string,
    toFolderId?: string,
    beforeRequestId?: string
  ) => void;
  onRenameCollection: (collectionId: string) => void;
  onCreateFolder: (collectionId: string) => void;
  onRenameFolder: (collectionId: string, folderId: string) => void;
  onDeleteFolder: (collectionId: string, folderId: string) => void;
  onExportCollection: (collectionId: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onRenameRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDuplicateRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
  showCheckboxes: boolean;
  selectedCollections: Set<string>;
  selectedRequests: Map<string, string>;
  onToggleSelectCollection: (collectionId: string) => void;
  onToggleSelectFolder: (folder: CollectionFolder, collectionId: string) => void;
  onToggleSelectRequest: (requestId: string, collectionId: string) => void;
}) {
  const open = isOpen(collection.id);
  const isCollectionActive = activeCollectionId === collection.id;
  const [dragOver, setDragOver] = useState(false);
  const { openCustomMenu } = useAppContextMenu();

  return (
    <div className="mb-1">
      <div
        onContextMenu={(e) =>
          openCustomMenu(e, [
            {
              title: `Collection: ${collection.name}`,
              items: [
                {
                  id: 'c-edit',
                  label: 'Collection Settings (Auth, Headers, Scripts)',
                  icon: SlidersHorizontal,
                  onClick: () => onEditCollection(collection.id),
                },
                {
                  id: 'c-add-req',
                  label: 'Add Request',
                  icon: Plus,
                  onClick: () => onCreateRequest(collection.id),
                },
                {
                  id: 'c-add-fld',
                  label: 'Add Folder',
                  icon: FolderPlus,
                  onClick: () => onCreateFolder(collection.id),
                },
                {
                  id: 'c-rename',
                  label: 'Rename Collection',
                  icon: Edit3,
                  onClick: () => onRenameCollection(collection.id),
                },
                {
                  id: 'c-export',
                  label: 'Export Collection JSON',
                  icon: Download,
                  onClick: () => onExportCollection(collection.id),
                },
                {
                  id: 'c-del',
                  label: 'Delete Collection',
                  icon: Trash2,
                  danger: true,
                  onClick: () => onDeleteCollection(collection.id),
                },
              ],
            },
          ])
        }
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          try {
            const raw = e.dataTransfer.getData('application/localpost-req');
            if (!raw) return;
            const { requestId, fromCollectionId } = JSON.parse(raw) as {
              requestId: string;
              fromCollectionId: string;
            };
            onMoveRequest(requestId, fromCollectionId, collection.id);
          } catch {
            // ignore
          }
        }}
        className={`group flex items-center justify-between rounded px-1.5 py-1 ${
          dragOver
            ? 'bg-emerald-500/15 ring-1 ring-emerald-500/50'
            : isCollectionActive
              ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-inset ring-indigo-500/40'
              : 'hover:bg-zinc-900'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          {showCheckboxes && (
            <input
              type="checkbox"
              checked={selectedCollections.has(collection.id)}
              onChange={() => onToggleSelectCollection(collection.id)}
              className="mr-1 h-3 w-3 shrink-0 accent-indigo-500"
            />
          )}
          <button
            type="button"
            onClick={() => toggle(collection.id)}
            className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            title={open ? 'Collapse collection' : 'Expand collection'}
          >
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey) {
                onToggleSelectCollection(collection.id);
              } else {
                onEditCollection(collection.id);
              }
            }}
            className={`min-w-0 flex-1 truncate text-left text-xs font-semibold ${
              isCollectionActive ? 'text-indigo-200' : 'text-zinc-200 hover:text-white'
            }`}
            title="Edit collection (Ctrl+Click to multi-select)"
          >
            {collection.name}
          </button>
        </div>
        <div className="hidden items-center gap-0.5 group-hover:flex">
          <button
            type="button"
            onClick={() => onEditCollection(collection.id)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-indigo-300"
            title="Collection Settings (Auth, Headers, Scripts, Vars)"
          >
            <SlidersHorizontal className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onCreateRequest(collection.id)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            title="Add Request"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onCreateFolder(collection.id)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            title="Add Folder"
          >
            <FolderPlus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onRenameCollection(collection.id)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            title="Rename Collection"
          >
            <Edit3 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onExportCollection(collection.id)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            title="Export Collection JSON"
          >
            <Download className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteCollection(collection.id)}
            className="rounded p-1 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400"
            title="Delete Collection"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {open && (
        <div className="ml-3 border-l border-zinc-800/80 pl-1.5">
          {collection.folders.map((folder) => (
            <FolderNode
              key={folder.id}
              collectionId={collection.id}
              folder={folder}
              filter={filter}
              activeRequestId={activeRequestId}
              activeFolderId={activeFolderId}
              isOpen={isOpen}
              toggle={toggle}
              onCreateRequest={onCreateRequest}
              onEditFolder={onEditFolder}
              onMoveRequest={onMoveRequest}
              onRenameFolder={onRenameFolder}
              onDeleteFolder={onDeleteFolder}
              onRenameRequest={onRenameRequest}
              onDuplicateRequest={onDuplicateRequest}
              onDeleteRequest={onDeleteRequest}
              onSelectRequest={onSelectRequest}
              showCheckboxes={showCheckboxes}
              selectedRequests={selectedRequests}
              onToggleSelectFolder={onToggleSelectFolder}
              onToggleSelectRequest={onToggleSelectRequest}
            />
          ))}
          {collection.requests
            .filter(
              (r) =>
                !filter ||
                r.name.toLowerCase().includes(filter) ||
                r.url.toLowerCase().includes(filter)
            )
            .map((req) => (
              <RequestRow
                key={req.id}
                req={req}
                collectionId={collection.id}
                active={req.id === activeRequestId}
                showCheckbox={showCheckboxes}
                checked={selectedRequests.has(req.id)}
                onToggleCheck={() => onToggleSelectRequest(req.id, collection.id)}
                onSelect={() => onSelectRequest(req, collection.id)}
                onRename={() => onRenameRequest(collection.id, req)}
                onDuplicate={() => onDuplicateRequest(collection.id, req)}
                onDelete={() => onDeleteRequest(collection.id, req.id)}
                onDropRequest={(draggedId, fromColId) =>
                  onMoveRequest(draggedId, fromColId, collection.id, undefined, req.id)
                }
              />
            ))}
        </div>
      )}
    </div>
  );
}

function FolderNode({
  collectionId,
  folder,
  filter,
  activeRequestId,
  activeFolderId,
  isOpen,
  toggle,
  onCreateRequest,
  onEditFolder,
  onMoveRequest,
  onRenameFolder,
  onDeleteFolder,
  onRenameRequest,
  onDuplicateRequest,
  onDeleteRequest,
  onSelectRequest,
  showCheckboxes,
  selectedRequests,
  onToggleSelectFolder,
  onToggleSelectRequest,
}: {
  collectionId: string;
  folder: CollectionFolder;
  filter: string;
  activeRequestId?: string;
  activeFolderId?: string;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  onCreateRequest: (collectionId: string, folderId?: string) => void;
  onEditFolder: (collectionId: string, folderId: string) => void;
  onMoveRequest: (
    requestId: string,
    fromCollectionId: string,
    toCollectionId: string,
    toFolderId?: string,
    beforeRequestId?: string
  ) => void;
  onRenameFolder: (collectionId: string, folderId: string) => void;
  onDeleteFolder: (collectionId: string, folderId: string) => void;
  onRenameRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDuplicateRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
  showCheckboxes: boolean;
  selectedRequests: Map<string, string>;
  onToggleSelectFolder: (folder: CollectionFolder, collectionId: string) => void;
  onToggleSelectRequest: (requestId: string, collectionId: string) => void;
}) {
  const open = isOpen(folder.id);
  const isFolderActive = activeFolderId === folder.id;
  const [dragOver, setDragOver] = useState(false);
  const { openCustomMenu } = useAppContextMenu();

  const folderReqIds = (() => {
    const out: string[] = [];
    const walk = (f: CollectionFolder) => {
      for (const r of f.requests) out.push(r.id);
      for (const sub of f.folders) walk(sub);
    };
    walk(folder);
    return out;
  })();
  const isFolderChecked =
    folderReqIds.length > 0 && folderReqIds.every((id) => selectedRequests.has(id));

  return (
    <div className="my-0.5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onContextMenu={(e) =>
          openCustomMenu(e, [
            {
              title: `Folder: ${folder.name}`,
              items: [
                {
                  id: 'f-edit',
                  label: 'Folder Settings (Auth & Title)',
                  icon: FolderOpen,
                  onClick: () => onEditFolder(collectionId, folder.id),
                },
                {
                  id: 'f-add',
                  label: 'Add Request to Folder',
                  icon: Plus,
                  onClick: () => onCreateRequest(collectionId, folder.id),
                },
                {
                  id: 'f-rename',
                  label: 'Rename Folder',
                  icon: Edit3,
                  onClick: () => onRenameFolder(collectionId, folder.id),
                },
                {
                  id: 'f-del',
                  label: 'Delete Folder',
                  icon: Trash2,
                  danger: true,
                  onClick: () => onDeleteFolder(collectionId, folder.id),
                },
              ],
            },
          ])
        }
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          try {
            const raw = e.dataTransfer.getData('application/localpost-req');
            if (!raw) return;
            const { requestId, fromCollectionId } = JSON.parse(raw) as {
              requestId: string;
              fromCollectionId: string;
            };
            onMoveRequest(requestId, fromCollectionId, collectionId, folder.id);
          } catch {
            // ignore
          }
        }}
        className={`group flex items-center justify-between rounded px-1.5 py-1 ${
          dragOver
            ? 'bg-emerald-500/15 ring-1 ring-emerald-500/50'
            : isFolderActive
              ? 'bg-sky-500/15 text-sky-200 ring-1 ring-inset ring-sky-500/40'
              : 'hover:bg-zinc-900'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          {showCheckboxes && (
            <input
              type="checkbox"
              checked={isFolderChecked}
              onChange={() => onToggleSelectFolder(folder, collectionId)}
              className="mr-0.5 h-3 w-3 shrink-0 accent-indigo-500"
              title="Select all requests in folder"
            />
          )}
          <button
            type="button"
            onClick={() => toggle(folder.id)}
            className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            title={open ? 'Collapse folder' : 'Expand folder'}
          >
            {open ? (
              <ChevronDown className="h-3 w-3 shrink-0" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onEditFolder(collectionId, folder.id)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs text-zinc-300 hover:text-white"
            title="Edit folder (Title & Authorization)"
          >
            <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
            <span className="truncate">{folder.name}</span>
          </button>
        </div>
        <div className="hidden items-center gap-0.5 group-hover:flex">
          <button
            type="button"
            onClick={() => onCreateRequest(collectionId, folder.id)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            title="Add Request to Folder"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onRenameFolder(collectionId, folder.id)}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            title="Rename Folder"
          >
            <Edit3 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteFolder(collectionId, folder.id)}
            className="rounded p-1 text-zinc-500 hover:text-rose-400"
            title="Delete Folder"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
      {open && (
        <div className="ml-3 border-l border-zinc-800/80 pl-1.5">
          {folder.folders.map((sub) => (
            <FolderNode
              key={sub.id}
              collectionId={collectionId}
              folder={sub}
              filter={filter}
              activeRequestId={activeRequestId}
              activeFolderId={activeFolderId}
              isOpen={isOpen}
              toggle={toggle}
              onCreateRequest={onCreateRequest}
              onEditFolder={onEditFolder}
              onMoveRequest={onMoveRequest}
              onRenameFolder={onRenameFolder}
              onDeleteFolder={onDeleteFolder}
              onRenameRequest={onRenameRequest}
              onDuplicateRequest={onDuplicateRequest}
              onDeleteRequest={onDeleteRequest}
              onSelectRequest={onSelectRequest}
              showCheckboxes={showCheckboxes}
              selectedRequests={selectedRequests}
              onToggleSelectFolder={onToggleSelectFolder}
              onToggleSelectRequest={onToggleSelectRequest}
            />
          ))}
          {folder.requests
            .filter(
              (r) =>
                !filter ||
                r.name.toLowerCase().includes(filter) ||
                r.url.toLowerCase().includes(filter)
            )
            .map((req) => (
              <RequestRow
                key={req.id}
                req={req}
                collectionId={collectionId}
                active={req.id === activeRequestId}
                showCheckbox={showCheckboxes}
                checked={selectedRequests.has(req.id)}
                onToggleCheck={() => onToggleSelectRequest(req.id, collectionId)}
                onSelect={() => onSelectRequest(req, collectionId)}
                onRename={() => onRenameRequest(collectionId, req)}
                onDuplicate={() => onDuplicateRequest(collectionId, req)}
                onDelete={() => onDeleteRequest(collectionId, req.id)}
                onDropRequest={(draggedId, fromColId) =>
                  onMoveRequest(draggedId, fromColId, collectionId, folder.id, req.id)
                }
              />
            ))}
        </div>
      )}
    </div>
  );
}

function RequestRow({
  req,
  collectionId,
  active,
  showCheckbox,
  checked,
  onToggleCheck,
  onSelect,
  onRename,
  onDuplicate,
  onDelete,
  onDropRequest,
}: {
  req: HttpRequestItem;
  collectionId: string;
  active: boolean;
  showCheckbox: boolean;
  checked: boolean;
  onToggleCheck: () => void;
  onSelect: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDropRequest: (draggedId: string, fromCollectionId: string) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const { openCustomMenu } = useAppContextMenu();

  return (
    <div
      draggable
      onContextMenu={(e) =>
        openCustomMenu(e, [
          {
            title: `Request: ${req.name}`,
            items: [
              {
                id: 'r-open',
                label: 'Open Request',
                icon: ChevronRight,
                onClick: onSelect,
              },
              {
                id: 'r-dup',
                label: 'Duplicate Request',
                icon: Copy,
                onClick: onDuplicate,
              },
              {
                id: 'r-rename',
                label: 'Rename Request',
                icon: Edit3,
                onClick: onRename,
              },
              {
                id: 'r-del',
                label: 'Delete Request',
                icon: Trash2,
                danger: true,
                onClick: onDelete,
              },
            ],
          },
        ])
      }
      onDragStart={(e) => {
        e.dataTransfer.setData(
          'application/localpost-req',
          JSON.stringify({ requestId: req.id, fromCollectionId: collectionId })
        );
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/localpost-req')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        try {
          const raw = e.dataTransfer.getData('application/localpost-req');
          if (!raw) return;
          const { requestId, fromCollectionId } = JSON.parse(raw) as {
            requestId: string;
            fromCollectionId: string;
          };
          if (requestId && requestId !== req.id) {
            onDropRequest(requestId, fromCollectionId);
          }
        } catch {
          // ignore
        }
      }}
      className={`group flex items-center justify-between rounded px-1.5 py-1 text-xs ${
        dragOver ? 'border-t-2 border-indigo-400 ' : ''
      }${
        checked
          ? 'bg-indigo-500/20 text-zinc-100 ring-1 ring-indigo-500/50'
          : active
            ? 'bg-indigo-500/15 text-zinc-100 ring-1 ring-indigo-500/40'
            : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {showCheckbox && (
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggleCheck}
            className="h-3 w-3 shrink-0 accent-indigo-500"
          />
        )}
        <button
          type="button"
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey) onToggleCheck();
            else onSelect();
          }}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span
            className={`w-10 shrink-0 font-mono text-[10px] font-bold ${methodColor(req.method)}`}
          >
            {req.method}
          </span>
          <span className="truncate">{req.name}</span>
        </button>
      </div>
      <div className="hidden items-center gap-0.5 group-hover:flex">
        <button
          type="button"
          onClick={onRename}
          className="rounded p-0.5 text-zinc-500 hover:text-zinc-200"
          title="Rename Request"
        >
          <Edit3 className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          className="rounded p-0.5 text-zinc-500 hover:text-zinc-200"
          title="Duplicate Request"
        >
          <Copy className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="rounded p-0.5 text-zinc-500 hover:text-rose-400"
          title="Delete Request"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
