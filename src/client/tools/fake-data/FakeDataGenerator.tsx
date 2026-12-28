import { BookmarkPlus, Copy, Database, Download, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CodeEditor } from '../../components/CodeEditor';
import { ResizableSplit } from '../../components/ResizableSplit';
import { SavedItemsSidebar } from '../../components/shared/SavedItemsSidebar';
import { ToolHistoryDrawer } from '../../components/shared/ToolHistoryDrawer';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

type FieldType =
  | 'uuid'
  | 'fullName'
  | 'email'
  | 'phone'
  | 'company'
  | 'country'
  | 'city'
  | 'ipv4'
  | 'url'
  | 'price'
  | 'integer'
  | 'boolean'
  | 'date'
  | 'paragraph'
  | 'enum'
  | 'default'
  | 'increment';

interface FieldRow {
  id: string;
  name: string;
  type: FieldType;
  options?: string;
  defaultValue?: string;
  incrementStart?: number;
  incrementStep?: number;
  incrementPrefix?: string;
}

const PRESETS: Record<string, FieldRow[]> = {
  Users: [
    { id: '1', name: 'id', type: 'uuid' },
    { id: '2', name: 'fullName', type: 'fullName' },
    { id: '3', name: 'email', type: 'email' },
    { id: '4', name: 'role', type: 'enum', options: 'admin,editor,viewer' },
    { id: '5', name: 'active', type: 'boolean' },
    { id: '6', name: 'createdAt', type: 'date' },
  ],
  Orders: [
    { id: '1', name: 'orderId', type: 'uuid' },
    { id: '2', name: 'customerEmail', type: 'email' },
    { id: '3', name: 'amount', type: 'price' },
    { id: '4', name: 'status', type: 'enum', options: 'paid,pending,refunded' },
    { id: '5', name: 'orderedAt', type: 'date' },
  ],
};

const FIELD_TYPES: FieldType[] = [
  'uuid',
  'fullName',
  'email',
  'phone',
  'company',
  'country',
  'city',
  'ipv4',
  'url',
  'price',
  'integer',
  'boolean',
  'date',
  'paragraph',
  'enum',
  'default',
  'increment',
];

interface SavedTemplate {
  id: string;
  name: string;
  count: number;
  format: 'json' | 'csv' | 'sql';
  tableName: string;
  fields: FieldRow[];
}

