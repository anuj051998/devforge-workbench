import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { KeyValuePair } from '../../shared/types';

interface KeyValueEditorProps {
  items: KeyValuePair[];
  onChange: (items: KeyValuePair[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  showSecretToggle?: boolean;
  showDescription?: boolean;
}

export function KeyValueEditor({
  items,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  showSecretToggle = false,
  showDescription = false,
}: KeyValueEditorProps) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const updateRow = (id: string, patch: Partial<KeyValuePair>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const addRow = () => {
    onChange([
      ...items,
      {
        id: crypto.randomUUID(),
        key: '',
        value: '',
        enabled: true,
        description: '',
        secret: false,
      },
    ]);
  };

  const removeRow = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-900/40">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-900/80 text-left text-zinc-400">
              <th className="w-8 px-2 py-1.5 text-center">On</th>
              <th className="px-2 py-1.5 font-medium">{keyPlaceholder}</th>
              <th className="px-2 py-1.5 font-medium">{valuePlaceholder}</th>
              {showDescription && <th className="px-2 py-1.5 font-medium">Description</th>}
              {showSecretToggle && <th className="w-16 px-2 py-1.5 text-center">Secret</th>}
              <th className="w-8 px-2 py-1.5" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={showDescription && showSecretToggle ? 6 : showDescription || showSecretToggle ? 5 : 4}
                  className="px-3 py-4 text-center text-zinc-500"
                >
                  No entries yet. Click &ldquo;Add Row&rdquo; below.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const isSecret = Boolean(item.secret);
                const isRevealed = Boolean(revealed[item.id]);
                return (
                  <tr
                    key={item.id}
                    className="border-b border-zinc-800/70 last:border-b-0 hover:bg-zinc-800/30"
                  >
                    <td className="px-2 py-1 text-center">
                      <input
                        type="checkbox"
                        name={`enabled-${item.id}`}
                        aria-label={`Enable ${item.key || 'row'}`}
                        checked={item.enabled}
                        onChange={(e) => updateRow(item.id, { enabled: e.target.checked })}
                        className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-indigo-500"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        type="text"
                        name={`key-${item.id}`}
                        aria-label={keyPlaceholder}
                        value={item.key}
                        placeholder={keyPlaceholder}
                        onChange={(e) => updateRow(item.id, { key: e.target.value })}
                        className="w-full rounded bg-transparent px-1.5 py-1 font-mono text-zinc-100 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <div className="flex items-center gap-1">
                        <input
                          type={isSecret && !isRevealed ? 'password' : 'text'}
                          name={`value-${item.id}`}
                          aria-label={valuePlaceholder}
                          value={item.value}
                          placeholder={valuePlaceholder}
                          onChange={(e) => updateRow(item.id, { value: e.target.value })}
                          className="w-full rounded bg-transparent px-1.5 py-1 font-mono text-zinc-100 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
                        />
                        {isSecret && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealed((prev) => ({
                                ...prev,
                                [item.id]: !prev[item.id],
                              }))
                            }
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                            title={isRevealed ? 'Hide value' : 'Reveal value'}
                          >
                            {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </td>
                    {showDescription && (
                      <td className="px-1.5 py-1">
                        <input
                          type="text"
                          name={`desc-${item.id}`}
                          aria-label="Description"
                          value={item.description ?? ''}
                          placeholder="Description"
                          onChange={(e) => updateRow(item.id, { description: e.target.value })}
                          className="w-full rounded bg-transparent px-1.5 py-1 text-zinc-300 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
                        />
                      </td>
                    )}
                    {showSecretToggle && (
                      <td className="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          name={`secret-${item.id}`}
                          aria-label="Secret"
                          checked={isSecret}
                          onChange={(e) => updateRow(item.id, { secret: e.target.checked })}
                          className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-amber-500"
                        />
                      </td>
                    )}
                    <td className="px-1.5 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(item.id)}
                        className="rounded p-1 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                        title="Remove row"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Row
        </button>
      </div>
    </div>
  );
}
