import { Plus, Trash2 } from 'lucide-react';

interface SchemaFormProps {
  schema?: Record<string, unknown>;
  argsJson: string;
  onChangeJson: (nextJson: string) => void;
}

export function SchemaForm({ schema, argsJson, onChangeJson }: SchemaFormProps) {
  const props = (schema?.properties ?? {}) as Record<string, Record<string, unknown>>;
  const required = new Set(
    Array.isArray(schema?.required) ? (schema!.required as string[]) : []
  );

  let parsed: Record<string, unknown> = {};
  try {
    const obj = JSON.parse(argsJson || '{}');
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      parsed = obj as Record<string, unknown>;
    }
  } catch {
    return (
      <div className="rounded border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
        Invalid JSON in Raw mode — fix syntax or switch to Raw JSON to edit.
      </div>
    );
  }

  const updateField = (key: string, value: unknown) => {
    const next = { ...parsed, [key]: value };
    onChangeJson(JSON.stringify(next, null, 2));
  };

  const entries = Object.entries(props);
  if (entries.length === 0) {
    return (
      <div className="rounded border border-zinc-800 bg-zinc-900/40 p-3 text-xs text-zinc-500">
        This tool takes no structured schema properties. Use Raw JSON mode if needed.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-zinc-800 bg-zinc-900/30 p-3 text-xs">
      {entries.map(([key, def]) => {
        const type = String(def?.type ?? 'string');
        const desc = def?.description ? String(def.description) : undefined;
        const enumVals = Array.isArray(def?.enum) ? (def.enum as unknown[]) : null;
        const val = parsed[key];

        return (
          <div key={key} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-zinc-200">{key}</span>
              {required.has(key) && (
                <span className="rounded bg-rose-500/15 px-1 py-0.5 text-[10px] text-rose-400">
                  required
                </span>
              )}
              <span className="font-mono text-[10px] text-zinc-500">{type}</span>
            </div>
            {desc && <div className="text-[11px] text-zinc-500">{desc}</div>}

            {enumVals ? (
              <select
                value={String(val ?? enumVals[0] ?? '')}
                onChange={(e) => updateField(key, e.target.value)}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
              >
                {enumVals.map((ev) => (
                  <option key={String(ev)} value={String(ev)}>
                    {String(ev)}
                  </option>
                ))}
              </select>
            ) : type === 'boolean' ? (
              <label className="inline-flex items-center gap-2 text-zinc-300">
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => updateField(key, e.target.checked)}
                  className="accent-indigo-500"
                />
                <span>{Boolean(val) ? 'true' : 'false'}</span>
              </label>
            ) : type === 'number' || type === 'integer' ? (
              <input
                type="number"
                value={val !== undefined ? Number(val) : 0}
                onChange={(e) => updateField(key, Number(e.target.value))}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
            ) : type === 'array' ? (
              <ArrayFieldEditor
                items={Array.isArray(val) ? val : []}
                itemType={String((def.items as Record<string, unknown>)?.type ?? 'string')}
                onChange={(arr) => updateField(key, arr)}
              />
            ) : type === 'object' ? (
              <textarea
                rows={3}
                value={
                  typeof val === 'object' && val !== null
                    ? JSON.stringify(val, null, 2)
                    : '{}'
                }
                onChange={(e) => {
                  try {
                    updateField(key, JSON.parse(e.target.value));
                  } catch {
                    // wait until valid JSON
                  }
                }}
                className="rounded border border-zinc-700 bg-zinc-900 p-2 font-mono text-zinc-100"
              />
            ) : (
              <input
                type="text"
                value={val !== undefined ? String(val) : ''}
                onChange={(e) => updateField(key, e.target.value)}
                placeholder={`Enter ${key}...`}
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ArrayFieldEditor({
  items,
  itemType,
  onChange,
}: {
  items: unknown[];
  itemType: string;
  onChange: (next: unknown[]) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded border border-zinc-800 bg-zinc-950/50 p-2">
      {items.length === 0 ? (
        <div className="text-[11px] text-zinc-500">Empty list. Add items below.</div>
      ) : (
        items.map((item, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <span className="w-6 text-center font-mono text-[10px] text-zinc-500">
              #{idx + 1}
            </span>
            <input
              type={itemType === 'number' || itemType === 'integer' ? 'number' : 'text'}
              value={typeof item === 'object' ? JSON.stringify(item) : String(item ?? '')}
              onChange={(e) => {
                const raw = e.target.value;
                const nextVal =
                  itemType === 'number' || itemType === 'integer' ? Number(raw) : raw;
                onChange(items.map((x, i) => (i === idx ? nextVal : x)));
              }}
              className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-zinc-100"
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              className="rounded p-1 text-zinc-500 hover:text-rose-400"
              title="Remove item"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))
      )}
      <button
        type="button"
        onClick={() =>
          onChange([
            ...items,
            itemType === 'number' || itemType === 'integer' ? 0 : '',
          ])
        }
        className="inline-flex w-fit items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
      >
        <Plus className="h-3 w-3" />
        Add Item
      </button>
    </div>
  );
}
