import imageCompression from 'browser-image-compression';
import {
  Check,
  Copy,
  Download,
  ImageDown,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useContextProvider } from '../../components/ContextMenuProvider';
import { useToast } from '../../components/ToastProvider';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import { LoadingSpinner } from '../../components/shared/LoadingSpinner';
import { Badge, Button, Input, ScrollArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';

interface CompressedImageItem {
  id: string;
  file: File;
  name: string;
  originalSize: number;
  originalType: string;
  originalUrl: string;
  compressedFile: File | null;
  compressedSize: number | null;
  compressedUrl: string | null;
  status: 'pending' | 'compressing' | 'done' | 'error';
  error?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function outputExt(mime: string, originalName: string): string {
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  const parts = originalName.split('.');
  return parts.length > 1 ? parts[parts.length - 1] : 'png';
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

async function buildStoreZip(files: Array<{ name: string; data: Uint8Array }>): Promise<Blob> {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // store
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(local, f.data);
    centralParts.push(central);
    offset += local.length + f.data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], {
    type: 'application/zip',
  });
}

export function ImageCompressorPanel() {
  const { notify } = useToast();
  const { copiedKey, copy } = useClipboard(1200);
  const { getContextMenuProps } = useContextProvider();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<CompressedImageItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [dragOver, setDragOver] = useState(false);

  // Compression settings
  const [maxSizeKb, setMaxSizeKb] = useState<number>(300);
  const [quality, setQuality] = useState<number>(80);
  const [maxDimension, setMaxDimension] = useState<number>(1920);
  const [outputFormat, setOutputFormat] = useState<'original' | 'image/webp' | 'image/jpeg' | 'image/png'>('image/webp');
  const [compressingAll, setCompressingAll] = useState(false);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? items[0] ?? null,
    [items, selectedId]
  );

  // Cleanup object URLs on unmount
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.originalUrl);
        if (item.compressedUrl) URL.revokeObjectURL(item.compressedUrl);
      }
    };
  }, []);

  const compressOne = useCallback(
    async (item: CompressedImageItem): Promise<CompressedImageItem> => {
      try {
        const targetMime =
          outputFormat === 'original' ? item.originalType || 'image/jpeg' : outputFormat;
        const options = {
          maxSizeMB: Math.max(0.01, maxSizeKb / 1024),
          maxWidthOrHeight: maxDimension > 0 ? maxDimension : undefined,
          initialQuality: Math.min(1, Math.max(0.05, quality / 100)),
          fileType: targetMime,
          useWebWorker: typeof Worker !== 'undefined',
        };
        const compressed = await imageCompression(item.file, options);
        if (item.compressedUrl) URL.revokeObjectURL(item.compressedUrl);
        const compressedUrl = URL.createObjectURL(compressed);
        return {
          ...item,
          compressedFile: compressed,
          compressedSize: compressed.size,
          compressedUrl,
          status: 'done',
          error: undefined,
        };
      } catch (err) {
        return {
          ...item,
          status: 'error',
          error: err instanceof Error ? err.message : 'Compression failed',
        };
      }
    },
    [maxSizeKb, maxDimension, quality, outputFormat]
  );

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) {
        notify('Please select valid image files (PNG, JPEG, WebP, GIF, etc.)', 'error');
        return;
      }

      const newItems: CompressedImageItem[] = files.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        originalSize: file.size,
        originalType: file.type,
        originalUrl: URL.createObjectURL(file),
        compressedFile: null,
        compressedSize: null,
        compressedUrl: null,
        status: 'compressing',
      }));

      setItems((prev) => [...newItems, ...prev]);
      setSelectedId((prev) => prev || newItems[0].id);

      for (const item of newItems) {
        const result = await compressOne(item);
        setItems((prev) => prev.map((x) => (x.id === result.id ? result : x)));
      }
      notify(`Compressed ${newItems.length} image${newItems.length > 1 ? 's' : ''}`, 'success');
    },
    [compressOne, notify]
  );

  // Support Ctrl+V pasting screenshots / images directly
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files: File[] = [];
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const ci of Array.from(clipItems)) {
        if (ci.type.startsWith('image/')) {
          const f = ci.getAsFile();
          if (f) {
            files.push(
              new File([f], f.name || `pasted-${Date.now()}.png`, { type: f.type })
            );
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void addFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  const handleDownloadAllZip = async () => {
    const ready = items.filter((i) => i.compressedFile);
    if (ready.length === 0) return;
    const entries = await Promise.all(
      ready.map(async (item) => {
        const ext = outputExt(item.compressedFile!.type, item.name);
        const baseName = item.name.replace(/\.[^.]+$/, '');
        return {
          name: `${baseName}-compressed.${ext}`,
          data: new Uint8Array(await item.compressedFile!.arrayBuffer()),
        };
      })
    );
    const blob = await buildStoreZip(entries);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `compressed-images-${Date.now()}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Downloaded ${entries.length} images as ZIP`, 'success');
  };

  const handleRecompressAll = async () => {
    if (items.length === 0) return;
    setCompressingAll(true);
    setItems((prev) => prev.map((x) => ({ ...x, status: 'compressing' })));
    try {
      for (const item of items) {
        const result = await compressOne(item);
        setItems((prev) => prev.map((x) => (x.id === result.id ? result : x)));
      }
      notify('Re-compressed all images with updated settings', 'success');
    } finally {
      setCompressingAll(false);
    }
  };

  const handleDownload = (item: CompressedImageItem) => {
    if (!item.compressedUrl || !item.compressedFile) return;
    const ext = outputExt(item.compressedFile.type, item.name);
    const baseName = item.name.replace(/\.[^.]+$/, '');
    const a = document.createElement('a');
    a.href = item.compressedUrl;
    a.download = `${baseName}-compressed.${ext}`;
    a.click();
  };

  const handleCopyDataUri = async (item: CompressedImageItem) => {
    if (!item.compressedFile) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void copy(reader.result, { key: `uri-${item.id}`, toastMessage: 'Copied compressed Data URI' });
      }
    };
    reader.readAsDataURL(item.compressedFile);
  };

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.originalUrl);
        if (target.compressedUrl) URL.revokeObjectURL(target.compressedUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const totals = useMemo(() => {
    let orig = 0;
    let comp = 0;
    for (const item of items) {
      if (item.compressedSize !== null) {
        orig += item.originalSize;
        comp += item.compressedSize;
      }
    }
    const savedPct = orig > 0 ? Math.round(((orig - comp) / orig) * 100) : 0;
    return { orig, comp, savedPct };
  }, [items]);

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Header / Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <ImageDown className="h-4 w-4 text-indigo-400" />
          <span className="text-sm font-semibold">Image Size Reducer</span>
          {items.length > 0 && totals.orig > 0 && (
            <Badge variant="success" className="text-[10px]">
              {formatBytes(totals.orig)} → {formatBytes(totals.comp)} ({totals.savedPct}% saved)
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1">
            <span className="text-zinc-400">Max KB:</span>
            <Input
              type="number"
              min={10}
              max={10240}
              value={maxSizeKb}
              onChange={(e) => setMaxSizeKb(Math.max(10, Number(e.target.value) || 100))}
              className="h-6 w-16 border-0 bg-transparent px-1 text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1">
            <span className="text-zinc-400">Quality:</span>
            <input
              type="range"
              min={10}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-20 accent-indigo-500"
            />
            <span className="w-8 font-mono text-[11px]">{quality}%</span>
          </div>

          <select
            value={maxDimension}
            onChange={(e) => setMaxDimension(Number(e.target.value))}
            aria-label="Max dimension"
            className="h-8 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200"
          >
            <option value={0}>Original Dimensions</option>
            <option value={1920}>Max 1920px</option>
            <option value={1280}>Max 1280px</option>
            <option value={800}>Max 800px</option>
            <option value={512}>Max 512px</option>
          </select>

          <select
            value={outputFormat}
            onChange={(e) =>
              setOutputFormat(
                e.target.value as 'original' | 'image/webp' | 'image/jpeg' | 'image/png'
              )
            }
            aria-label="Output format"
            className="h-8 rounded-md border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200"
          >
            <option value="image/webp">WebP (Smallest)</option>
            <option value="image/jpeg">JPEG</option>
            <option value="image/png">PNG</option>
            <option value="original">Keep Original</option>
          </select>

          <Button size="sm" variant="secondary" onClick={handleRecompressAll} disabled={items.length === 0 || compressingAll}>
            <RefreshCw className={`h-3.5 w-3.5 ${compressingAll ? 'animate-spin' : ''}`} />
            Re-compress
          </Button>

          {items.some((i) => i.compressedFile) && (
            <Button size="sm" variant="secondary" onClick={() => void handleDownloadAllZip()}>
              <Download className="h-3.5 w-3.5" />
              Download ZIP
            </Button>
          )}

          <Button size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" />
            Add Images
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Main Content */}
      <div
        className="flex min-h-0 flex-1 overflow-hidden"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files.length > 0) {
            void addFiles(e.dataTransfer.files);
          }
        }}
      >
        {items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`flex max-w-md flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
                dragOver
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-zinc-800 bg-zinc-900/30 hover:border-zinc-700'
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                <ImageDown className="h-6 w-6" />
              </div>
              <div className="text-sm font-semibold text-zinc-100">
                Drop images here or click to browse
              </div>
              <p className="text-xs text-zinc-400">
                Compress PNG, JPEG, WebP, or GIF locally in your browser. Zero uploads—100% private.
              </p>
              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                {[100, 250, 500, 1024].map((kb) => (
                  <span
                    key={kb}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMaxSizeKb(kb);
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[10px] ${
                      maxSizeKb === kb
                        ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                        : 'border-zinc-800 text-zinc-400'
                    }`}
                  >
                    Target {kb >= 1024 ? '1 MB' : `${kb} KB`}
                  </span>
                ))}
              </div>
            </button>
          </div>
        ) : (
          <>
            {/* Queue list */}
            <CollapsibleSidePanel title={`Images (${items.length})`} widthClass="w-72">
              <div className="flex items-center justify-end border-b border-zinc-800 px-3 py-1.5 text-xs text-zinc-400">
                <button
                  type="button"
                  onClick={() => {
                    for (const item of items) {
                      URL.revokeObjectURL(item.originalUrl);
                      if (item.compressedUrl) URL.revokeObjectURL(item.compressedUrl);
                    }
                    setItems([]);
                    setSelectedId('');
                  }}
                  className="text-[11px] text-rose-400 hover:underline"
                >
                  Clear All
                </button>
              </div>
              <ScrollArea className="flex-1">
                <div className="divide-y divide-zinc-800/70">
                  {items.map((item) => {
                    const active = selectedItem?.id === item.id;
                    const savedPct =
                      item.compressedSize !== null && item.originalSize > 0
                        ? Math.round(((item.originalSize - item.compressedSize) / item.originalSize) * 100)
                        : null;
                    return (
                      <div
                        key={item.id}
                        {...getContextMenuProps([
                          {
                            title: item.name,
                            items: [
                              {
                                id: `dl-${item.id}`,
                                label: 'Download Compressed',
                                onClick: () => handleDownload(item),
                              },
                              {
                                id: `uri-${item.id}`,
                                label: 'Copy Data URI',
                                onClick: () => void handleCopyDataUri(item),
                              },
                              {
                                id: `rm-${item.id}`,
                                label: 'Remove',
                                danger: true,
                                onClick: () => handleRemove(item.id),
                              },
                            ],
                          },
                        ])}
                        onClick={() => setSelectedId(item.id)}
                        className={`flex cursor-pointer items-center gap-2.5 px-3 py-2.5 transition-colors ${
                          active ? 'bg-indigo-500/10' : 'hover:bg-zinc-900/60'
                        }`}
                      >
                        <img
                          src={item.compressedUrl || item.originalUrl}
                          alt={item.name}
                          className="h-9 w-9 shrink-0 rounded border border-zinc-800 bg-zinc-900 object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-zinc-200">{item.name}</div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-400">
                            <span>{formatBytes(item.originalSize)}</span>
                            {item.status === 'compressing' ? (
                              <span className="text-indigo-400">Compressing...</span>
                            ) : item.compressedSize !== null ? (
                              <>
                                <span>→</span>
                                <span className="font-semibold text-emerald-400">
                                  {formatBytes(item.compressedSize)}
                                </span>
                                {savedPct !== null && (
                                  <span className="rounded bg-emerald-500/15 px-1 text-emerald-400">
                                    -{savedPct}%
                                  </span>
                                )}
                              </>
                            ) : item.error ? (
                              <span className="text-rose-400">{item.error}</span>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemove(item.id);
                          }}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                          title="Remove"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            </CollapsibleSidePanel>

            {/* Side-by-side comparison */}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden p-4">
              {selectedItem && (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-medium text-zinc-300">{selectedItem.name}</div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!selectedItem.compressedFile}
                        onClick={() => void handleCopyDataUri(selectedItem)}
                      >
                        {copiedKey === `uri-${selectedItem.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy Data URI
                      </Button>
                      <Button
                        size="sm"
                        disabled={!selectedItem.compressedUrl}
                        onClick={() => handleDownload(selectedItem)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Button>
                    </div>
                  </div>

                  <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/40">
                      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 text-xs">
                        <span className="font-medium text-zinc-300">Original</span>
                        <span className="font-mono text-zinc-400">
                          {formatBytes(selectedItem.originalSize)}
                        </span>
                      </div>
                      <div className="flex flex-1 items-center justify-center overflow-auto p-4">
                        <img
                          src={selectedItem.originalUrl}
                          alt="Original"
                          className="max-h-full max-w-full rounded object-contain"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/40">
                      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 text-xs">
                        <span className="font-medium text-zinc-300">Compressed</span>
                        <span className="font-mono text-emerald-400">
                          {selectedItem.compressedSize !== null
                            ? formatBytes(selectedItem.compressedSize)
                            : '—'}
                        </span>
                      </div>
                      <div className="flex flex-1 items-center justify-center overflow-auto p-4">
                        {selectedItem.status === 'compressing' ? (
                          <LoadingSpinner label="Compressing image..." />
                        ) : selectedItem.compressedUrl ? (
                          <img
                            src={selectedItem.compressedUrl}
                            alt="Compressed"
                            className="max-h-full max-w-full rounded object-contain"
                          />
                        ) : (
                          <div className="text-xs text-rose-400">
                            {selectedItem.error || 'Waiting...'}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
