import {
  Check,
  Copy,
  Pipette,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import { LoadingSpinner } from '../../components/shared/LoadingSpinner';
import { Button, Input, ScrollArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';
import {
  extractDominantPalette,
  makePickedColor,
  type PickedColor,
} from './colorUtils';

interface SavedPalette {
  id: string;
  name: string;
  payload: string;
  createdAt: string;
}

export function ImageColorPickerPanel() {
  const { notify } = useToast();
  const { copiedKey, copy } = useClipboard(1200);
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageName, setImageName] = useState<string>('Sample Gradient');
  const [hoverColor, setHoverColor] = useState<PickedColor | null>(null);
  const [activeColor, setActiveColor] = useState<PickedColor>(() => makePickedColor(79, 70, 229));
  const [pickedColors, setPickedColors] = useState<PickedColor[]>([]);
  const [palette, setPalette] = useState<PickedColor[]>([]);

  // Saved palettes
  const [saved, setSaved] = useState<SavedPalette[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [paletteName, setPaletteName] = useState('');

  const drawSampleCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 640;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 640, 400);
    grad.addColorStop(0, '#4F46E5');
    grad.addColorStop(0.35, '#06B6D4');
    grad.addColorStop(0.7, '#10B981');
    grad.addColorStop(1, '#F59E0B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 400);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(48, 48, 220, 120);
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(460, 220, 90, 0, Math.PI * 2);
    ctx.fill();

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setPalette(extractDominantPalette(imgData.data));
  }, []);

  useEffect(() => {
    if (!imageUrl) {
      drawSampleCanvas();
      return;
    }
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 640) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 400) * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const dominant = extractDominantPalette(imgData.data);
      setPalette(dominant);
      if (dominant[0]) setActiveColor(dominant[0]);
    };
    img.src = imageUrl;
  }, [imageUrl, drawSampleCanvas]);

  const loadImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        notify('Please upload a valid image file', 'error');
        return;
      }
      const nextUrl = URL.createObjectURL(file);
      setImageName(file.name);
      setImageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      notify(`Loaded ${file.name} — click anywhere on the image to pick colors`, 'success');
    },
    [notify]
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const ci of Array.from(items)) {
        if (ci.type.startsWith('image/')) {
          const f = ci.getAsFile();
          if (f) {
            e.preventDefault();
            loadImageFile(new File([f], f.name || `pasted-${Date.now()}.png`, { type: f.type }));
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadImageFile]);

  const sampleCanvasPixel = (clientX: number, clientY: number): PickedColor | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * canvas.height)));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    return makePickedColor(r, g, b);
  };

  const addPickedColor = (color: PickedColor) => {
    setActiveColor(color);
    setPickedColors((prev) =>
      prev.some((c) => c.hex === color.hex) ? prev : [color, ...prev].slice(0, 24)
    );
  };

  const handleNativeEyeDropper = async () => {
    const EyeDropperCtor = (
      window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }
    ).EyeDropper;
    if (!EyeDropperCtor) {
      notify('Browser EyeDropper API not supported — click directly on the image instead', 'info');
      return;
    }
    try {
      const res = await new EyeDropperCtor().open();
      const hex = res.sRGBHex.replace('#', '');
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      addPickedColor(makePickedColor(r, g, b));
    } catch {
      // user cancelled
    }
  };

  const loadSaved = useCallback(async () => {
    try {
      const res = await fetch('/api/image-color-picker/items');
      if (res.ok) {
        const data = (await res.json()) as { items?: SavedPalette[] };
        setSaved(data.items ?? []);
      }
    } catch {
      // ignore offline
    } finally {
      setLoadingSaved(false);
    }
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const handleSavePalette = useCallback(async () => {
    const colorsToSave = pickedColors.length > 0 ? pickedColors : palette;
    if (colorsToSave.length === 0) return;
    const title = paletteName.trim() || `${imageName} Palette`;
    const res = await fetch('/api/image-color-picker/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: title, payload: JSON.stringify(colorsToSave) }),
    });
    if (res.ok) {
      const data = (await res.json()) as { item: SavedPalette };
      setSaved((prev) => [data.item, ...prev]);
      setPaletteName('');
      notify(`Saved palette "${title}"`, 'success');
    }
  }, [pickedColors, palette, paletteName, imageName, notify]);

  useEffect(() => {
    const onSave = (e: Event) => {
      e.preventDefault();
      void handleSavePalette();
    };
    window.addEventListener('devforge:save', onSave);
    return () => window.removeEventListener('devforge:save', onSave);
  }, [handleSavePalette]);

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-zinc-100">
      <CollapsibleSidePanel title="Saved Palettes" widthClass="w-60">
        <div className="space-y-2 border-b border-zinc-800 p-2.5 text-xs">
          <Input
            value={paletteName}
            onChange={(e) => setPaletteName(e.target.value)}
            placeholder="Palette name..."
          />
          <Button size="sm" className="w-full" onClick={() => void handleSavePalette()}>
            <Plus className="h-3.5 w-3.5" />
            Save Palette
          </Button>
        </div>
        <ScrollArea className="flex-1 p-2">
          {loadingSaved ? (
            <LoadingSpinner label="Loading..." />
          ) : saved.length === 0 ? (
            <div className="p-4 text-center text-xs text-zinc-500">No saved palettes yet.</div>
          ) : (
            <div className="space-y-1.5">
              {saved.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    try {
                      const cols = JSON.parse(item.payload) as PickedColor[];
                      if (Array.isArray(cols) && cols.length > 0) {
                        setPickedColors(cols);
                        setActiveColor(cols[0]);
                      }
                    } catch {
                      // ignore
                    }
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-2.5 py-2 text-xs hover:bg-zinc-900"
                >
                  <span className="truncate font-medium">{item.name}</span>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await fetch(`/api/image-color-picker/items/${encodeURIComponent(item.id)}`, {
                        method: 'DELETE',
                      });
                      setSaved((prev) => prev.filter((x) => x.id !== item.id));
                    }}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CollapsibleSidePanel>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Pipette className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-semibold">Image Color Picker</span>
            <span className="text-xs text-zinc-400">({imageName})</span>
          </div>

          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => void handleNativeEyeDropper()}>
              <Pipette className="h-3.5 w-3.5" />
              Screen Eyedropper
            </Button>
            <Button size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Upload Image
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) loadImageFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <ResizableSplit
          defaultRatio={62}
          minLeftPct={30}
          maxLeftPct={80}
          className="min-h-0 flex-1 overflow-hidden"
          left={
            <div
              className="relative flex h-full flex-col items-center justify-center overflow-auto bg-zinc-950 p-4"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) loadImageFile(f);
              }}
            >
              <canvas
                ref={canvasRef}
                onMouseMove={(e) => setHoverColor(sampleCanvasPixel(e.clientX, e.clientY))}
                onMouseLeave={() => setHoverColor(null)}
                onClick={(e) => {
                  const picked = sampleCanvasPixel(e.clientX, e.clientY);
                  if (picked) {
                    addPickedColor(picked);
                    notify(`Picked ${picked.hex}`, 'success');
                  }
                }}
                className="max-h-full max-w-full cursor-crosshair rounded-xl border border-zinc-800 shadow-xl"
              />
              <div className="mt-2 flex items-center gap-3 text-[11px] text-zinc-400">
                <span>Click anywhere on the image to pick a color • Drop or Ctrl+V paste an image</span>
                {hoverColor && (
                  <span className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-zinc-100">
                    <span
                      className="h-3 w-3 rounded-sm border border-zinc-600"
                      style={{ backgroundColor: hoverColor.hex }}
                    />
                    {hoverColor.hex}
                  </span>
                )}
              </div>
            </div>
          }
          right={
            <ScrollArea className="h-full p-4">
              <div className="space-y-4 text-xs">
                {/* Active Color */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
                  <div className="mb-2 font-semibold text-zinc-300">Selected Color</div>
                  <div className="flex items-center gap-3">
                    <div
                      className="h-14 w-14 shrink-0 rounded-xl border border-zinc-700 shadow-inner"
                      style={{ backgroundColor: activeColor.hex }}
                    />
                    <div className="min-w-0 flex-1 space-y-1.5 font-mono text-[11px]">
                      {[
                        { key: 'hex', label: 'HEX', val: activeColor.hex },
                        { key: 'rgb', label: 'RGB', val: activeColor.rgb },
                        { key: 'hsl', label: 'HSL', val: activeColor.hsl },
                      ].map((row) => (
                        <div key={row.key} className="flex items-center justify-between gap-2">
                          <span className="text-zinc-400">
                            {row.label}: <span className="text-zinc-100">{row.val}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void copy(row.val, {
                                key: row.key,
                                toastMessage: `Copied ${row.val}`,
                              })
                            }
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          >
                            {copiedKey === row.key ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Picked Colors */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-zinc-300">
                      Picked Colors ({pickedColors.length})
                    </span>
                    {pickedColors.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickedColors([])}
                        className="text-[11px] text-rose-400 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {pickedColors.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-zinc-800 p-3 text-center text-[11px] text-zinc-500">
                      Click on the image to collect colors here.
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2">
                      {pickedColors.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => {
                            setActiveColor(c);
                            void copy(c.hex, { key: `p-${c.hex}`, toastMessage: `Copied ${c.hex}` });
                          }}
                          className="group flex flex-col items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/40 p-1.5 hover:border-indigo-500/60"
                        >
                          <span
                            className="h-7 w-full rounded border border-zinc-700"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span className="font-mono text-[10px] text-zinc-300">{c.hex}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Dominant Palette */}
                <div>
                  <div className="mb-2 font-semibold text-zinc-300">
                    Auto-Extracted Image Palette ({palette.length})
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {palette.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => {
                          addPickedColor(c);
                          void copy(c.hex, { key: `d-${c.hex}`, toastMessage: `Copied ${c.hex}` });
                        }}
                        className="flex flex-col items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/40 p-1.5 hover:border-indigo-500/60"
                      >
                        <span
                          className="h-7 w-full rounded border border-zinc-700"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span className="font-mono text-[10px] text-zinc-300">{c.hex}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </ScrollArea>
          }
        />
      </div>
    </div>
  );
}
