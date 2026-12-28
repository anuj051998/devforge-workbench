import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Minimize2,
  Palette,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" fill="none">
  <!-- Sample DevForge Badge -->
  <rect x="8" y="8" width="104" height="104" rx="24" fill="#4F46E5"/>
  <path d="M40 42L62 60L40 78" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
  <line x1="66" y1="78" x2="86" y2="78" stroke="#34D399" stroke-width="8" stroke-linecap="round"/>
</svg>`;

function minifySvg(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .trim();
}

function formatSvg(raw: string): string {
  const tokens = raw
    .replace(/>\s+</g, '><')
    .trim()
    .split(/(?=<)|(?<=>)/g)
    .map((t) => t.trim())
    .filter(Boolean);
  let indent = 0;
  const lines: string[] = [];
  for (const token of tokens) {
    if (token.startsWith('</')) {
      indent = Math.max(0, indent - 1);
      lines.push(`${'  '.repeat(indent)}${token}`);
    } else if (token.startsWith('<') && !token.startsWith('<?') && !token.startsWith('<!')) {
      const selfClosing = token.endsWith('/>');
      lines.push(`${'  '.repeat(indent)}${token}`);
      if (!selfClosing) indent += 1;
    } else {
      lines.push(`${'  '.repeat(indent)}${token}`);
    }
  }
  return lines.join('\n');
}

function svgToReactJsx(raw: string): string {
  const attrMap: Record<string, string> = {
    'class=': 'className=',
    'stroke-width=': 'strokeWidth=',
    'stroke-linecap=': 'strokeLinecap=',
    'stroke-linejoin=': 'strokeLinejoin=',
    'stroke-dasharray=': 'strokeDasharray=',
    'stroke-opacity=': 'strokeOpacity=',
    'fill-rule=': 'fillRule=',
    'fill-opacity=': 'fillOpacity=',
    'clip-rule=': 'clipRule=',
    'clip-path=': 'clipPath=',
    'stop-color=': 'stopColor=',
    'stop-opacity=': 'stopOpacity=',
    'xmlns:xlink=': 'xmlnsXlink=',
  };
  let out = raw.replace(/<!--([\s\S]*?)-->/g, '{/* $1 */}');
  for (const [k, v] of Object.entries(attrMap)) {
    out = out.split(k).join(v);
  }
  return out;
}

function parseHexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function relativeLuminance(r: number, g: number, b: number): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(hex1: string, hex2: string): number | null {
  const c1 = parseHexToRgb(hex1);
  const c2 = parseHexToRgb(hex2);
  if (!c1 || !c2) return null;
  const l1 = relativeLuminance(c1.r, c1.g, c1.b);
  const l2 = relativeLuminance(c2.r, c2.g, c2.b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function SvgColorStudio({
  seedSvg,
  seedKey,
}: {
  seedSvg?: string;
  seedKey?: number;
} = {}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'svg' | 'base64' | 'color'>('svg');

  // SVG state
  const [svgInput, setSvgInput] = useState(
    seedSvg && !seedSvg.trim().startsWith('#') ? seedSvg : SAMPLE_SVG
  );

  useEffect(() => {
    if (!seedSvg) return;
    if (/^#[0-9a-f]{3,8}$/i.test(seedSvg.trim())) {
      setTab('color');
      setFgHex(seedSvg.trim().toUpperCase());
    } else {
      setTab('svg');
      setSvgInput(seedSvg);
    }
  }, [seedSvg, seedKey]);
  const [bgMode, setBgMode] = useState<'checker' | 'dark' | 'light'>('checker');
  const [zoom, setZoom] = useState<1 | 2 | 4>(1);
  const svgFileRef = useRef<HTMLInputElement>(null);

  // Image -> Base64 state
  const [imgMeta, setImgMeta] = useState<{
    name: string;
    mime: string;
    sizeBytes: number;
    width: number;
    height: number;
    dataUri: string;
  } | null>(null);
  const imgFileRef = useRef<HTMLInputElement>(null);

  // Color & Contrast state
  const [fgHex, setFgHex] = useState('#F8FAFC');
  const [bgHex, setBgHex] = useState('#4F46E5');

  const svgDataUri = useMemo(() => {
    const trimmed = svgInput.trim();
    if (!trimmed.startsWith('<svg')) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
  }, [svgInput]);

  const svgStats = useMemo(() => {
    const paths = (svgInput.match(/<(path|rect|circle|ellipse|line|polygon|polyline)\b/gi) ?? [])
      .length;
    const vbMatch = svgInput.match(/viewBox=["']([^"']+)["']/i);
    return {
      bytes: new Blob([svgInput]).size,
      elements: paths,
      viewBox: vbMatch?.[1] ?? 'none',
    };
  }, [svgInput]);

  const copyText = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    notify(`Copied ${label}`, 'success');
  };

  const handleSvgUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSvgInput(reader.result);
        notify(`Loaded ${file.name}`, 'success');
      }
    };
    reader.readAsText(file);
  };

  const handleImageUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUri = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUri) return;
      const img = new Image();
      img.onload = () => {
        setImgMeta({
          name: file.name,
          mime: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          width: img.naturalWidth,
          height: img.naturalHeight,
          dataUri,
        });
        notify(`Encoded ${file.name}`, 'success');
      };
      img.onerror = () => {
        setImgMeta({
          name: file.name,
          mime: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          width: 0,
          height: 0,
          dataUri,
        });
      };
      img.src = dataUri;
    };
    reader.readAsDataURL(file);
  };

  const downloadSvgAsPng = () => {
    if (!svgDataUri) {
      notify('Enter valid <svg> markup first', 'error');
      return;
    }
    const img = new Image();
    img.onload = () => {
      const w = Math.max(img.naturalWidth || 256, 128) * zoom;
      const h = Math.max(img.naturalHeight || 256, 128) * zoom;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = 'icon.png';
      a.click();
    };
    img.src = svgDataUri;
  };

  const fgRgb = parseHexToRgb(fgHex);
  const bgRgb = parseHexToRgb(bgHex);
  const fgHsl = fgRgb ? rgbToHsl(fgRgb.r, fgRgb.g, fgRgb.b) : null;
  const bgHsl = bgRgb ? rgbToHsl(bgRgb.r, bgRgb.g, bgRgb.b) : null;
  const ratio = contrastRatio(fgHex, bgHex);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 text-xs text-zinc-200">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          <span className="text-sm font-semibold text-zinc-100">
            SVG, Base64 &amp; Color Studio
          </span>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
          <button
            type="button"
            onClick={() => setTab('svg')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
              tab === 'svg'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            SVG Studio
          </button>
          <button
            type="button"
            onClick={() => setTab('base64')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
              tab === 'base64'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Image → Base64
          </button>
          <button
            type="button"
            onClick={() => setTab('color')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
              tab === 'color'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            Color &amp; Contrast
          </button>
        </div>
      </div>

      {/* Tab 1: SVG Studio */}
      {tab === 'svg' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800 bg-zinc-900/40 px-4 py-2">
            <input
              ref={svgFileRef}
              type="file"
              accept=".svg,image/svg+xml"
              className="hidden"
              onChange={(e) => handleSvgUpload(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => svgFileRef.current?.click()}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
            >
              <Upload className="h-3 w-3" /> Load .svg
            </button>
            <button
              type="button"
              onClick={() => {
                setSvgInput(formatSvg(svgInput));
                notify('Formatted SVG', 'success');
              }}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
            >
              <Wand2 className="h-3 w-3 text-indigo-400" /> Format SVG
            </button>
            <button
              type="button"
              onClick={() => {
                setSvgInput(minifySvg(svgInput));
                notify('Minified SVG', 'success');
              }}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
            >
              <Minimize2 className="h-3 w-3" /> Minify SVG
            </button>
            <button
              type="button"
              onClick={() => copyText(svgDataUri, 'SVG Data URI')}
              disabled={!svgDataUri}
              className="flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-[11px] text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-40"
            >
              <Copy className="h-3 w-3" /> Copy Data URI
            </button>
            <button
              type="button"
              onClick={() => copyText(svgToReactJsx(svgInput), 'React JSX')}
              className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
            >
              <Copy className="h-3 w-3" /> Copy React JSX
            </button>
            <button
              type="button"
              onClick={downloadSvgAsPng}
              disabled={!svgDataUri}
              className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> Export PNG
            </button>

            <div className="ml-auto flex items-center gap-2 text-[11px] text-zinc-400">
              <span>{svgStats.bytes} B</span>
              <span>•</span>
              <span>{svgStats.elements} shapes</span>
              <span>•</span>
              <span>viewBox: {svgStats.viewBox}</span>
            </div>
          </div>

          <ResizableSplit
            defaultRatio={50}
            left={
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
                  <span>SVG Markup</span>
                  <button
                    type="button"
                    onClick={() => setSvgInput(SAMPLE_SVG)}
                    className="text-indigo-400 hover:underline"
                  >
                    Reset Sample
                  </button>
                </div>
                <textarea
                  value={svgInput}
                  onChange={(e) => setSvgInput(e.target.value)}
                  spellCheck={false}
                  placeholder="Paste <svg>...</svg> markup here..."
                  className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none"
                />
              </div>
            }
            right={
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
                  <span>Live Preview</span>
                  <div className="flex items-center gap-1.5">
                    {(['checker', 'dark', 'light'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setBgMode(m)}
                        className={`rounded px-2 py-0.5 capitalize ${
                          bgMode === m
                            ? 'bg-zinc-700 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                    <span className="mx-1 text-zinc-700">|</span>
                    {([1, 2, 4] as const).map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setZoom(z)}
                        className={`rounded px-1.5 py-0.5 ${
                          zoom === z
                            ? 'bg-indigo-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {z}x
                      </button>
                    ))}
                  </div>
                </div>
                <div
                  className={`flex flex-1 items-center justify-center overflow-auto p-6 ${
                    bgMode === 'dark'
                      ? 'bg-zinc-950'
                      : bgMode === 'light'
                        ? 'bg-white'
                        : 'bg-[radial-gradient(#3f3f46_1px,transparent_1px)] [background-size:16px_16px] bg-zinc-900'
                  }`}
                >
                  {svgDataUri ? (
                    <img
                      src={svgDataUri}
                      alt="SVG Preview"
                      style={{ transform: `scale(${zoom})` }}
                      className="max-h-full max-w-full transition-transform"
                    />
                  ) : (
                    <div className="text-zinc-500">Paste valid &lt;svg&gt; markup to preview</div>
                  )}
                </div>
              </div>
            }
          />
        </div>
      )}

      {/* Tab 2: Image -> Base64 */}
      {tab === 'base64' && (
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleImageUpload(e.dataTransfer.files?.[0]);
            }}
            className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-700 bg-zinc-900/30 p-8 text-center hover:border-indigo-500/60"
          >
            <input
              ref={imgFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleImageUpload(e.target.files?.[0])}
            />
            <ImageIcon className="h-8 w-8 text-indigo-400" />
            <p className="text-sm font-medium text-zinc-200">
              Drop an image here or choose a file to encode as Base64 / Data URI
            </p>
            <p className="text-[11px] text-zinc-500">
              Supports PNG, JPEG, WebP, GIF, ICO, and SVG — processed 100% locally in your browser.
            </p>
            <button
              type="button"
              onClick={() => imgFileRef.current?.click()}
              className="mt-1 rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Choose Image
            </button>
          </div>

          {imgMeta && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-100">{imgMeta.name}</span>
                  <span className="font-mono text-zinc-400">
                    {imgMeta.width}×{imgMeta.height} • {(imgMeta.sizeBytes / 1024).toFixed(1)} KB •{' '}
                    {imgMeta.mime}
                  </span>
                </div>
                <div className="flex min-h-40 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950 p-4">
                  <img
                    src={imgMeta.dataUri}
                    alt={imgMeta.name}
                    className="max-h-56 max-w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(imgMeta.dataUri, 'Data URI')}
                    className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
                  >
                    <Copy className="h-3 w-3" /> Copy Data URI
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(imgMeta.dataUri.split(',')[1] ?? '', 'Raw Base64')
                    }
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
                  >
                    <Copy className="h-3 w-3" /> Copy Raw Base64
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(`<img src="${imgMeta.dataUri}" alt="${imgMeta.name}" />`, 'HTML <img>')
                    }
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
                  >
                    <Copy className="h-3 w-3" /> Copy &lt;img&gt;
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(`background-image: url('${imgMeta.dataUri}');`, 'CSS url()')
                    }
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
                  >
                    <Copy className="h-3 w-3" /> Copy CSS
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
                <span className="font-semibold text-zinc-200">
                  Data URI Output ({imgMeta.dataUri.length.toLocaleString()} chars)
                </span>
                <textarea
                  readOnly
                  value={imgMeta.dataUri}
                  className="h-64 resize-none rounded border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[11px] text-zinc-300 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Color & WCAG Contrast */}
      {tab === 'color' && (
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Foreground */}
            <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-100">Foreground (Text)</span>
                <input
                  type="color"
                  value={fgRgb ? fgHex : '#ffffff'}
                  onChange={(e) => setFgHex(e.target.value.toUpperCase())}
                  className="h-7 w-10 cursor-pointer rounded border border-zinc-700 bg-transparent"
                />
              </div>
              <input
                type="text"
                value={fgHex}
                onChange={(e) => setFgHex(e.target.value)}
                className="rounded border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
              />
              {fgRgb && fgHsl && (
                <div className="flex flex-wrap gap-2 font-mono text-[11px] text-zinc-400">
                  <button
                    type="button"
                    onClick={() => copyText(`rgb(${fgRgb.r}, ${fgRgb.g}, ${fgRgb.b})`, 'RGB')}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 hover:text-zinc-100"
                  >
                    rgb({fgRgb.r}, {fgRgb.g}, {fgRgb.b})
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(`hsl(${fgHsl.h}, ${fgHsl.s}%, ${fgHsl.l}%)`, 'HSL')}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 hover:text-zinc-100"
                  >
                    hsl({fgHsl.h}, {fgHsl.s}%, {fgHsl.l}%)
                  </button>
                </div>
              )}
            </div>

            {/* Background */}
            <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-100">Background</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFgHex(bgHex);
                      setBgHex(fgHex);
                    }}
                    className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                  >
                    <ArrowLeftRight className="h-3 w-3" /> Swap
                  </button>
                  <input
                    type="color"
                    value={bgRgb ? bgHex : '#000000'}
                    onChange={(e) => setBgHex(e.target.value.toUpperCase())}
                    className="h-7 w-10 cursor-pointer rounded border border-zinc-700 bg-transparent"
                  />
                </div>
              </div>
              <input
                type="text"
                value={bgHex}
                onChange={(e) => setBgHex(e.target.value)}
                className="rounded border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-100"
              />
              {bgRgb && bgHsl && (
                <div className="flex flex-wrap gap-2 font-mono text-[11px] text-zinc-400">
                  <button
                    type="button"
                    onClick={() => copyText(`rgb(${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b})`, 'RGB')}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 hover:text-zinc-100"
                  >
                    rgb({bgRgb.r}, {bgRgb.g}, {bgRgb.b})
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(`hsl(${bgHsl.h}, ${bgHsl.s}%, ${bgHsl.l}%)`, 'HSL')}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 hover:text-zinc-100"
                  >
                    hsl({bgHsl.h}, {bgHsl.s}%, {bgHsl.l}%)
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Contrast Score & Preview */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div
              style={{ backgroundColor: bgRgb ? bgHex : '#09090b', color: fgRgb ? fgHex : '#f4f4f5' }}
              className="flex flex-col justify-center gap-2 rounded-xl border border-zinc-800 p-6"
            >
              <div className="text-lg font-bold">Live Contrast Preview (18px Bold)</div>
              <p className="text-xs opacity-95">
                Normal body text (12px–14px): The quick brown fox jumps over the lazy dog.
              </p>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  WCAG 2.1 Contrast Ratio
                </span>
                <span className="font-mono text-2xl font-bold text-zinc-100">
                  {ratio !== null ? `${ratio.toFixed(2)} : 1` : 'Invalid HEX'}
                </span>
              </div>
              {ratio !== null && (
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  {[
                    { label: 'AA Normal (≥ 4.5)', pass: ratio >= 4.5 },
                    { label: 'AA Large (≥ 3.0)', pass: ratio >= 3.0 },
                    { label: 'AAA Normal (≥ 7.0)', pass: ratio >= 7.0 },
                    { label: 'AAA Large (≥ 4.5)', pass: ratio >= 4.5 },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`flex items-center justify-between rounded border px-2.5 py-1.5 ${
                        item.pass
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                      }`}
                    >
                      <span>{item.label}</span>
                      <span className="flex items-center gap-1 font-semibold">
                        {item.pass ? <Check className="h-3 w-3" /> : null}
                        {item.pass ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
