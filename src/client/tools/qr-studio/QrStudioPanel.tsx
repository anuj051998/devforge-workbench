import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  QrCode,
  ScanLine,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../../components/ToastProvider';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import { Button, Input, TextArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';

type QrPreset = 'text' | 'wifi' | 'json';

export function QrStudioPanel() {
  const { notify } = useToast();
  const { copiedKey, copy } = useClipboard(1200);
  const fileRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'generate' | 'decode'>('generate');
  const [preset, setPreset] = useState<QrPreset>('text');

  // Generator state
  const [text, setText] = useState('https://anuj051998.github.io/devforge-workbench/');
  const [wifiSsid, setWifiSsid] = useState('MyNetwork');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiAuth, setWifiAuth] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [ecLevel, setEcLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [size, setSize] = useState<number>(280);
  const [fgColor, setFgColor] = useState('#111827');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [svgMarkup, setSvgMarkup] = useState('');
  const [pngDataUrl, setPngDataUrl] = useState('');

  // Decoder state
  const [decodedText, setDecodedText] = useState('');
  const [decodePreviewUrl, setDecodePreviewUrl] = useState('');
  const [decodeError, setDecodeError] = useState('');

  const effectivePayload =
    preset === 'wifi'
      ? `WIFI:T:${wifiAuth};S:${wifiSsid};P:${wifiPass};;`
      : text;

  useEffect(() => {
    let cancelled = false;
    const payload = effectivePayload.trim() || ' ';
    void (async () => {
      try {
        const [svg, png] = await Promise.all([
          QRCode.toString(payload, {
            type: 'svg',
            errorCorrectionLevel: ecLevel,
            width: size,
            margin: 2,
            color: { dark: fgColor, light: bgColor },
          }),
          QRCode.toDataURL(payload, {
            errorCorrectionLevel: ecLevel,
            width: size,
            margin: 2,
            color: { dark: fgColor, light: bgColor },
          }),
        ]);
        if (!cancelled) {
          setSvgMarkup(svg);
          setPngDataUrl(png);
        }
      } catch (err) {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Failed to generate QR code', 'error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [effectivePayload, ecLevel, size, fgColor, bgColor, notify]);

  const decodeFile = useCallback(
    async (file: File) => {
      setDecodeError('');
      setDecodedText('');
      const url = URL.createObjectURL(file);
      setDecodePreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setDecodeError('Canvas 2D context unavailable');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(imgData.data, imgData.width, imgData.height);
        if (result?.data) {
          setDecodedText(result.data);
          notify('QR code decoded successfully', 'success');
        } else {
          setDecodeError('No QR code detected in this image.');
        }
      };
      img.onerror = () => {
        setDecodeError('Could not load image file.');
      };
      img.src = url;
    },
    [notify]
  );

  useEffect(() => {
    if (mode !== 'decode') return;
    const onPaste = (e: ClipboardEvent) => {
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const ci of Array.from(clipItems)) {
        if (ci.type.startsWith('image/')) {
          const f = ci.getAsFile();
          if (f) {
            e.preventDefault();
            void decodeFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [mode, decodeFile]);

  const downloadPng = () => {
    if (!pngDataUrl) return;
    const a = document.createElement('a');
    a.href = pngDataUrl;
    a.download = `qr-code-${Date.now()}.png`;
    a.click();
  };

  const downloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-code-${Date.now()}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-indigo-400" />
          <span className="text-sm font-semibold">QR Code Studio</span>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode('generate')}
            className={`rounded-md px-3 py-1 font-medium transition ${
              mode === 'generate' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Generate
          </button>
          <button
            type="button"
            onClick={() => setMode('decode')}
            className={`rounded-md px-3 py-1 font-medium transition ${
              mode === 'decode' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Read / Decode
          </button>
        </div>
      </div>

      {mode === 'generate' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <CollapsibleSidePanel title="QR Options" widthClass="w-80">
            <div className="space-y-3 overflow-auto p-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-zinc-400">Payload Type</label>
                <div className="flex gap-1">
                  {(['text', 'wifi', 'json'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setPreset(p);
                        if (p === 'json' && !text.trim().startsWith('{')) {
                          setText('{"service":"devforge","env":"local"}');
                        }
                      }}
                      className={`flex-1 rounded border px-2 py-1 capitalize ${
                        preset === p
                          ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                          : 'border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {p === 'text' ? 'URL / Text' : p.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              {preset === 'wifi' ? (
                <div className="space-y-2">
                  <div>
                    <label className="mb-1 block text-zinc-400">Network SSID</label>
                    <Input value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-400">Password</label>
                    <Input
                      type="password"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-400">Security</label>
                    <select
                      value={wifiAuth}
                      onChange={(e) => setWifiAuth(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                      className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200"
                    >
                      <option value="WPA">WPA / WPA2</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">Open (No Password)</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-zinc-400">Content</label>
                  <TextArea
                    rows={5}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Enter URL, text, or JSON..."
                    className="font-mono text-xs"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-zinc-400">Error Correction</label>
                  <select
                    value={ecLevel}
                    onChange={(e) => setEcLevel(e.target.value as 'L' | 'M' | 'Q' | 'H')}
                    className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200"
                  >
                    <option value="L">L (7%)</option>
                    <option value="M">M (15%)</option>
                    <option value="Q">Q (25%)</option>
                    <option value="H">H (30%)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-zinc-400">Size (px)</label>
                  <Input
                    type="number"
                    min={120}
                    max={800}
                    value={size}
                    onChange={(e) => setSize(Math.max(120, Math.min(800, Number(e.target.value) || 280)))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-zinc-400">Foreground</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-zinc-700 bg-transparent"
                    />
                    <span className="font-mono text-[11px]">{fgColor}</span>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-zinc-400">Background</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-zinc-700 bg-transparent"
                    />
                    <span className="font-mono text-[11px]">{bgColor}</span>
                  </div>
                </div>
              </div>
            </div>
          </CollapsibleSidePanel>

          <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-auto p-6">
            {pngDataUrl && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 shadow-xl">
                <img
                  src={pngDataUrl}
                  alt="Generated QR Code"
                  style={{ width: Math.min(size, 360), height: Math.min(size, 360) }}
                  className="rounded-lg"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={downloadPng} disabled={!pngDataUrl}>
                <Download className="h-3.5 w-3.5" />
                Download PNG
              </Button>
              <Button size="sm" variant="secondary" onClick={downloadSvg} disabled={!svgMarkup}>
                <Download className="h-3.5 w-3.5" />
                Download SVG
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!svgMarkup}
                onClick={() =>
                  void copy(svgMarkup, { key: 'qr-svg', toastMessage: 'Copied SVG markup' })
                }
              >
                {copiedKey === 'qr-svg' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy SVG
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-4 overflow-auto p-6"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) void decodeFile(f);
          }}
        >
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex max-w-md flex-col items-center gap-2.5 rounded-2xl border-2 border-dashed border-zinc-800 bg-zinc-900/30 p-8 text-center transition hover:border-indigo-500/60"
          >
            <ScanLine className="h-7 w-7 text-indigo-400" />
            <div className="text-sm font-semibold">Drop a QR image, click to upload, or press Ctrl+V</div>
            <div className="text-xs text-zinc-400">Decodes QR codes 100% locally using jsQR.</div>
            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white">
              <Upload className="h-3.5 w-3.5" /> Choose Image
            </span>
          </button>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void decodeFile(f);
              e.target.value = '';
            }}
          />

          {decodePreviewUrl && (
            <img
              src={decodePreviewUrl}
              alt="QR decode preview"
              className="max-h-48 rounded-lg border border-zinc-800 object-contain"
            />
          )}

          {decodeError && <div className="text-xs text-rose-400">{decodeError}</div>}

          {decodedText && (
            <div className="w-full max-w-lg space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-300">Decoded Payload</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void copy(decodedText, { key: 'qr-decoded', toastMessage: 'Copied decoded text' })
                  }
                >
                  {copiedKey === 'qr-decoded' ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-zinc-100">
                {decodedText}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
