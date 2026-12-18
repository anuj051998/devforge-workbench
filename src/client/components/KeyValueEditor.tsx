import { Eye, EyeOff, Plus, Trash2, Upload } from 'lucide-react';
import { useId, useState } from 'react';
import type { KeyValuePair } from '../../shared/types';

interface KeyValueEditorProps {
  items: KeyValuePair[];
  onChange: (items: KeyValuePair[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  showSecretToggle?: boolean;
  showDescription?: boolean;
  showTypeToggle?: boolean;
  keySuggestions?: string[];
}

export function KeyValueEditor({
  items,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  showSecretToggle = false,
  showDescription = false,
  showTypeToggle = false,
  keySuggestions,
}: KeyValueEditorProps) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const listId = useId();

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
              {showTypeToggle && <th className="w-24 px-2 py-1.5 font-medium">Type</th>}
              <th className="px-2 py-1.5 font-medium">{valuePlaceholder}</th>
              {showTypeToggle && <th className="w-36 px-2 py-1.5 font-medium">Content-Type</th>}
              {showDescription && <th className="px-2 py-1.5 font-medium">Description</th>}
              {showSecretToggle && <th className="w-16 px-2 py-1.5 text-center">Secret</th>}
              <th className="w-8 px-2 py-1.5" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={
                    4 +
                    (showTypeToggle ? 2 : 0) +
                    (showDescription ? 1 : 0) +
                    (showSecretToggle ? 1 : 0)
                  }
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
                        list={keySuggestions ? listId : undefined}
                        value={item.key}
                        placeholder={keyPlaceholder}
                        onChange={(e) => updateRow(item.id, { key: e.target.value })}
                        className="w-full rounded bg-transparent px-1.5 py-1 font-mono text-zinc-100 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
                      />
                    </td>
                    {showTypeToggle && (
                      <td className="px-1.5 py-1 align-top">
                        <select
                          aria-label="Field type"
                          value={item.type ?? 'text'}
                          onChange={(e) => {
                            const nextType = e.target.value as NonNullable<KeyValuePair['type']>;
                            updateRow(item.id, {
                              type: nextType,
                              value:
                                nextType === 'boolean' && item.value !== 'true' && item.value !== 'false'
                                  ? 'true'
                                  : item.value,
                              contentType:
                                nextType === 'json'
                                  ? item.contentType || 'application/json'
                                  : nextType === 'xml'
                                    ? item.contentType || 'application/xml'
                                    : item.contentType,
                            });
                          }}
                          className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-[11px] text-zinc-200"
                        >
                          <option value="text">Text</option>
                          <option value="file">File</option>
                          <option value="json">JSON</option>
                          <option value="number">Number</option>
                          <option value="boolean">Boolean</option>
                          <option value="xml">XML</option>
                          <option value="multiline">Multiline</option>
                        </select>
                      </td>
                    )}
                    <td className="px-1.5 py-1 align-top">
                      {showTypeToggle && item.type === 'file' ? (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800">
                          <Upload className="h-3 w-3 text-indigo-400" />
                          <span className="max-w-44 truncate">
                            {item.fileName || 'Choose file...'}
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              const buf = await f.arrayBuffer();
                              const bytes = new Uint8Array(buf);
                              let bin = '';
                              for (let i = 0; i < bytes.length; i++) {
                                bin += String.fromCharCode(bytes[i]);
                              }
                              updateRow(item.id, {
                                fileName: f.name,
                                fileMime: f.type || 'application/octet-stream',
                                fileBase64: btoa(bin),
                                value: f.name,
                              });
                            }}
                          />
                        </label>
                      ) : showTypeToggle && item.type === 'boolean' ? (
                        <select
                          aria-label={valuePlaceholder}
                          value={item.value === 'false' ? 'false' : 'true'}
                          onChange={(e) => updateRow(item.id, { value: e.target.value })}
                          className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 font-mono text-zinc-100"
                        >
                          <option value="true">true</option>
                          <option value="false">false</option>
                        </select>
                      ) : showTypeToggle &&
                        (item.type === 'json' || item.type === 'xml' || item.type === 'multiline') ? (
                        <textarea
                          rows={2}
                          aria-label={valuePlaceholder}
                          value={item.value}
                          placeholder={
                            item.type === 'json'
                              ? '{"key": "value"}'
                              : item.type === 'xml'
                                ? '<root><item>1</item></root>'
                                : 'Multiline text...'
                          }
                          onChange={(e) => updateRow(item.id, { value: e.target.value })}
                          className="w-full rounded border border-zinc-800/80 bg-zinc-950/60 px-1.5 py-1 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                        />
                      ) : (
                        <div className="flex items-center gap-1">
                          <input
                            type={
                              showTypeToggle && item.type === 'number'
                                ? 'number'
                                : isSecret && !isRevealed
                                  ? 'password'
                                  : 'text'
                            }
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
                      )}
                    </td>
                    {showTypeToggle && (
                      <td className="px-1.5 py-1 align-top">
                        <input
                          type="text"
                          value={item.contentType ?? ''}
                          placeholder={item.type === 'file' ? item.fileMime || 'auto' : 'auto'}
                          onChange={(e) => updateRow(item.id, { contentType: e.target.value })}
                          className="w-full rounded bg-transparent px-1.5 py-1 font-mono text-[11px] text-zinc-300 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
                        />
                      </td>
                    )}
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
      {keySuggestions && (
        <datalist id={listId}>
          {keySuggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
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
