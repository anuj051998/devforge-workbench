import { Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { CollapsibleSidePanel } from './CollapsibleSidePanel';
import { LoadingSpinner } from './LoadingSpinner';
import { Button, Input, ScrollArea } from './ui';

export interface SavedSidebarItem {
  id: string;
  name: string;
  subtitle?: string;
}

export function SavedItemsSidebar<T extends SavedSidebarItem>({
  title,
  widthClass = 'w-60',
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
  headerExtra,
}: {
  title: string;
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
  onDelete?: (id: string) => void;
  headerExtra?: ReactNode;
}) {
  return (
    <CollapsibleSidePanel title={title} widthClass={widthClass}>
      {(onSave || headerExtra) && (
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
        </div>
      )}
      <ScrollArea className="flex-1 p-2">
        {loading ? (
          <LoadingSpinner label="Loading..." />
        ) : items.length === 0 ? (
          <div className="p-4 text-center text-xs text-zinc-500 [html.light_&]:text-slate-500">
            {emptyText}
          </div>
        ) : (
          <div className="space-y-1.5">
            {items.map((item) => {
              const active = activeId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelect(item)}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                    active
                      ? 'border-indigo-500/60 bg-indigo-500/15 text-zinc-100 [html.light_&]:border-indigo-300 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-900'
                      : 'border-zinc-800 bg-zinc-900/50 text-zinc-200 hover:bg-zinc-900 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-100'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{item.name}</div>
                    {item.subtitle && (
                      <div className="truncate font-mono text-[10px] text-zinc-500">
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                  {onDelete && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(item.id);
                      }}
                      title="Delete"
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400 [html.light_&]:hover:bg-slate-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </CollapsibleSidePanel>
  );
}
