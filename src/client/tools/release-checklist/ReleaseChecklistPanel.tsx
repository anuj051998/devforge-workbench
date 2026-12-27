import { CheckSquare, Plus, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ProjectData } from '../../../shared/types';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

interface TaskItem {
  id: string;
  text: string;
  description?: string;
  done: boolean;
  priority: 'high' | 'medium' | 'low';
  category: string;
}

interface ChecklistRecord {
  id: string;
  title: string;
  description?: string;
  items: TaskItem[];
}

const DEFAULT_ITEMS: TaskItem[] = [
  { id: '1', text: 'Run npx tsc --noEmit & production bundle', done: false, priority: 'high', category: 'Build' },
  { id: '2', text: 'Verify database migrations & backup', done: false, priority: 'high', category: 'DB' },
  { id: '3', text: 'Check environment secrets & feature flags', done: false, priority: 'medium', category: 'Config' },
];

export function ReleaseChecklistPanel({ project }: { project?: ProjectData }) {
  const { notify } = useToast();
  const folderPath = project?.folderPath || 'default';
  const [checklists, setChecklists] = useState<ChecklistRecord[]>([]);
  const [selectedId, setSelectedId] = usePersistedToolState<string | null>('release-checklist', 'selectedId', null);
  const [title, setTitle] = usePersistedToolState('release-checklist', 'title', 'Production Release v1.0');
  const [description, setDescription] = usePersistedToolState('release-checklist', 'description', '');
  const [items, setItems] = usePersistedToolState<TaskItem[]>('release-checklist', 'items', DEFAULT_ITEMS);
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newPriority, setNewPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const loadChecklists = useCallback(async () => {
    try {
      const res = await fetch(`/api/checklists?folderPath=${encodeURIComponent(folderPath)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { checklists?: ChecklistRecord[] };
      setChecklists(data.checklists ?? []);
    } catch {
      // ignore
    }
  }, [folderPath]);

  useEffect(() => {
    void loadChecklists();
  }, [loadChecklists]);

  const progress = useMemo(() => {
    if (items.length === 0) return 0;
    return Math.round((items.filter((i) => i.done).length / items.length) * 100);
  }, [items]);

  const handleSave = async () => {
    const res = await fetch('/api/checklists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath,
        checklist: { id: selectedId ?? undefined, title: title.trim() || 'Untitled Checklist', description, items },
      }),
    });
    if (!res.ok) {
      notify('Failed to save checklist', 'error');
      return;
    }
    const { checklist } = (await res.json()) as { checklist: ChecklistRecord };
    setSelectedId(checklist.id);
    await loadChecklists();
    notify('Saved checklist to SQLite', 'success');
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/checklists/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (selectedId === id) {
      setSelectedId(null);
      setTitle('New Release Checklist');
      setDescription('');
      setItems(DEFAULT_ITEMS);
    }
    await loadChecklists();
    notify('Deleted checklist', 'info');
  };

  const addTask = () => {
    if (!newTaskText.trim()) return;
    setItems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        text: newTaskText.trim(),
        description: newTaskDesc.trim() || undefined,
        done: false,
        priority: newPriority,
        category: 'Release',
      },
    ]);
    setNewTaskText('');
    setNewTaskDesc('');
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <CheckSquare className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            Release &amp; PR Checklist
          </span>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
            {progress}% Ready
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setTitle('New Release Checklist');
              setDescription('');
              setItems(DEFAULT_ITEMS);
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-release-checklist"
        hideLeft={sidebarCollapsed}
        onToggleLeft={() => setSidebarCollapsed((c) => !c)}
        left={
          <div className="flex h-full flex-col overflow-y-auto">
            {checklists.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No saved checklists yet. Click Save to persist this checklist.
              </div>
            ) : (
              checklists.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between border-b border-zinc-900 px-3 py-2.5 text-xs [html.light_&]:border-slate-200 ${
                    selectedId === c.id
                      ? 'bg-indigo-600/15 [html.light_&]:bg-indigo-50'
                      : 'hover:bg-zinc-900/60 [html.light_&]:hover:bg-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(c.id);
                      setTitle(c.title);
                      setDescription(c.description ?? '');
                      setItems(c.items);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                      {c.title}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      {c.items.filter((i) => i.done).length}/{c.items.length} completed
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(c.id)}
                    className="p-1 text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        }
        right={
          <div className="flex h-full flex-col space-y-3 overflow-y-auto p-4">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-zinc-100 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-900"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Add checklist description, release notes, or scope..."
              className="resize-none rounded border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs text-zinc-300 placeholder:text-zinc-500 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
            />
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800 [html.light_&]:bg-slate-200">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>

            <div className="space-y-1.5 rounded border border-zinc-800/80 bg-zinc-900/30 p-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTaskText}
                  onChange={(e) => setNewTaskText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTask()}
                  placeholder="Add checklist item..."
                  className="flex-1 rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
                />
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as 'high' | 'medium' | 'low')}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <button
                  type="button"
                  onClick={addTask}
                  className="rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  Add
                </button>
              </div>
              <input
                type="text"
                value={newTaskDesc}
                onChange={(e) => setNewTaskDesc(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addTask()}
                placeholder="Optional item description / verification steps..."
                className="w-full rounded border border-zinc-800 bg-zinc-950/80 px-3 py-1 text-[11px] text-zinc-300 placeholder:text-zinc-500 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-700"
              />
            </div>

            <div className="space-y-1.5">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-1.5 rounded border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-white"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x))
                          )
                        }
                      />
                      <span className={item.done ? 'line-through text-zinc-500' : 'font-medium text-zinc-200 [html.light_&]:text-slate-800'}>
                        {item.text}
                      </span>
                    </label>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                        item.priority === 'high'
                          ? 'bg-rose-500/15 text-rose-400'
                          : item.priority === 'medium'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {item.priority}
                    </span>
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      className="p-1 text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={item.description ?? ''}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, description: e.target.value } : x
                        )
                      )
                    }
                    placeholder="Add description..."
                    className="ml-5 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-[11px] text-zinc-400 hover:border-zinc-800 focus:border-indigo-500 focus:bg-zinc-950 focus:outline-none [html.light_&]:text-slate-600 [html.light_&]:hover:border-slate-200 [html.light_&]:focus:bg-slate-50"
                  />
                </div>
              ))}
            </div>
          </div>
        }
      />
    </div>
  );
}
