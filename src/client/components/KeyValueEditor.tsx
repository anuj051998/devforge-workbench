import { Eye, EyeOff, Upload, X } from 'lucide-react';
import { useId, useState } from 'react';
import type { KeyValuePair } from '../../shared/types';
import { VariableHoverTooltip } from './shared/RichTooltip';
import { type EditableColumn, EditableTable } from './shared/EditableTable';

interface KeyValueEditorProps {
  items: KeyValuePair[];
  onChange: (items: KeyValuePair[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  showSecretToggle?: boolean;
  showDescription?: boolean;
  showTypeToggle?: boolean;
  keySuggestions?: string[];
  availableVars?: Record<string, string>;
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
  availableVars,
}: KeyValueEditorProps) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [hoverInfo, setHoverInfo] = useState<{ name: string; rect: DOMRect } | null>(null);
  const listId = useId();

  const columns: EditableColumn<KeyValuePair>[] = [
    {
      key: 'key',
      header: keyPlaceholder,
      render: (item, { patchRow }) => (
        <input
          type="text"
          name={`key-${item.id}`}
          aria-label={keyPlaceholder}
          list={keySuggestions ? listId : undefined}
          value={item.key}
          placeholder={keyPlaceholder}
          onChange={(e) => patchRow({ key: e.target.value })}
          className="w-full rounded bg-transparent px-1.5 py-1 font-mono text-zinc-100 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
        />
      ),
    },
  ];

