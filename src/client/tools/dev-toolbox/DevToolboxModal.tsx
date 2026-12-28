import {
  Check,
  Clock,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { HttpRequestItem } from '../../../shared/types';
import { JsonHighlight } from '../../components/JsonHighlight';
import { AppSelect, Button, Card, CardContent, CardHeader, CardTitle, Checkbox, Dialog, DialogContent, TextArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';

function base64UrlToBytes(input: string): Uint8Array {
  const pad = '='.repeat((4 - (input.length % 4)) % 4);
  const b64 = (input + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function decodeJwtPart(part: string): Record<string, unknown> {
  const bytes = base64UrlToBytes(part);
  const jsonStr = new TextDecoder().decode(bytes);
  return JSON.parse(jsonStr) as Record<string, unknown>;
}

function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  const s = Math.floor(abs / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

function extractJwtFromRequest(req?: HttpRequestItem | null): string {
  if (!req) return '';
  if (req.auth.type === 'bearer' && req.auth.bearerToken?.trim()) {
    return req.auth.bearerToken.trim();
  }
  const authHeader = req.headers.find(
    (h) => h.enabled && h.key.trim().toLowerCase() === 'authorization'
  );
  if (authHeader?.value) {
    return authHeader.value.replace(/^Bearer\s+/i, '').trim();
  }
  return '';
}

export function DevToolboxModal({
  activeRequest,
  onClose,
  inline = false,
  initialTab = 'jwt',
  seedJwt,
  seedKey,
}: {
  activeRequest?: HttpRequestItem | null;
  onClose?: () => void;
  inline?: boolean;
  initialTab?: 'jwt' | 'converters';
  seedJwt?: string;
  seedKey?: number;
}) {
  const [tab, setTab] = useState<'jwt' | 'converters'>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const { copiedKey, copy } = useClipboard(1200);

  // JWT state
  const initialJwt = extractJwtFromRequest(activeRequest);
  const [jwtInput, setJwtInput] = useState(seedJwt || initialJwt);
  const [jwtSecret, setJwtSecret] = useState('');
  const [sigValid, setSigValid] = useState<boolean | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (seedJwt) {
      setTab('jwt');
      setJwtInput(seedJwt);
    }
  }, [seedJwt, seedKey]);

  // Converters state
  const [convKind, setConvKind] = useState<'base64' | 'url' | 'timestamp' | 'hash' | 'json' | 'uuid'>('base64');
  const [convInput, setConvInput] = useState('');
  const [convOutput, setConvOutput] = useState('');
  const [urlSafeB64, setUrlSafeB64] = useState(false);
  const [hashAlg, setHashAlg] = useState<'SHA-256' | 'SHA-512' | 'SHA-1'>('SHA-256');

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const decodedJwt = useMemo(() => {
    const trimmed = jwtInput.trim().replace(/^Bearer\s+/i, '');
    if (!trimmed) return null;
    const parts = trimmed.split('.');
    if (parts.length < 2) {
      return { error: 'Invalid JWT format (expected header.payload.signature)' };
    }
    try {
      const header = decodeJwtPart(parts[0]);
      const payload = decodeJwtPart(parts[1]);
      return {
        header,
        payload,
        signingInput: `${parts[0]}.${parts[1]}`,
        signature: parts[2] ?? '',
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Failed to decode JWT' };
    }
  }, [jwtInput]);

  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      if (!decodedJwt || 'error' in decodedJwt || !decodedJwt.signature || !jwtSecret) {
        setSigValid(null);
        return;
      }
      const alg = String(decodedJwt.header.alg ?? '');
      const hashMap: Record<string, string> = {
        HS256: 'SHA-256',
        HS384: 'SHA-384',
        HS512: 'SHA-512',
      };
      const hashName = hashMap[alg];
      if (!hashName) {
        setSigValid(null);
        return;
      }
      try {
        const enc = new TextEncoder();
        const key = await crypto.subtle.importKey(
          'raw',
          enc.encode(jwtSecret),
          { name: 'HMAC', hash: hashName },
          false,
          ['verify']
        );
        const sigBytes = base64UrlToBytes(decodedJwt.signature);
        const ok = await crypto.subtle.verify(
          'HMAC',
          key,
          sigBytes.buffer as ArrayBuffer,
          enc.encode(decodedJwt.signingInput)
        );
        if (!cancelled) setSigValid(ok);
      } catch {
        if (!cancelled) setSigValid(false);
      }
    };
    void verify();
    return () => {
      cancelled = true;
    };
  }, [decodedJwt, jwtSecret]);

  const copyText = (key: string, text: string) => {
    void copy(text, { key, toastMessage: 'Copied to clipboard' });
  };

  const runEncode = async () => {
    try {
      if (convKind === 'base64') {
        const bytes = new TextEncoder().encode(convInput);
        let bin = '';
        for (const b of bytes) bin += String.fromCharCode(b);
        let b64 = btoa(bin);
        if (urlSafeB64) b64 = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        setConvOutput(b64);
      } else if (convKind === 'url') {
        setConvOutput(encodeURIComponent(convInput));
      } else if (convKind === 'timestamp') {
        const raw = convInput.trim();
        const num = Number(raw);
        if (!Number.isNaN(num) && raw !== '') {
          const ms = raw.length <= 10 ? num * 1000 : num;
          const d = new Date(ms);
          setConvOutput(`ISO: ${d.toISOString()}\nLocal: ${d.toLocaleString()}\nSeconds: ${Math.floor(ms / 1000)}\nMillis: ${ms}`);
        } else {
          const d = new Date(raw);
          if (Number.isNaN(d.getTime())) throw new Error('Invalid date or timestamp');
          setConvOutput(`Seconds: ${Math.floor(d.getTime() / 1000)}\nMillis: ${d.getTime()}\nISO: ${d.toISOString()}`);
        }
      } else if (convKind === 'hash') {
        const digest = await crypto.subtle.digest(hashAlg, new TextEncoder().encode(convInput));
        const hex = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        setConvOutput(hex);
      } else if (convKind === 'json') {
        setConvOutput(JSON.stringify(JSON.parse(convInput), null, 2));
      } else if (convKind === 'uuid') {
        const list = Array.from({ length: 5 }, () => crypto.randomUUID());
        setConvOutput(list.join('\n'));
      }
    } catch (err) {
      setConvOutput(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const runDecode = () => {
    try {
      if (convKind === 'base64') {
        const clean = convInput.trim().replace(/-/g, '+').replace(/_/g, '/');
        const pad = '='.repeat((4 - (clean.length % 4)) % 4);
        const bin = atob(clean + pad);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        setConvOutput(new TextDecoder().decode(bytes));
      } else if (convKind === 'url') {
        setConvOutput(decodeURIComponent(convInput));
      } else if (convKind === 'json') {
        setConvOutput(JSON.stringify(JSON.parse(convInput)));
      }
    } catch (err) {
      setConvOutput(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const expNum =
    decodedJwt && !('error' in decodedJwt) && typeof decodedJwt.payload.exp === 'number'
      ? decodedJwt.payload.exp * 1000
      : null;
  const iatNum =
    decodedJwt && !('error' in decodedJwt) && typeof decodedJwt.payload.iat === 'number'
      ? decodedJwt.payload.iat * 1000
      : null;

  const content = (
    <div
      className={
        inline
          ? 'flex flex-1 flex-col overflow-hidden bg-zinc-950'
          : 'flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl'
      }
    >
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
          <Wrench className="h-4 w-4 text-indigo-400" />
          JWT Decoder &amp; Quick Converters
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setTab('jwt')}
              className={`rounded-md px-2.5 py-1 font-medium ${
                tab === 'jwt' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              JWT Decoder
            </button>
            <button
              type="button"
              onClick={() => setTab('converters')}
              className={`rounded-md px-2.5 py-1 font-medium ${
                tab === 'converters' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Quick Converters
            </button>
          </div>
          {!inline && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {tab === 'jwt' ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-300">Encoded JWT Token</span>
                {activeRequest && extractJwtFromRequest(activeRequest) && (
                  <button
                    type="button"
                    onClick={() => setJwtInput(extractJwtFromRequest(activeRequest))}
                    className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-indigo-300 hover:bg-zinc-800"
                  >
                    <KeyRound className="h-3 w-3" />
                    Load from Active Request
                  </button>
                )}
              </div>

              <textarea
                rows={3}
                value={jwtInput}
                onChange={(e) => setJwtInput(e.target.value)}
                placeholder="Paste a JWT (eyJhbGciOi...) to decode header, payload, and inspect expiry..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 font-mono text-[11px] text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />

              {decodedJwt && 'error' in decodedJwt && (
                <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
                  {decodedJwt.error}
                </div>
              )}

              {decodedJwt && !('error' in decodedJwt) && (
                <>
                  {/* Expiry & Metadata Bar */}
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-2.5">
                    {expNum !== null ? (
                      expNum > nowMs ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Valid · expires in {formatDuration(expNum - nowMs)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-300">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Expired {formatDuration(nowMs - expNum)} ago
                        </span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-zinc-400">
                        <Clock className="h-3 w-3" /> No exp claim
                      </span>
                    )}

                    <span className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                      alg: {String(decodedJwt.header.alg ?? 'none')}
                    </span>

                    {iatNum !== null && (
                      <span className="text-[11px] text-zinc-400">
                        Issued: <span className="font-mono text-zinc-200">{new Date(iatNum).toLocaleString()}</span>
                      </span>
                    )}
                    {expNum !== null && (
                      <span className="text-[11px] text-zinc-400">
                        Expires: <span className="font-mono text-zinc-200">{new Date(expNum).toLocaleString()}</span>
                      </span>
                    )}
                  </div>

                  {/* Decoded Header & Payload */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="flex flex-col rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-semibold text-zinc-300">Header</span>
                        <button
                          type="button"
                          onClick={() =>
                            copyText('hdr', JSON.stringify(decodedJwt.header, null, 2))
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                        >
                          {copiedKey === 'hdr' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          Copy
                        </button>
                      </div>
                      <JsonHighlight code={JSON.stringify(decodedJwt.header, null, 2)} fontSize={11} />
                    </div>

                    <div className="flex flex-col rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-semibold text-zinc-300">Payload (Claims)</span>
                        <button
                          type="button"
                          onClick={() =>
                            copyText('pay', JSON.stringify(decodedJwt.payload, null, 2))
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                        >
                          {copiedKey === 'pay' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          Copy
                        </button>
                      </div>
                      <JsonHighlight code={JSON.stringify(decodedJwt.payload, null, 2)} fontSize={11} />
                    </div>
                  </div>

                  {/* HMAC Signature Verifier */}
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/30 p-2.5">
                    <span className="text-[11px] font-medium text-zinc-400">
                      Verify HMAC Secret ({String(decodedJwt.header.alg ?? 'HS256')}):
                    </span>
                    <input
                      type="text"
                      value={jwtSecret}
                      onChange={(e) => setJwtSecret(e.target.value)}
                      placeholder="Optional HMAC secret..."
                      className="flex-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                    {sigValid === true && (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                        Signature Valid
                      </span>
                    )}
                    {sigValid === false && (
                      <span className="rounded bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-300">
                        Invalid Signature
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['base64', 'Base64'],
                    ['url', 'URL Encode/Decode'],
                    ['timestamp', 'Epoch ↔ ISO'],
                    ['hash', 'SHA Hash'],
                    ['json', 'JSON Pretty/Minify'],
                    ['uuid', 'UUID v4'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setConvKind(k);
                      setConvOutput('');
                    }}
                    className={`rounded-md border px-2.5 py-1 font-medium ${
                      convKind === k
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {/* Left Panel: Input & Controls */}
                <Card className="flex flex-col">
                  <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 py-2">
                    <CardTitle>Input</CardTitle>
                    <div className="flex flex-wrap items-center gap-2">
                      {convKind === 'base64' && (
                        <Checkbox
                          label="URL-Safe"
                          checked={urlSafeB64}
                          onCheckedChange={(v) => setUrlSafeB64(v === true)}
                        />
                      )}
                      {convKind === 'hash' && (
                        <AppSelect
                          ariaLabel="Hash algorithm"
                          value={hashAlg}
                          onValueChange={(v) => setHashAlg(v as 'SHA-256' | 'SHA-512' | 'SHA-1')}
                          options={[
                            { value: 'SHA-256', label: 'SHA-256' },
                            { value: 'SHA-512', label: 'SHA-512' },
                            { value: 'SHA-1', label: 'SHA-1' },
                          ]}
                          className="min-w-[100px]"
                        />
                      )}
                      {convKind === 'timestamp' && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => setConvInput(String(Math.floor(Date.now() / 1000)))}
                        >
                          <RefreshCw className="h-3 w-3" /> Now (Epoch)
                        </Button>
                      )}
                      <Button variant="primary" size="xs" onClick={() => void runEncode()}>
                        {convKind === 'uuid'
                          ? 'Generate 5 UUIDs'
                          : convKind === 'json'
                            ? 'Pretty Print'
                            : convKind === 'hash'
                              ? 'Compute Hash'
                              : convKind === 'timestamp'
                                ? 'Convert'
                                : 'Encode'}
                      </Button>
                      {(convKind === 'base64' || convKind === 'url' || convKind === 'json') && (
                        <Button variant="outline" size="xs" onClick={runDecode}>
                          {convKind === 'json' ? 'Minify' : 'Decode'}
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col p-3">
                    {convKind === 'uuid' ? (
                      <div className="flex min-h-[200px] flex-1 items-center justify-center rounded border border-dashed border-zinc-800 text-[11px] text-zinc-500">
                        Click &ldquo;Generate 5 UUIDs&rdquo; to generate random v4 UUIDs.
                      </div>
                    ) : (
                      <TextArea
                        mono
                        value={convInput}
                        onChange={(e) => setConvInput(e.target.value)}
                        placeholder={
                          convKind === 'timestamp'
                            ? 'Enter Unix timestamp (e.g. 1766167151) or ISO date (2026-12-19T12:00:00Z)...'
                            : 'Enter input text...'
                        }
                        className="min-h-[200px] flex-1 resize-none text-[11px]"
                      />
                    )}
                  </CardContent>
                </Card>

                {/* Right Panel: Output */}
                <Card className="flex flex-col">
                  <CardHeader className="flex-row items-center justify-between gap-2 py-2">
                    <CardTitle>Output</CardTitle>
                    {convOutput && (
                      <Button variant="outline" size="xs" onClick={() => copyText('conv', convOutput)}>
                        {copiedKey === 'conv' ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        Copy Output
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col p-3">
                    {convOutput ? (
                      <pre className="min-h-[200px] flex-1 overflow-auto whitespace-pre-wrap break-all rounded-md border border-zinc-800 bg-zinc-950/60 p-2.5 font-mono text-[11px] text-emerald-300">
                        {convOutput}
                      </pre>
                    ) : (
                      <div className="flex min-h-[200px] flex-1 items-center justify-center rounded border border-dashed border-zinc-800 text-[11px] text-zinc-500">
                        Converted output will appear here.
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </div>
      </div>
  );

  if (inline) return content;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && onClose) onClose(); }}>
      <DialogContent hideClose className="max-w-4xl border-0 bg-transparent p-0 shadow-none">
        {content}
      </DialogContent>
    </Dialog>
  );
}
