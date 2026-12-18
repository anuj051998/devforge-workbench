import {
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Import,
  Plus,
  Search,
  Trash2,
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
  onOpenProjectModal: () => void;
  onOpenEnvModal: () => void;
  onOpenImportModal: () => void;
  onSelectEnvironment: (envId: string | null) => void;
  onCreateCollection: () => void;
  onRenameCollection: (collectionId: string) => void;
  onCreateFolder: (collectionId: string) => void;
  onExportCollection: (collectionId: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onCreateRequest: (collectionId: string, folderId?: string) => void;
  onDuplicateRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
  onSelectHistory: (entry: HistoryEntry) => void;
  onClearHistory: () => void;
}

export function Sidebar({
  project,
  history,
  activeRequestId,
  onOpenProjectModal,
  onOpenEnvModal,
  onOpenImportModal,
  onSelectEnvironment,
  onCreateCollection,
  onRenameCollection,
  onCreateFolder,
  onExportCollection,
  onDeleteCollection,
  onCreateRequest,
  onDuplicateRequest,
  onDeleteRequest,
  onSelectRequest,
  onSelectHistory,
  onClearHistory,
}: SidebarProps) {
  const [tab, setTab] = useState<'collections' | 'history'>('collections');
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggle = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  const isOpen = (id: string) => expanded[id] ?? true;

  const lowerFilter = filter.trim().toLowerCase();

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950">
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

        {/* Active Environment Selector */}
        <div className="mt-2 flex items-center gap-1.5">
          <div className="relative flex-1">
            <select
              value={project.activeEnvironmentId ?? ''}
              onChange={(e) =>
                onSelectEnvironment(e.target.value ? e.target.value : null)
              }
              className="w-full appearance-none rounded border border-zinc-800 bg-zinc-900 px-2 py-1 pr-6 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">No Environment</option>
              {project.environments.map((env) => (
                <option key={env.id} value={env.id}>
                  Env: {env.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-1.5 top-1.5 h-3.5 w-3.5 text-zinc-500" />
          </div>
          <button
            type="button"
            onClick={onOpenEnvModal}
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
            title="Manage Environments & Global Variables"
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
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter requests..."
                className="w-full rounded border border-zinc-800 bg-zinc-900/60 py-1.5 pl-7 pr-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
              />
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
                  isOpen={isOpen}
                  toggle={toggle}
                  onCreateRequest={onCreateRequest}
                  onRenameCollection={onRenameCollection}
                  onCreateFolder={onCreateFolder}
                  onExportCollection={onExportCollection}
                  onDeleteCollection={onDeleteCollection}
                  onDuplicateRequest={onDuplicateRequest}
                  onDeleteRequest={onDeleteRequest}
                  onSelectRequest={onSelectRequest}
                />
              ))
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-zinc-800/80 px-3 py-1.5">
            <span className="text-[11px] text-zinc-500">Recent executions</span>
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
              history.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelectHistory(entry)}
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
    </aside>
  );
}

function CollectionNode({
  collection,
  filter,
  activeRequestId,
  isOpen,
  toggle,
  onCreateRequest,
  onRenameCollection,
  onCreateFolder,
  onExportCollection,
  onDeleteCollection,
  onDuplicateRequest,
  onDeleteRequest,
  onSelectRequest,
}: {
  collection: Collection;
  filter: string;
  activeRequestId?: string;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  onCreateRequest: (collectionId: string, folderId?: string) => void;
  onRenameCollection: (collectionId: string) => void;
  onCreateFolder: (collectionId: string) => void;
  onExportCollection: (collectionId: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onDuplicateRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
}) {
  const open = isOpen(collection.id);

  return (
    <div className="mb-1">
      <div className="group flex items-center justify-between rounded px-1.5 py-1 hover:bg-zinc-900">
        <button
          type="button"
          onClick={() => toggle(collection.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold text-zinc-200"
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          )}
          <span className="truncate">{collection.name}</span>
        </button>
        <div className="hidden items-center gap-0.5 group-hover:flex">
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
              isOpen={isOpen}
              toggle={toggle}
              onCreateRequest={onCreateRequest}
              onDuplicateRequest={onDuplicateRequest}
              onDeleteRequest={onDeleteRequest}
              onSelectRequest={onSelectRequest}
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
                onSelect={() => onSelectRequest(req, collection.id)}
                onDuplicate={() => onDuplicateRequest(collection.id, req)}
                onDelete={() => onDeleteRequest(collection.id, req.id)}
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
  isOpen,
  toggle,
  onCreateRequest,
  onDuplicateRequest,
  onDeleteRequest,
  onSelectRequest,
}: {
  collectionId: string;
  folder: CollectionFolder;
  filter: string;
  activeRequestId?: string;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  onCreateRequest: (collectionId: string, folderId?: string) => void;
  onDuplicateRequest: (collectionId: string, req: HttpRequestItem) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
}) {
  const open = isOpen(folder.id);
  return (
    <div className="my-0.5">
      <div className="group flex items-center justify-between rounded px-1.5 py-1 hover:bg-zinc-900">
        <button
          type="button"
          onClick={() => toggle(folder.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs text-zinc-300"
        >
          {open ? (
            <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" />
          ) : (
            <ChevronRight className="h-3 w-3 shrink-0 text-zinc-500" />
          )}
          <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
          <span className="truncate">{folder.name}</span>
        </button>
        <button
          type="button"
          onClick={() => onCreateRequest(collectionId, folder.id)}
          className="hidden rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 group-hover:block"
          title="Add Request to Folder"
        >
          <Plus className="h-3 w-3" />
        </button>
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
              isOpen={isOpen}
              toggle={toggle}
              onCreateRequest={onCreateRequest}
              onDuplicateRequest={onDuplicateRequest}
              onDeleteRequest={onDeleteRequest}
              onSelectRequest={onSelectRequest}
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
                onSelect={() => onSelectRequest(req, collectionId)}
                onDuplicate={() => onDuplicateRequest(collectionId, req)}
                onDelete={() => onDeleteRequest(collectionId, req.id)}
              />
            ))}
        </div>
      )}
    </div>
  );
}

function RequestRow({
  req,
  active,
  onSelect,
  onDuplicate,
  onDelete,
}: {
  req: HttpRequestItem;
  collectionId: string;
  active: boolean;
  onSelect: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`group flex items-center justify-between rounded px-1.5 py-1 text-xs ${
        active
          ? 'bg-indigo-500/15 text-zinc-100 ring-1 ring-indigo-500/40'
          : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span
          className={`w-10 shrink-0 font-mono text-[10px] font-bold ${methodColor(req.method)}`}
        >
          {req.method}
        </span>
        <span className="truncate">{req.name}</span>
      </button>
      <div className="hidden items-center gap-0.5 group-hover:flex">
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