  if (showTypeToggle) {
    columns.push({
      key: 'type',
      header: 'Type',
      widthClass: 'w-24',
      valign: 'top',
      render: (item, { patchRow }) => (
        <select
          aria-label="Field type"
          value={item.type ?? 'text'}
          onChange={(e) => {
            const nextType = e.target.value as NonNullable<KeyValuePair['type']>;
            patchRow({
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
          <option value="file">File(s)</option>
          <option value="json">JSON</option>
          <option value="number">Number</option>
          <option value="boolean">Boolean</option>
          <option value="xml">XML</option>
          <option value="multiline">Multiline</option>
        </select>
      ),
    });
  }

  columns.push({
    key: 'value',
    header: valuePlaceholder,
    valign: 'top',
    render: (item, { patchRow }) => {
      const isSecret = Boolean(item.secret);
      const isRevealed = Boolean(revealed[item.id]);

      if (showTypeToggle && item.type === 'file') {
        const attached =
          item.files && item.files.length > 0
            ? item.files
            : item.fileName && item.fileBase64
              ? [
                  {
                    fileName: item.fileName,
                    fileMime: item.fileMime || 'application/octet-stream',
                    fileBase64: item.fileBase64,
                  },
                ]
              : [];

        const syncFiles = (nextFiles: typeof attached) => {
          const first = nextFiles[0];
          patchRow({
            files: nextFiles,
            fileName: first?.fileName,
            fileMime: first?.fileMime,
            fileBase64: first?.fileBase64,
            value: nextFiles.map((f) => f.fileName).join(', '),
          });
        };

        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {attached.map((f, idx) => (
              <span
                key={`${f.fileName}-${idx}`}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-200"
              >
                <span className="max-w-36 truncate">{f.fileName}</span>
                <button
                  type="button"
                  title="Remove file"
                  onClick={() => syncFiles(attached.filter((_, i) => i !== idx))}
                  className="text-zinc-500 hover:text-rose-400"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800">
              <Upload className="h-3 w-3 text-indigo-400" />
              <span>{attached.length > 0 ? '+ Add Files' : 'Choose file(s)...'}</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={async (e) => {
                  const picked = Array.from(e.target.files ?? []);
                  if (picked.length === 0) return;
                  const encoded = await Promise.all(
                    picked.map(async (f) => {
                      const buf = await f.arrayBuffer();
                      const bytes = new Uint8Array(buf);
                      let bin = '';
                      for (let i = 0; i < bytes.length; i++) {
                        bin += String.fromCharCode(bytes[i]);
                      }
                      return {
                        fileName: f.name,
                        fileMime: f.type || 'application/octet-stream',
                        fileBase64: btoa(bin),
                      };
                    })
                  );
                  syncFiles([...attached, ...encoded]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        );
      }

      if (showTypeToggle && item.type === 'boolean') {
        return (
          <select
            aria-label={valuePlaceholder}
            value={item.value === 'false' ? 'false' : 'true'}
            onChange={(e) => patchRow({ value: e.target.value })}
            className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 font-mono text-zinc-100"
          >
            <option value="true">true</option>
            <option value="false">false</option>
          </select>
        );
      }

      if (
        showTypeToggle &&
        (item.type === 'json' || item.type === 'xml' || item.type === 'multiline')
      ) {
        return (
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
            onChange={(e) => patchRow({ value: e.target.value })}
            className="w-full rounded border border-zinc-800/80 bg-zinc-950/60 px-1.5 py-1 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
          />
        );
      }

      const hasUnresolvedVar = (() => {
        if (!availableVars || !item.value) return false;
        for (const m of item.value.matchAll(/\{\{([^}]+)\}\}/g)) {
          const name = m[1].trim();
          if (
            !name.startsWith('$') &&
            (!Object.prototype.hasOwnProperty.call(availableVars, name) ||
              availableVars[name] === undefined ||
              availableVars[name] === '')
          ) {
            return true;
          }
        }
        return false;
      })();

      return (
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
            onMouseMove={(e) => {
              if (!availableVars || !item.value) return;
              const m = item.value.match(/\{\{([^}]+)\}\}/);
              if (m) {
                const name = m[1].trim();
                const rect = e.currentTarget.getBoundingClientRect();
                setHoverInfo((prev) => (prev?.name === name ? prev : { name, rect }));
              } else if (hoverInfo) {
                setHoverInfo(null);
              }
            }}
            onMouseLeave={() => setHoverInfo(null)}
            onChange={(e) => patchRow({ value: e.target.value })}
            className={`w-full rounded bg-transparent px-1.5 py-1 font-mono placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none ${
              hasUnresolvedVar ? 'text-rose-400 underline decoration-rose-500/70' : 'text-zinc-100'
            }`}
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
      );
    },
  });

  if (showTypeToggle) {
    columns.push({
      key: 'contentType',
      header: 'Content-Type',
      widthClass: 'w-36',
      valign: 'top',
      render: (item, { patchRow }) => (
        <input
          type="text"
          value={item.contentType ?? ''}
          placeholder={item.type === 'file' ? item.fileMime || 'auto' : 'auto'}
          onChange={(e) => patchRow({ contentType: e.target.value })}
          className="w-full rounded bg-transparent px-1.5 py-1 font-mono text-[11px] text-zinc-300 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
        />
      ),
    });
  }

  if (showDescription) {
    columns.push({
      key: 'description',
      header: 'Description',
      render: (item, { patchRow }) => (
        <input
          type="text"
          name={`desc-${item.id}`}
          aria-label="Description"
          value={item.description ?? ''}
          placeholder="Description"
          onChange={(e) => patchRow({ description: e.target.value })}
          className="w-full rounded bg-transparent px-1.5 py-1 text-zinc-300 placeholder:text-zinc-600 focus:bg-zinc-800/80 focus:outline-none"
        />
      ),
    });
  }

  if (showSecretToggle) {
    columns.push({
      key: 'secret',
      header: 'Secret',
      widthClass: 'w-16',
      align: 'center',
      render: (item, { patchRow }) => (
        <input
          type="checkbox"
          name={`secret-${item.id}`}
          aria-label="Secret"
          checked={Boolean(item.secret)}
          onChange={(e) => patchRow({ secret: e.target.checked })}
          className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-amber-500"
        />
      ),
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <EditableTable
        items={items}
        columns={columns}
        getRowId={(r) => r.id}
        getRowLabel={(r) => r.key}
        isRowEnabled={(r) => r.enabled}
        createEmptyDraft={() => ({
          id: crypto.randomUUID(),
          key: '',
          value: '',
          enabled: false,
          description: '',
          secret: false,
        })}
        hasRowContent={(r) =>
          r.key.trim() !== '' ||
          r.value.trim() !== '' ||
          (r.description ?? '').trim() !== '' ||
          Boolean(r.fileName) ||
          (r.files?.length ?? 0) > 0
        }
        onChange={onChange}
      />
      {keySuggestions && (
        <datalist id={listId}>
          {keySuggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      {hoverInfo && availableVars && (
        <VariableHoverTooltip
          varName={hoverInfo.name}
          rect={hoverInfo.rect}
          availableVars={availableVars}
        />
      )}
    </div>
  );
}