export function FakeDataGenerator({
  onSendToJsonSql,
}: {
  onSendToJsonSql?: (jsonText: string) => void;
} = {}) {
  const { notify } = useToast();
  const [fields, setFields] = usePersistedToolState<FieldRow[]>('fake-data', 'fields', PRESETS.Users);
  const [count, setCount] = usePersistedToolState('fake-data', 'count', 10);
  const [format, setFormat] = usePersistedToolState<'json' | 'csv' | 'sql'>('fake-data', 'format', 'json');
  const [tableName, setTableName] = usePersistedToolState('fake-data', 'tableName', 'users');
  const [output, setOutput] = usePersistedToolState('fake-data', 'output', '');
  const [savedTemplates, setSavedTemplates] = usePersistedToolState<SavedTemplate[]>('fake-data', 'savedTemplates', []);
  const [templateName, setTemplateName] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSaveTemplate = () => {
    const name = templateName.trim() || `${tableName || 'Template'} (${fields.length} fields)`;
    const next: SavedTemplate = {
      id: `tpl-${Date.now()}`,
      name,
      count,
      format,
      tableName,
      fields,
    };
    setSavedTemplates((prev) => [next, ...prev]);
    setTemplateName('');
    notify(`Saved template "${name}"`, 'success');
  };

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/fake-data/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields, count, format, tableName }),
      });
      const data = (await res.json()) as { output?: string; error?: string };
      if (!res.ok) {
        notify(data.error || 'Generation failed', 'error');
        return;
      }
      setOutput(data.output ?? '');
      notify(`Generated ${count} ${format.toUpperCase()} rows`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Generation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            Fake Data &amp; Seed Generator
          </span>
          {Object.keys(PRESETS).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setFields(PRESETS[preset])}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-700"
            >
              {preset} Preset
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-zinc-400 [html.light_&]:text-slate-600">
            <span>Rows</span>
            <input
              type="number"
              min={1}
              max={500}
              value={count}
              onChange={(e) => setCount(Number(e.target.value) || 10)}
              className="w-16 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
            />
          </label>
          <select
            aria-label="Output format"
            value={format}
            onChange={(e) => setFormat(e.target.value as 'json' | 'csv' | 'sql')}
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
          >
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
            <option value="sql">SQL INSERT</option>
          </select>
          {format === 'sql' && (
            <input
              type="text"
              value={tableName}
              onChange={(e) => setTableName(e.target.value)}
              placeholder="Table name"
              className="w-28 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
            />
          )}
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={loading}
            className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {loading ? 'Generating...' : 'Generate'}
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(output);
              notify('Copied generated data', 'success');
            }}
            disabled={!output}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
          <button
            type="button"
            onClick={() => {
              const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `seed.${format}`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            disabled={!output}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Save
          </button>
          <ToolHistoryDrawer
            tool="fake-data"
            onSelect={(item) => {
              const res = item.response as { output?: string } | undefined;
              if (res?.output) setOutput(res.output);
            }}
          />
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <SavedItemsSidebar
          title="Saved Templates"
          folderScope="fake-data"
          widthClass="w-60"
          items={savedTemplates.map((tpl) => ({
            id: tpl.id,
            name: tpl.name,
            subtitle: `${tpl.fields.length} fields · ${tpl.format.toUpperCase()}`,
          }))}
          nameValue={templateName}
          onNameChange={setTemplateName}
          namePlaceholder="Template name..."
          saveLabel="Save Template"
          emptyText="Save a custom field layout above to reuse it later."
          onSave={handleSaveTemplate}
          onSelect={(item) => {
            const tpl = savedTemplates.find((x) => x.id === item.id);
            if (!tpl) return;
            setFields(tpl.fields);
            setCount(tpl.count);
            setFormat(tpl.format);
            setTableName(tpl.tableName);
            notify(`Loaded template "${tpl.name}"`, 'info');
          }}
          onDuplicate={(item) => {
            const tpl = savedTemplates.find((x) => x.id === item.id);
            if (!tpl) return;
            setSavedTemplates((prev) => [
              { ...tpl, id: crypto.randomUUID(), name: `${tpl.name} (Copy)` },
              ...prev,
            ]);
          }}
          onDelete={(id) =>
            setSavedTemplates((prev) => prev.filter((x) => x.id !== id))
          }
        />

        <ResizableSplit
          storageKey="lp-split-fake-data"
          left={
            <div className="flex h-full flex-col overflow-y-auto p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Schema Fields
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setFields((prev) => [
                      ...prev,
                      { id: String(Date.now()), name: `field_${prev.length + 1}`, type: 'fullName' },
                    ])
                  }
                  className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
                >
                  <Plus className="h-3 w-3" /> Add Field
                </button>
              </div>
              <div className="space-y-2">
                {fields.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-900/50 p-2 [html.light_&]:border-slate-200 [html.light_&]:bg-white"
                  >
                    <input
                      type="text"
                      value={f.name}
                      onChange={(e) =>
                        setFields((prev) =>
                          prev.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x))
                        )
                      }
                      className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
                    />
                    <select
                      value={f.type}
                      onChange={(e) =>
                        setFields((prev) =>
                          prev.map((x) =>
                            x.id === f.id ? { ...x, type: e.target.value as FieldType } : x
                          )
                        )
                      }
                      className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
                    >
                      {FIELD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    {f.type === 'enum' && (
                      <input
                        type="text"
                        value={f.options ?? ''}
                        onChange={(e) =>
                          setFields((prev) =>
                            prev.map((x) =>
                              x.id === f.id ? { ...x, options: e.target.value } : x
                            )
                          )
                        }
                        placeholder="a,b,c"
                        className="w-28 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
                      />
                    )}
                    {f.type === 'default' && (
                      <input
                        type="text"
                        value={f.defaultValue ?? ''}
                        onChange={(e) =>
                          setFields((prev) =>
                            prev.map((x) =>
                              x.id === f.id ? { ...x, defaultValue: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Default value"
                        className="w-28 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
                      />
                    )}
                    {f.type === 'increment' && (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={f.incrementPrefix ?? ''}
                          onChange={(e) =>
                            setFields((prev) =>
                              prev.map((x) =>
                                x.id === f.id ? { ...x, incrementPrefix: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Prefix"
                          title="Optional prefix (e.g. USR-)"
                          className="w-14 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 font-mono text-[11px] text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
                        />
                        <input
                          type="number"
                          value={f.incrementStart ?? 1}
                          onChange={(e) =>
                            setFields((prev) =>
                              prev.map((x) =>
                                x.id === f.id ? { ...x, incrementStart: Number(e.target.value) } : x
                              )
                            )
                          }
                          title="Start number"
                          className="w-14 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 font-mono text-[11px] text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
                        />
                        <input
                          type="number"
                          value={f.incrementStep ?? 1}
                          onChange={(e) =>
                            setFields((prev) =>
                              prev.map((x) =>
                                x.id === f.id ? { ...x, incrementStep: Number(e.target.value) } : x
                              )
                            )
                          }
                          title="Step"
                          className="w-12 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-1 font-mono text-[11px] text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setFields((prev) => prev.filter((x) => x.id !== f.id))}
                      className="p-1 text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          }
          right={
            <div className="flex h-full min-h-0 flex-col p-3">
              <CodeEditor
                language={format === 'sql' ? 'sql' : format === 'json' ? 'json' : 'text'}
                value={output}
                onChange={() => { }}
                placeholder="Click Generate to create realistic seed data."
                rows={18}
                fullHeight
                className="min-h-0 flex-1"
                ariaLabel="Generated fake data output"
              />
              {onSendToJsonSql && format === 'json' && output.trim() && (
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onSendToJsonSql(output)}
                    className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
                  >
                    Open in JSON → SQL Insert
                  </button>
                </div>
              )}
            </div>
          }
        />
      </div>
    </div>
  );
}
