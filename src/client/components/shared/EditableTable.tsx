import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';

export interface EditableColumn<T> {
  key: string;
  header: ReactNode;
  widthClass?: string;
  align?: 'left' | 'center' | 'right';
  valign?: 'middle' | 'top';
  render: (
    row: T,
    ctx: {
      isDraft: boolean;
      isEditing: boolean;
      patchRow: (patch: Partial<T>) => void;
    }
  ) => ReactNode;
}

export function EditableTable<T>({
  items,
  columns,
  getRowId,
  getRowLabel,
  isRowEnabled,
  createEmptyDraft,
  hasRowContent,
  onChange,
  onCommitPatch,
}: {
  items: T[];
  columns: EditableColumn<T>[];
  getRowId: (row: T) => string;
  getRowLabel?: (row: T) => string;
  isRowEnabled: (row: T) => boolean;
  createEmptyDraft: () => T;
  hasRowContent: (row: T) => boolean;
  onChange: (items: T[]) => void;
  onCommitPatch?: (row: T, patch: Partial<T>, forceEnabled?: boolean) => T;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<T>(createEmptyDraft);

  const applyPatch = (base: T, patch: Partial<T>, forceEnabled?: boolean): T => {
    if (onCommitPatch) return onCommitPatch(base, patch, forceEnabled);
    return {
      ...base,
      ...patch,
      ...(forceEnabled !== undefined ? { enabled: forceEnabled } : {}),
    } as T;
  };

  const commitDraft = (patch: Partial<T> = {}, forceEnabled = true) => {
    const committed = applyPatch(draft, patch, forceEnabled);
    onChange([...items, committed]);
    setDraft(createEmptyDraft());
    setEditingId(getRowId(committed));
  };

  const insertRowAfter = (id: string) => {
    const fresh = createEmptyDraft();
    const idx = items.findIndex((i) => getRowId(i) === id);
    const next = [...items];
    next.splice(idx === -1 ? next.length : idx + 1, 0, fresh);
    onChange(next);
    setEditingId(getRowId(fresh));
  };

  const removeRow = (id: string) => {
    if (editingId === id) setEditingId(null);
    onChange(items.filter((i) => getRowId(i) !== id));
  };

  const renderRow = (row: T, isDraft: boolean) => {
    const id = getRowId(row);
    const isEditing = editingId === id;
    const enabled = isRowEnabled(row);

    const patchRow = (patch: Partial<T>) => {
      if (isDraft) {
        setDraft((prev) => ({ ...prev, ...patch } as T));
      } else {
        onChange(items.map((item) => (getRowId(item) === id ? applyPatch(item, patch) : item)));
      }
    };

    return (
      <tr
        key={isDraft ? '__draft__' : id}
        onFocus={() => {
          if (!isDraft) setEditingId(id);
        }}
        onBlur={(e) => {
          if (
            isDraft &&
            !e.currentTarget.contains(e.relatedTarget as Node | null) &&
            hasRowContent(row)
          ) {
            commitDraft({}, true);
          }
        }}
        onKeyDown={(e) => {
          if (isDraft && e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
            e.preventDefault();
            if (hasRowContent(row)) commitDraft({}, true);
          }
        }}
        className={`border-b border-zinc-800/80 last:border-b-0 ${
          isEditing ? 'bg-indigo-500/5' : 'hover:bg-zinc-800/30'
        }`}
      >
        <td className="border-r border-zinc-800/80 px-2 py-1 text-center">
          <input
            type="checkbox"
            name={`enabled-${id}`}
            aria-label={`Enable ${getRowLabel?.(row) || 'row'}`}
            checked={enabled}
            onChange={(e) => {
              if (isDraft) {
                setDraft((prev) => ({ ...prev, enabled: e.target.checked }));
              } else {
                patchRow({ enabled: e.target.checked } as unknown as Partial<T>);
              }
            }}
            className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-indigo-500"
          />
        </td>

        {columns.map((col) => (
          <td
            key={col.key}
            className={`border-r border-zinc-800/80 px-1.5 py-1 ${
              col.valign === 'top' ? 'align-top' : ''
            } ${col.align === 'center' ? 'text-center' : col.align === 'right' ? 'text-right' : ''}`}
          >
            {col.render(row, { isDraft, isEditing, patchRow })}
          </td>
        ))}

        <td className="px-1.5 py-1 text-center">
          <div className="inline-flex items-center justify-center gap-0.5">
            {isDraft ? (
              <button
                type="button"
                onClick={() => commitDraft({}, true)}
                className="rounded p-1 text-indigo-400 hover:bg-indigo-500/15 hover:text-indigo-300"
                title="Add / Save row"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => insertRowAfter(id)}
                  className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-indigo-300"
                  title="Add row below"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                {isEditing ? (
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded p-1 text-emerald-400 hover:bg-emerald-500/15"
                    title="Save row"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingId(id)}
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                    title="Edit row"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeRow(id)}
                  className="rounded p-1 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                  title="Delete row"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-900/40">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-zinc-800 bg-zinc-900/80 text-left text-zinc-400">
            <th className="w-9 border-r border-zinc-800 px-2 py-1.5 text-center">On</th>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`${col.widthClass ?? ''} border-r border-zinc-800 px-2 py-1.5 font-medium ${
                  col.align === 'center' ? 'text-center' : col.align === 'right' ? 'text-right' : ''
                }`}
              >
                {col.header}
              </th>
            ))}
            <th className="w-24 px-2 py-1.5 text-center font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => renderRow(row, false))}
          {renderRow(draft, true)}
        </tbody>
      </table>
    </div>
  );
}
