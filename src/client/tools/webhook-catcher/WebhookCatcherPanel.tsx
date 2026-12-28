import {
  Check,
  Copy,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Webhook,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { WebhookBin, WebhookCapture } from '../../../shared/workbenchTypes';
import { api } from '../../api';
import { useContextProvider } from '../../components/ContextMenuProvider';
import { useToast } from '../../components/ToastProvider';
import { CollapsibleSidePanel } from '../../components/shared/CollapsibleSidePanel';
import { JsonViewer } from '../../components/shared/JsonViewer';
import { LoadingSpinner } from '../../components/shared/LoadingSpinner';
import { Badge, Button, Input, ScrollArea, TextArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function methodBadgeClass(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'POST':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    case 'PUT':
    case 'PATCH':
      return 'bg-sky-500/15 text-sky-400 border-sky-500/30';
    case 'DELETE':
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    default:
      return 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30';
  }
}

export function WebhookCatcherPanel({
  onOpenInJsonPreview,
}: {
  onOpenInJsonPreview?: (jsonText: string) => void;
} = {}) {
  const { notify } = useToast();
  const { copiedKey, copy } = useClipboard(1200);
  const { getContextMenuProps } = useContextProvider();

  const [bins, setBins] = useState<WebhookBin[]>([]);
  const [selectedBinId, setSelectedBinId] = useState<string>('');
  const [captures, setCaptures] = useState<WebhookCapture[]>([]);
  const [selectedCaptureId, setSelectedCaptureId] = useState<string>('');
  const [loadingBins, setLoadingBins] = useState(true);
  const [loadingCaptures, setLoadingCaptures] = useState(false);
  const [autoPoll, setAutoPoll] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [inspectorTab, setInspectorTab] = useState<'body' | 'headers' | 'query' | 'settings'>('body');

  // New bin form
  const [showNewBin, setShowNewBin] = useState(false);
  const [newBinName, setNewBinName] = useState('');
  const [newBinSlug, setNewBinSlug] = useState('');
  const [newBinSecret, setNewBinSecret] = useState('');

  // Bin settings draft
  const [draftStatus, setDraftStatus] = useState('200');
  const [draftBody, setDraftBody] = useState('{"ok":true,"received":true}');
  const [draftSecret, setDraftSecret] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Replay
  const [replayUrl, setReplayUrl] = useState('http://127.0.0.1:4310/api/health');
  const [replaying, setReplaying] = useState(false);
  const [replayResult, setReplayResult] = useState<{
    status: number;
    statusText: string;
    durationMs: number;
    body: string;
  } | null>(null);

  const selectedBin = useMemo(
    () => bins.find((b) => b.id === selectedBinId) ?? bins[0] ?? null,
    [bins, selectedBinId]
  );

  const loadBins = useCallback(async () => {
    try {
      const res = await api.listWebhookBins();
      setBins(res.bins);
      setSelectedBinId((prev) => (prev && res.bins.some((b) => b.id === prev) ? prev : res.bins[0]?.id ?? ''));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load webhook bins', 'error');
    } finally {
      setLoadingBins(false);
    }
  }, [notify]);

  const loadCaptures = useCallback(async (binId: string, silent = false) => {
    if (!binId) return;
    if (!silent) setLoadingCaptures(true);
    try {
      const res = await api.listWebhookCaptures(binId);
      setCaptures(res.captures);
      setSelectedCaptureId((prev) =>
        prev && res.captures.some((c) => c.id === prev) ? prev : res.captures[0]?.id ?? ''
      );
    } catch (err) {
      if (!silent) {
        notify(err instanceof Error ? err.message : 'Failed to load webhook captures', 'error');
      }
    } finally {
      if (!silent) setLoadingCaptures(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadBins();
  }, [loadBins]);

  useEffect(() => {
    if (!selectedBin) return;
    setDraftStatus(String(selectedBin.statusCode));
    setDraftBody(selectedBin.responseBody);
    setDraftSecret(selectedBin.secret ?? '');
    void loadCaptures(selectedBin.id);
  }, [selectedBin?.id, loadCaptures]);

  useEffect(() => {
    if (!autoPoll || !selectedBin) return;
    const id = setInterval(() => {
      void loadCaptures(selectedBin.id, true);
    }, 2500);
    return () => clearInterval(id);
  }, [autoPoll, selectedBin?.id, loadCaptures]);

  const filteredCaptures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return captures.filter((c) => {
      if (methodFilter !== 'ALL' && c.method.toUpperCase() !== methodFilter) return false;
      if (!q) return true;
      return (
        c.path.toLowerCase().includes(q) ||
        c.body.toLowerCase().includes(q) ||
        JSON.stringify(c.headers).toLowerCase().includes(q) ||
        JSON.stringify(c.query).toLowerCase().includes(q)
      );
    });
  }, [captures, searchQuery, methodFilter]);

  const selectedCapture = useMemo(
    () => filteredCaptures.find((c) => c.id === selectedCaptureId) ?? filteredCaptures[0] ?? null,
    [filteredCaptures, selectedCaptureId]
  );

  const webhookUrl = useMemo(() => {
    if (!selectedBin) return '';
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'http://127.0.0.1:4310';
    return `${origin}/hooks/${selectedBin.slug}`;
  }, [selectedBin]);

  const handleCreateBin = async () => {
    if (!newBinName.trim()) {
      notify('Bin name is required', 'error');
      return;
    }
    try {
      const res = await api.createWebhookBin({
        name: newBinName.trim(),
        slug: newBinSlug.trim() || undefined,
        secret: newBinSecret.trim() || undefined,
      });
      setBins((prev) => [res.bin, ...prev]);
      setSelectedBinId(res.bin.id);
      setNewBinName('');
      setNewBinSlug('');
      setNewBinSecret('');
      setShowNewBin(false);
      notify(`Created bin "${res.bin.name}"`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create bin', 'error');
    }
  };

  const handleSaveSettings = useCallback(async () => {
    if (!selectedBin) return;
    setSavingSettings(true);
    try {
      const code = Number(draftStatus);
      const res = await api.updateWebhookBin(selectedBin.id, {
        statusCode: Number.isFinite(code) ? code : 200,
        responseBody: draftBody,
        secret: draftSecret,
      });
      setBins((prev) => prev.map((b) => (b.id === res.bin.id ? res.bin : b)));
      notify('Webhook bin settings saved', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save bin settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  }, [selectedBin, draftStatus, draftBody, draftSecret, notify]);

  useEffect(() => {
    const onSave = (e: Event) => {
      if (inspectorTab === 'settings' && selectedBin) {
        e.preventDefault();
        void handleSaveSettings();
      }
    };
    window.addEventListener('devforge:save', onSave);
    return () => window.removeEventListener('devforge:save', onSave);
  }, [inspectorTab, selectedBin, handleSaveSettings]);

  const handleSendTestWebhook = async () => {
    if (!selectedBin) return;
    try {
      await fetch(`/hooks/${selectedBin.slug}?source=devforge-test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-DevForge-Event': 'webhook.test',
        },
        body: JSON.stringify({
          event: 'invoice.paid',
          timestamp: new Date().toISOString(),
          data: { id: 'inv_1042', amount: 4900, currency: 'usd' },
        }),
      });
      await loadCaptures(selectedBin.id, true);
      notify('Test webhook sent & captured', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send test webhook', 'error');
    }
  };

  const handleReplay = async () => {
    if (!selectedCapture || !replayUrl.trim()) return;
    setReplaying(true);
    setReplayResult(null);
    try {
      const res = await api.replayWebhookCapture(selectedCapture.id, replayUrl.trim());
      setReplayResult(res);
      notify(`Replayed -> HTTP ${res.status} (${res.durationMs} ms)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Replay failed', 'error');
    } finally {
      setReplaying(false);
    }
  };

  if (loadingBins) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <LoadingSpinner label="Loading Webhook Catcher..." />
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-zinc-100">
      <CollapsibleSidePanel title="Webhook Bins" widthClass="w-64">
        <div className="flex h-full flex-col gap-2 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Endpoints ({bins.length})
            </span>
            <Button size="sm" variant="secondary" onClick={() => setShowNewBin((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />
              New Bin
            </Button>
          </div>

          {showNewBin && (
            <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5 text-xs">
              <Input
                placeholder="Bin name (e.g. Stripe Events)"
                value={newBinName}
                onChange={(e) => setNewBinName(e.target.value)}
              />
              <Input
                placeholder="Custom slug (optional)"
                value={newBinSlug}
                onChange={(e) => setNewBinSlug(e.target.value)}
              />
              <Input
                placeholder="HMAC secret (optional)"
                value={newBinSecret}
                onChange={(e) => setNewBinSecret(e.target.value)}
              />
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => setShowNewBin(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleCreateBin}>
                  Create
                </Button>
              </div>
            </div>
          )}

          <ScrollArea className="flex-1">
            <div className="space-y-1">
              {bins.map((bin) => {
                const active = selectedBin?.id === bin.id;
                return (
                  <div
                    key={bin.id}
                    {...getContextMenuProps([
                      {
                        title: bin.name,
                        items: [
                          {
                            id: `copy-bin-${bin.id}`,
                            label: 'Copy Webhook URL',
                            onClick: () =>
                              void copy(`${window.location.origin}/hooks/${bin.slug}`, {
                                key: `bin-${bin.id}`,
                              }),
                          },
                          {
                            id: `del-bin-${bin.id}`,
                            label: 'Delete Bin',
                            danger: true,
                            onClick: async () => {
                              await api.deleteWebhookBin(bin.id);
                              await loadBins();
                            },
                          },
                        ],
                      },
                    ])}
                    onClick={() => setSelectedBinId(bin.id)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-2 transition-colors ${
                      active
                        ? 'border-indigo-500/60 bg-indigo-500/10 text-zinc-100'
                        : 'border-zinc-800/80 bg-zinc-900/40 text-zinc-300 hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-medium">{bin.name}</span>
                      <Badge variant="neutral" className="text-[10px]">
                        {bin.statusCode}
                      </Badge>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                      /hooks/{bin.slug}
                    </div>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </div>
      </CollapsibleSidePanel>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {selectedBin && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Webhook className="h-4 w-4 shrink-0 text-indigo-400" />
              <span className="truncate text-sm font-semibold">{selectedBin.name}</span>
              <code className="truncate rounded bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                {webhookUrl}
              </code>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void copy(webhookUrl, { key: 'url' })}
                title="Copy webhook URL"
              >
                {copiedKey === 'url' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400">
                <input
                  type="checkbox"
                  checked={autoPoll}
                  onChange={(e) => setAutoPoll(e.target.checked)}
                  className="rounded border-zinc-700"
                />
                Auto-refresh
              </label>
              <Button size="sm" variant="secondary" onClick={handleSendTestWebhook}>
                <Send className="h-3.5 w-3.5" />
                Send Test
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void loadCaptures(selectedBin.id)}
                title="Refresh captures"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingCaptures ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await api.clearWebhookCaptures(selectedBin.id);
                  setCaptures([]);
                  setSelectedCaptureId('');
                  notify('Cleared captured webhooks', 'info');
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                Clear
              </Button>
            </div>
          </div>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Captures list */}
          <div className="flex w-80 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950/60">
            <div className="space-y-2 border-b border-zinc-800 p-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter path, headers, body..."
                  className="pl-8 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {['ALL', 'POST', 'GET', 'PUT', 'DELETE'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethodFilter(m)}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                      methodFilter === m
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <ScrollArea className="flex-1">
              {loadingCaptures && captures.length === 0 ? (
                <div className="p-4">
                  <LoadingSpinner label="Loading requests..." />
                </div>
              ) : filteredCaptures.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No webhooks captured yet. Send any HTTP request to <code className="text-zinc-300">{webhookUrl}</code> or click <strong>Send Test</strong>.
                </div>
              ) : (
                <div className="divide-y divide-zinc-800/70">
                  {filteredCaptures.map((cap) => {
                    const active = selectedCapture?.id === cap.id;
                    return (
                      <button
                        key={cap.id}
                        type="button"
                        onClick={() => setSelectedCaptureId(cap.id)}
                        className={`w-full px-3 py-2.5 text-left transition-colors ${
                          active ? 'bg-indigo-500/10' : 'hover:bg-zinc-900/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${methodBadgeClass(
                              cap.method
                            )}`}
                          >
                            {cap.method}
                          </span>
                          <span className="text-[10px] text-zinc-500">
                            {new Date(cap.receivedAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="mt-1 truncate font-mono text-[11px] text-zinc-200">
                          {cap.path}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500">
                          <span>{formatBytes(cap.sizeBytes)}</span>
                          {cap.hmacValid === true && (
                            <span className="flex items-center gap-0.5 text-emerald-400">
                              <ShieldCheck className="h-3 w-3" /> HMAC OK
                            </span>
                          )}
                          {cap.hmacValid === false && (
                            <span className="flex items-center gap-0.5 text-rose-400">
                              <ShieldAlert className="h-3 w-3" /> HMAC Fail
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>

          {/* Detail inspector */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2">
              <div className="flex items-center gap-1">
                {(['body', 'headers', 'query', 'settings'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setInspectorTab(t)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                      inspectorTab === t
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                    }`}
                  >
                    {t === 'settings' ? 'Bin Settings' : t}
                  </button>
                ))}
              </div>

              {selectedCapture && inspectorTab !== 'settings' && (
                <div className="flex items-center gap-1.5">
                  <Input
                    value={replayUrl}
                    onChange={(e) => setReplayUrl(e.target.value)}
                    placeholder="Replay target URL"
                    className="h-7 w-64 font-mono text-[11px]"
                  />
                  <Button size="sm" onClick={handleReplay} disabled={replaying}>
                    <Play className="h-3 w-3" />
                    {replaying ? 'Replaying...' : 'Replay'}
                  </Button>
                </div>
              )}
            </div>

            <ScrollArea className="flex-1 p-4">
              {inspectorTab === 'settings' && selectedBin ? (
                <div className="max-w-lg space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-medium text-zinc-300">Response Status Code</label>
                    <Input
                      value={draftStatus}
                      onChange={(e) => setDraftStatus(e.target.value)}
                      placeholder="200"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-zinc-300">
                      HMAC-SHA256 Signing Secret (optional)
                    </label>
                    <Input
                      value={draftSecret}
                      onChange={(e) => setDraftSecret(e.target.value)}
                      placeholder="whsec_... (verifies x-hub-signature-256 / stripe-signature)"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-zinc-300">Response Body</label>
                    <TextArea
                      rows={6}
                      value={draftBody}
                      onChange={(e) => setDraftBody(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <Button onClick={handleSaveSettings} disabled={savingSettings}>
                    {savingSettings ? 'Saving...' : 'Save Bin Settings'}
                  </Button>
                </div>
              ) : !selectedCapture ? (
                <div className="flex h-48 items-center justify-center text-xs text-zinc-500">
                  Select a captured webhook request to inspect its payload and headers.
                </div>
              ) : (
                <div className="space-y-4">
                  {replayResult && (
                    <div className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 p-3 text-xs">
                      <div className="font-medium text-indigo-300">
                        Replay Result: HTTP {replayResult.status} {replayResult.statusText} ({replayResult.durationMs} ms)
                      </div>
                      {replayResult.body && (
                        <pre className="mt-1.5 max-h-32 overflow-auto font-mono text-[11px] text-zinc-300">
                          {replayResult.body}
                        </pre>
                      )}
                    </div>
                  )}

                  {inspectorTab === 'body' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>Content-Type: {selectedCapture.contentType}</span>
                        <div className="flex items-center gap-1.5">
                          {onOpenInJsonPreview && selectedCapture.body.trim() && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onOpenInJsonPreview(selectedCapture.body)}
                            >
                              Open in JSON Preview
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void copy(selectedCapture.body, { key: 'cap-body' })}
                          >
                            {copiedKey === 'cap-body' ? 'Copied' : 'Copy Body'}
                          </Button>
                        </div>
                      </div>
                      <JsonViewer
                        data={(() => {
                          if (!selectedCapture.body) return '(empty body)';
                          try {
                            return JSON.parse(selectedCapture.body) as unknown;
                          } catch {
                            return selectedCapture.body;
                          }
                        })()}
                      />
                    </div>
                  )}

                  {inspectorTab === 'headers' && (
                    <div className="overflow-hidden rounded-lg border border-zinc-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-zinc-900 text-zinc-400">
                          <tr>
                            <th className="px-3 py-2 font-medium">Header</th>
                            <th className="px-3 py-2 font-medium">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800 font-mono text-[11px]">
                          {Object.entries(selectedCapture.headers).map(([k, v]) => (
                            <tr key={k}>
                              <td className="px-3 py-1.5 text-indigo-300">{k}</td>
                              <td className="break-all px-3 py-1.5 text-zinc-300">{v}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {inspectorTab === 'query' && (
                    <div className="overflow-hidden rounded-lg border border-zinc-800">
                      {Object.keys(selectedCapture.query).length === 0 ? (
                        <div className="p-4 text-xs text-zinc-500">No query parameters.</div>
                      ) : (
                        <table className="w-full text-left text-xs">
                          <thead className="bg-zinc-900 text-zinc-400">
                            <tr>
                              <th className="px-3 py-2 font-medium">Key</th>
                              <th className="px-3 py-2 font-medium">Value</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800 font-mono text-[11px]">
                            {Object.entries(selectedCapture.query).map(([k, v]) => (
                              <tr key={k}>
                                <td className="px-3 py-1.5 text-indigo-300">{k}</td>
                                <td className="break-all px-3 py-1.5 text-zinc-300">{v}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </div>
              )}
            </ScrollArea>
          </div>
        </div>
      </div>
    </div>
  );
}
