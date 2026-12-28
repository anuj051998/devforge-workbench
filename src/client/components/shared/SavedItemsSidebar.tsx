import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderInput,
  FolderPlus,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { getUiSession, saveUiSession } from '../../api/toolHistoryApi';
import { useClipboard } from '../../hooks';
import { useContextProvider } from '../ContextMenuProvider';
import { useToast } from '../ToastProvider';
import { CollapsibleSidePanel } from './CollapsibleSidePanel';
import { LoadingSpinner } from './LoadingSpinner';
import { Button, Input, ScrollArea } from './ui';

export interface SavedSidebarItem {
  id: string;
  name: string;
  subtitle?: string;
}

interface SidebarFolder {
  id: string;
  name: string;
  parentId?: string | null;
  collapsed?: boolean;
}

interface SidebarOrgState {
  folders: SidebarFolder[];
  itemFolders: Record<string, string>;
}

type DragPayload =
  | { kind: 'items'; ids: string[] }
  | { kind: 'folder'; id: string };

export function SavedItemsSidebar<T extends SavedSidebarItem>({
  title,
  folderScope,
  widthClass = 'w-64',
  items,
  loading = false,
  activeId,
  nameValue,
  onNameChange,
  namePlaceholder = 'Name...',
  saveLabel = 'Save',
  emptyText = 'No saved items yet.',
  onSave,
  onSelect,
  onDelete,
  onDuplicate,
  onCopy,
  headerExtra,
  footerExtra,
}: {
  title: string;
  folderScope?: string;
  widthClass?: string;
  items: T[];
  loading?: boolean;
  activeId?: string;
  nameValue?: string;
  onNameChange?: (v: string) => void;
  namePlaceholder?: string;
  saveLabel?: string;
  emptyText?: string;
  onSave?: () => void;
  onSelect: (item: T) => void;
  onDelete?: (id: string) => void | Promise<void>;
  onDuplicate?: (item: T) => void | Promise<void>;
  onCopy?: (items: T[]) => void;
  headerExtra?: ReactNode;
  footerExtra?: ReactNode;
}) {
  const { notify } = useToast();
  const { copy } = useClipboard();
  const { getContextMenuProps } = useContextProvider();

  const sessionKey = `sidebar_org:${
    folderScope ?? title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  }`;

  const [org, setOrg] = useState<SidebarOrgState>({ folders: [], itemFolders: {} });
  const [orgLoaded, setOrgLoaded] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderParentId, setNewFolderParentId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [multiSelect, setMultiSelect] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moveTargetId, setMoveTargetId] = useState<string>('');
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const copiedBufferRef = useRef<T[]>([]);
  const dragRef = useRef<DragPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getUiSession<SidebarOrgState>(sessionKey)
      .then((saved) => {
        if (cancelled) return;
        if (saved && Array.isArray(saved.folders)) {
          setOrg({
            folders: saved.folders,
            itemFolders: saved.itemFolders ?? {},
          });
        }
        setOrgLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setOrgLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionKey]);

  const persistOrg = useCallback(
    (updater: (prev: SidebarOrgState) => SidebarOrgState) => {
      setOrg((prev) => {
        const next = updater(prev);
        if (orgLoaded) {
          void saveUiSession(sessionKey, next).catch(() => {});
        }
        return next;
      });
    },
    [orgLoaded, sessionKey]
  );

  // Prune stale selectedIds when items change
  useEffect(() => {
    const valid = new Set(items.map((i) => i.id));
    setSelectedIds((prev) => prev.filter((id) => valid.has(id)));
  }, [items]);

  const handleCreateFolder = () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    const folder: SidebarFolder = {
      id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      parentId: newFolderParentId,
      collapsed: false,
    };
    persistOrg((prev) => ({
      ...prev,
      folders: newFolderParentId
        ? prev.folders
            .map((f) =>
              f.id === newFolderParentId ? { ...f, collapsed: false } : f
            )
            .concat(folder)
        : [...prev.folders, folder],
    }));
    setNewFolderName('');
    setNewFolderParentId(null);
    setShowNewFolder(false);
    notify(`Created folder "${clean}"`, 'success');
  };

  const collectDescendantFolderIds = useCallback(
    (rootId: string, folders: SidebarFolder[]): Set<string> => {
      const ids = new Set<string>([rootId]);
      let added = true;
      while (added) {
        added = false;
        for (const f of folders) {
          if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
            ids.add(f.id);
            added = true;
          }
        }
      }
      return ids;
    },
    []
  );

  const handleDeleteFolder = (folderId: string) => {
    persistOrg((prev) => {
      const toRemove = collectDescendantFolderIds(folderId, prev.folders);
      const nextMap: Record<string, string> = {};
      for (const [itemId, fId] of Object.entries(prev.itemFolders)) {
        if (!toRemove.has(fId)) nextMap[itemId] = fId;
      }
      return {
        folders: prev.folders.filter((f) => !toRemove.has(f.id)),
        itemFolders: nextMap,
      };
    });
  };

  const toggleFolderCollapsed = (folderId: string) => {
    persistOrg((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folderId ? { ...f, collapsed: !f.collapsed } : f
      ),
    }));
  };

  const moveItemsToFolder = (ids: string[], folderId: string) => {
    if (ids.length === 0) return;
    persistOrg((prev) => {
      const nextMap = { ...prev.itemFolders };
      for (const id of ids) {
        if (!folderId) delete nextMap[id];
        else nextMap[id] = folderId;
      }
      return { ...prev, itemFolders: nextMap };
    });
    const targetName =
      org.folders.find((f) => f.id === folderId)?.name ?? 'Unfiled';
    notify(`Moved ${ids.length} item(s) to ${targetName}`, 'success');
  };

  const moveFolderToParent = (folderId: string, targetParentId: string | null) => {
    if (folderId === targetParentId) return;
    const descendants = collectDescendantFolderIds(folderId, org.folders);
    if (targetParentId && descendants.has(targetParentId)) {
      notify('Cannot move a folder into its own subfolder', 'error');
      return;
    }
    persistOrg((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folderId ? { ...f, parentId: targetParentId } : f
      ),
    }));
    const targetName = targetParentId
      ? org.folders.find((f) => f.id === targetParentId)?.name ?? 'Folder'
      : 'Root';
    notify(`Moved folder to ${targetName}`, 'success');
  };

  const handleCopyItems = async (targetItems: T[]) => {
    if (targetItems.length === 0) return;
    copiedBufferRef.current = targetItems;
    if (onCopy) {
      onCopy(targetItems);
      return;
    }
    if (onDuplicate) {
      for (const item of targetItems) {
        await onDuplicate(item);
      }
      notify(`Duplicated ${targetItems.length} item(s)`, 'success');
      return;
    }
    const text =
      targetItems.length === 1
        ? JSON.stringify(targetItems[0], null, 2)
        : JSON.stringify(targetItems, null, 2);
    await copy(text, {
      toastMessage: `Copied ${targetItems.length} item(s) to clipboard`,
    });
  };

  const handlePasteItems = async () => {
    const buf = copiedBufferRef.current;
    if (buf.length === 0) return;
    if (onDuplicate) {
      for (const item of buf) {
        await onDuplicate(item);
      }
      notify(`Pasted ${buf.length} item(s)`, 'success');
    } else {
      notify(`Copied ${buf.length} item(s) in clipboard`, 'info');
    }
  };

  const handleBulkDelete = async () => {
    if (!onDelete || selectedIds.length === 0) return;
    const toDelete = [...selectedIds];
    for (const id of toDelete) {
      await onDelete(id);
    }
    setSelectedIds([]);
    notify(`Deleted ${toDelete.length} item(s)`, 'info');
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const folderIdSet = useMemo(
    () => new Set(org.folders.map((f) => f.id)),
    [org.folders]
  );

  // Build flattened folder options with indentation for Move dropdown & context menu
  const flatFolderOptions = useMemo(() => {
    const out: Array<{ id: string; name: string; depth: number }> = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const f of org.folders) {
        if ((f.parentId ?? null) === parentId) {
          out.push({ id: f.id, name: f.name, depth });
          walk(f.id, depth + 1);
        }
      }
    };
    walk(null, 0);
    return out;
  }, [org.folders]);

  const grouped = useMemo(() => {
    const byFolder = new Map<string, T[]>();
    for (const f of org.folders) byFolder.set(f.id, []);
    const unfiled: T[] = [];
    for (const item of items) {
      const fId = org.itemFolders[item.id];
      if (fId && folderIdSet.has(fId)) {
        byFolder.get(fId)!.push(item);
      } else {
        unfiled.push(item);
      }
    }
    return { byFolder, unfiled };
  }, [items, org.folders, org.itemFolders, folderIdSet]);

  const handleSidebarKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'c') {
      const targetList =
        selectedIds.length > 0
          ? items.filter((i) => selectedIds.includes(i.id))
          : activeId
            ? items.filter((i) => i.id === activeId)
            : [];
      if (targetList.length > 0) {
        e.preventDefault();
        copiedBufferRef.current = targetList;
        const text =
          targetList.length === 1
            ? JSON.stringify(targetList[0], null, 2)
            : JSON.stringify(targetList, null, 2);
        void copy(text, {
          toastMessage: `Copied ${targetList.length} item(s)`,
        });
      }
    } else if (mod && e.key.toLowerCase() === 'v') {
      if (copiedBufferRef.current.length > 0) {
        e.preventDefault();
        void handlePasteItems();
      }
    } else if (mod && e.key.toLowerCase() === 'a') {
      if (items.length > 0) {
        e.preventDefault();
        setMultiSelect(true);
        setSelectedIds(items.map((i) => i.id));
      }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && multiSelect && selectedIds.length > 0) {
      e.preventDefault();
      void handleBulkDelete();
    }
  };

  const handleDragStartItem = (e: DragEvent, itemId: string) => {
    const ids =
      multiSelect && selectedIds.includes(itemId) ? selectedIds : [itemId];
    dragRef.current = { kind: 'items', ids };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', JSON.stringify(dragRef.current));
  };

  const handleDragStartFolder = (e: DragEvent, folderId: string) => {
    e.stopPropagation();
    dragRef.current = { kind: 'folder', id: folderId };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', JSON.stringify(dragRef.current));
  };

  const handleDropOnFolder = (e: DragEvent, targetFolderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTarget(null);
    let payload = dragRef.current;
    if (!payload) {
      try {
        payload = JSON.parse(e.dataTransfer.getData('text/plain')) as DragPayload;
      } catch {
        return;
      }
    }
    dragRef.current = null;
    if (payload.kind === 'items') {
      moveItemsToFolder(payload.ids, targetFolderId ?? '');
    } else if (payload.kind === 'folder') {
      moveFolderToParent(payload.id, targetFolderId);
    }
  };

  const renderItemRow = (item: T) => {
    const active = activeId === item.id;
    const isChecked = selectedIds.includes(item.id);
    return (
      <div
        key={item.id}
        draggable
        onDragStart={(e) => handleDragStartItem(e, item.id)}
        {...getContextMenuProps([
          {
            title: item.name,
            items: [
              {
                id: `ctx-copy-${item.id}`,
                label: onDuplicate ? 'Duplicate / Copy' : 'Copy JSON',
                onClick: () => void handleCopyItems([item]),
              },
              ...(flatFolderOptions.length > 0
                ? [
                    {
                      id: `ctx-move-root-${item.id}`,
                      label: 'Move to Unfiled',
                      onClick: () => moveItemsToFolder([item.id], ''),
                    },
                    ...flatFolderOptions.map((f) => ({
                      id: `ctx-move-${item.id}-${f.id}`,
                      label: `Move to "${'  '.repeat(f.depth)}${f.name}"`,
                      onClick: () => moveItemsToFolder([item.id], f.id),
                    })),
                  ]
                : []),
              ...(onDelete
                ? [
                    {
                      id: `ctx-del-${item.id}`,
                      label: 'Delete',
                      danger: true,
                      onClick: () => void onDelete(item.id),
                    },
                  ]
                : []),
            ],
          },
        ])}
        onClick={(e) => {
          if (multiSelect || e.ctrlKey || e.metaKey) {
            if (!multiSelect) setMultiSelect(true);
            toggleSelectId(item.id);
            return;
          }
          onSelect(item);
        }}
        className={`group flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
          isChecked
            ? 'border-indigo-500/70 bg-indigo-500/15 text-zinc-100 [html.light_&]:border-indigo-400 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-900'
            : active
              ? 'border-indigo-500/60 bg-indigo-500/15 text-zinc-100 [html.light_&]:border-indigo-300 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-900'
              : 'border-zinc-800 bg-zinc-900/50 text-zinc-200 hover:bg-zinc-900 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-100'
        }`}
      >
        {multiSelect && (
          <span className="shrink-0 text-indigo-400">
            {isChecked ? (
              <CheckSquare className="h-3.5 w-3.5" />
            ) : (
              <Square className="h-3.5 w-3.5 text-zinc-500" />
            )}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{item.name}</div>
          {item.subtitle && (
            <div className="truncate font-mono text-[10px] text-zinc-500">
              {item.subtitle}
            </div>
          )}
        </div>
        {!multiSelect && (
          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleCopyItems([item]);
              }}
              title={onDuplicate ? 'Duplicate / Copy' : 'Copy'}
              className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-indigo-400 [html.light_&]:hover:bg-slate-200"
            >
              <Copy className="h-3 w-3" />
            </button>
            {onDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void onDelete(item.id);
                }}
                title="Delete"
                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400 [html.light_&]:hover:bg-slate-200"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderFolderTree = (parentId: string | null, depth: number): ReactNode => {
    const childFolders = org.folders.filter(
      (f) => (f.parentId ?? null) === parentId
    );
    return childFolders.map((folder) => {
      const folderItems = grouped.byFolder.get(folder.id) ?? [];
      const isOver = dragOverTarget === folder.id;
      return (
        <div
          key={folder.id}
          style={{ marginLeft: depth > 0 ? 10 : 0 }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (dragOverTarget !== folder.id) setDragOverTarget(folder.id);
          }}
          onDragLeave={(e) => {
            e.stopPropagation();
            if (dragOverTarget === folder.id) setDragOverTarget(null);
          }}
          onDrop={(e) => handleDropOnFolder(e, folder.id)}
          className={`rounded-lg border transition-colors ${
            isOver
              ? 'border-indigo-500 bg-indigo-500/15'
              : 'border-zinc-800/80 bg-zinc-900/30 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50/60'
          }`}
        >
          <div
            draggable
            onDragStart={(e) => handleDragStartFolder(e, folder.id)}
            {...getContextMenuProps([
              {
                title: `Folder: ${folder.name}`,
                items: [
                  {
                    id: `fld-sub-${folder.id}`,
                    label: 'New Subfolder',
                    onClick: () => {
                      setNewFolderParentId(folder.id);
                      setShowNewFolder(true);
                    },
                  },
                  {
                    id: `fld-del-${folder.id}`,
                    label: 'Delete Folder',
                    danger: true,
                    onClick: () => handleDeleteFolder(folder.id),
                  },
                ],
              },
            ])}
            className="group flex items-center justify-between gap-1 px-2 py-1.5 text-xs"
          >
            <button
              type="button"
              onClick={() => toggleFolderCollapsed(folder.id)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-semibold text-zinc-300 [html.light_&]:text-slate-700"
            >
              {folder.collapsed ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              )}
              <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate">{folder.name}</span>
              <span className="ml-auto font-mono text-[10px] text-zinc-500">
                {folderItems.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setNewFolderParentId(folder.id);
                setShowNewFolder(true);
              }}
              title="Add Subfolder"
              className="rounded p-0.5 text-zinc-500 opacity-0 hover:text-amber-400 group-hover:opacity-100"
            >
              <FolderPlus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => handleDeleteFolder(folder.id)}
              title="Delete folder"
              className="rounded p-0.5 text-zinc-500 opacity-0 hover:text-rose-400 group-hover:opacity-100"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
          {!folder.collapsed && (
            <div className="space-y-1 px-1.5 pb-1.5">
              {renderFolderTree(folder.id, depth + 1)}
              {folderItems.length === 0 &&
              !org.folders.some((f) => f.parentId === folder.id) ? (
                <div className="px-2 py-1 text-[10px] text-zinc-500">
                  Drop items here
                </div>
              ) : (
                folderItems.map(renderItemRow)
              )}
            </div>
          )}
        </div>
      );
    });
  };

  const selectedItems = useMemo(
    () => items.filter((i) => selectedIds.includes(i.id)),
    [items, selectedIds]
  );

  return (
    <CollapsibleSidePanel title={title} widthClass={widthClass}>
      <div
        tabIndex={0}
        onKeyDown={handleSidebarKeyDown}
        className="flex min-h-0 flex-1 flex-col outline-none"
      >
        <div className="space-y-2 border-b border-zinc-800 p-2.5 text-xs [html.light_&]:border-slate-200">
          {onNameChange && (
            <Input
              value={nameValue ?? ''}
              onChange={(e) => onNameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && onSave) onSave();
              }}
              placeholder={namePlaceholder}
            />
          )}
          {onSave && (
            <Button size="sm" className="w-full" onClick={onSave}>
              <Plus className="h-3.5 w-3.5" />
              {saveLabel}
            </Button>
          )}
          {headerExtra}

          {/* Folder & Multi-Select Toolbar */}
          <div className="flex items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setNewFolderParentId(null);
                setShowNewFolder((v) => !v);
              }}
              title="Add Folder"
              className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-zinc-800 bg-zinc-900/70 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100"
            >
              <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
              Folder
            </button>
            <button
              type="button"
              onClick={() => {
                setMultiSelect((v) => {
                  if (v) setSelectedIds([]);
                  return !v;
                });
              }}
              title="Toggle Multi-Select (Ctrl+C / Ctrl+V / Drag)"
              className={`inline-flex flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors ${
                multiSelect
                  ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300 [html.light_&]:border-indigo-400 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-700'
                  : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              {multiSelect ? `Done (${selectedIds.length})` : 'Select'}
            </button>
          </div>

          {showNewFolder && (
            <div className="space-y-1">
              {newFolderParentId && (
                <div className="flex items-center justify-between text-[10px] text-amber-400">
                  <span>
                    Subfolder of{' '}
                    {org.folders.find((f) => f.id === newFolderParentId)?.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNewFolderParentId(null)}
                    className="underline"
                  >
                    Root
                  </button>
                </div>
              )}
              <div className="flex items-center gap-1">
                <Input
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateFolder();
                  }}
                  placeholder={
                    newFolderParentId ? 'Subfolder name...' : 'Folder name...'
                  }
                  className="h-7 text-[11px]"
                />
                <Button size="sm" className="h-7 px-2 text-[11px]" onClick={handleCreateFolder}>
                  Add
                </Button>
              </div>
            </div>
          )}

          {multiSelect && (
            <div className="space-y-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2 text-[11px] [html.light_&]:border-indigo-200 [html.light_&]:bg-indigo-50/70">
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === items.length
                        ? []
                        : items.map((i) => i.id)
                    )
                  }
                  className="font-medium text-indigo-300 hover:underline [html.light_&]:text-indigo-700"
                >
                  {selectedIds.length === items.length ? 'Clear All' : 'Select All'}
                </button>
                <span className="font-mono text-[10px] text-zinc-400">
                  {selectedIds.length} selected
                </span>
              </div>

              {selectedIds.length > 0 && (
                <>
                  <div className="flex items-center gap-1">
                    <select
                      aria-label="Target folder"
                      value={moveTargetId}
                      onChange={(e) => setMoveTargetId(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
                    >
                      <option value="">Unfiled (Root)</option>
                      {flatFolderOptions.map((f) => (
                        <option key={f.id} value={f.id}>
                          {'  '.repeat(f.depth)}
                          {f.depth > 0 ? '└ ' : ''}
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => moveItemsToFolder(selectedIds, moveTargetId)}
                      title="Move selected to folder"
                      className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                    >
                      <FolderInput className="h-3 w-3" />
                      Move
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyItems(selectedItems)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
                    >
                      <Copy className="h-3 w-3" />
                      Copy
                    </button>
                    {onDelete && (
                      <button
                        type="button"
                        onClick={() => void handleBulkDelete()}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/25 [html.light_&]:text-rose-700"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <ScrollArea
          className="flex-1 p-2"
          onDragOver={(e) => {
            e.preventDefault();
            if (dragOverTarget !== '__root__') setDragOverTarget('__root__');
          }}
          onDragLeave={() => {
            if (dragOverTarget === '__root__') setDragOverTarget(null);
          }}
          onDrop={(e) => handleDropOnFolder(e, null)}
        >
          {loading ? (
            <LoadingSpinner label="Loading..." />
          ) : items.length === 0 && org.folders.length === 0 ? (
            <div className="p-4 text-center text-xs text-zinc-500 [html.light_&]:text-slate-500">
              {emptyText}
            </div>
          ) : (
            <div className="space-y-2">
              {renderFolderTree(null, 0)}

              <div
                className={`space-y-1.5 rounded-lg p-0.5 transition-colors ${
                  dragOverTarget === '__root__' && org.folders.length > 0
                    ? 'ring-1 ring-indigo-500/60 bg-indigo-500/10'
                    : ''
                }`}
              >
                {org.folders.length > 0 && (
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Unfiled ({grouped.unfiled.length})
                  </div>
                )}
                {grouped.unfiled.map(renderItemRow)}
              </div>
            </div>
          )}
        </ScrollArea>

        {footerExtra && (
          <div className="border-t border-zinc-800 p-2.5 [html.light_&]:border-slate-200">
            {footerExtra}
          </div>
        )}
      </div>
    </CollapsibleSidePanel>
  );
}
