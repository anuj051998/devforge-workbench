import {
  Check,
  Clock,
  Copy,
  Globe,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/ToastProvider';
import { SavedItemsSidebar } from '../../components/shared/SavedItemsSidebar';
import { ToolHeader } from '../../components/shared/ToolHeader';
import { Badge, Button, Input, ScrollArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';
import {
  DEFAULT_TIMEZONES,
  formatInTimeZone,
  formatRelativeTime,
  parseTimestampInput,
  type TimezoneZoneDef,
} from './timezoneUtils';

interface SavedZoneRecord {
  id: string;
  name: string;
  payload: string;
  createdAt: string;
}

export function TimezoneConverterPanel() {
  const { notify } = useToast();
  const { copiedKey, copy } = useClipboard(1200);

  const [rawInput, setRawInput] = useState(() => new Date().toISOString());
  const [customZones, setCustomZones] = useState<SavedZoneRecord[]>([]);
  const [loadingZones, setLoadingZones] = useState(true);
  const [newZoneLabel, setNewZoneLabel] = useState('');
  const [newZoneIana, setNewZoneIana] = useState('Australia/Sydney');

  const parsedDate = useMemo(() => parseTimestampInput(rawInput), [rawInput]);

  const loadCustomZones = useCallback(async () => {
    try {
      const res = await fetch('/api/timezone-converter/items');
      if (res.ok) {
        const data = (await res.json()) as { items?: SavedZoneRecord[] };
        setCustomZones(data.items ?? []);
      }
    } catch {
      // ignore offline
    } finally {
      setLoadingZones(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomZones();
  }, [loadCustomZones]);

  const handleAddZone = useCallback(async () => {
    const iana = newZoneIana.trim();
    if (!iana) return;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: iana }).format(new Date());
    } catch {
      notify(`Invalid IANA timezone: ${iana}`, 'error');
      return;
    }
    const label = newZoneLabel.trim() || iana;
    const res = await fetch('/api/timezone-converter/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: label, payload: iana }),
    });
    if (res.ok) {
      const data = (await res.json()) as { item: SavedZoneRecord };
      setCustomZones((prev) => [data.item, ...prev]);
      setNewZoneLabel('');
      notify(`Added timezone "${label}"`, 'success');
    }
  }, [newZoneIana, newZoneLabel, notify]);

  useEffect(() => {
    const onSave = (e: Event) => {
      if (newZoneIana.trim()) {
        e.preventDefault();
        void handleAddZone();
      }
    };
    window.addEventListener('devforge:save', onSave);
    return () => window.removeEventListener('devforge:save', onSave);
  }, [newZoneIana, handleAddZone]);

  const allZones = useMemo<TimezoneZoneDef[]>(() => {
    const customs: TimezoneZoneDef[] = customZones.map((z) => ({
      id: z.id,
      label: z.name,
      timeZone: z.payload,
    }));
    return [...customs, ...DEFAULT_TIMEZONES];
  }, [customZones]);

  const shiftTime = (deltaMs: number) => {
    const base = parsedDate ?? new Date();
    setRawInput(new Date(base.getTime() + deltaMs).toISOString());
  };

  const localTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    } catch {
      return 'Local';
    }
  }, []);

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-zinc-100">
      <SavedItemsSidebar
        title="Custom Timezones"
        folderScope="timezone-converter"
        widthClass="w-64"
        items={customZones.map((z) => ({ id: z.id, name: z.name, subtitle: z.payload }))}
        loading={loadingZones}
        nameValue={newZoneLabel}
        onNameChange={setNewZoneLabel}
        namePlaceholder="Label (e.g. Sydney)"
        saveLabel="Add Timezone"
        emptyText="Add any IANA timezone (e.g. Asia/Dubai, America/Chicago)."
        headerExtra={
          <Input
            value={newZoneIana}
            onChange={(e) => setNewZoneIana(e.target.value)}
            placeholder="IANA (e.g. Australia/Sydney)"
            className="font-mono text-[11px]"
          />
        }
        onSave={() => void handleAddZone()}
        onSelect={(item) => {
          if (item.subtitle) void copy(item.subtitle);
        }}
        onDelete={async (id) => {
          await fetch(`/api/timezone-converter/items/${encodeURIComponent(id)}`, {
            method: 'DELETE',
          });
          setCustomZones((prev) => prev.filter((x) => x.id !== id));
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <ToolHeader
          icon={Clock}
          title="Timezone & Timestamp Converter"
          badges={
            parsedDate ? (
              <Badge variant="success" className="text-[10px]">
                {formatRelativeTime(parsedDate)}
              </Badge>
            ) : (
              <Badge variant="danger" className="text-[10px]">
                Invalid Timestamp
              </Badge>
            )
          }
          actions={
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Button size="sm" variant="secondary" onClick={() => setRawInput(new Date().toISOString())}>
                <RefreshCw className="h-3.5 w-3.5" />
                Now
              </Button>
              <Button size="sm" variant="ghost" onClick={() => shiftTime(-3600_000)}>
                -1h
              </Button>
              <Button size="sm" variant="ghost" onClick={() => shiftTime(3600_000)}>
                +1h
              </Button>
              <Button size="sm" variant="ghost" onClick={() => shiftTime(-86400_000)}>
                -1d
              </Button>
              <Button size="sm" variant="ghost" onClick={() => shiftTime(86400_000)}>
                +1d
              </Button>
            </div>
          }
        />

        <ScrollArea className="flex-1 p-4">
          <div className="mx-auto max-w-5xl space-y-4">
            {/* Input & Formats */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
              <label className="mb-1.5 block text-xs font-medium text-zinc-400">
                Enter Unix Timestamp (seconds or ms), ISO-8601, or Date String
              </label>
              <Input
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder="e.g. 1735360000 or 2026-12-28T08:19:16Z"
                className="font-mono text-sm"
              />

              {parsedDate && (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { key: 'iso', label: 'ISO-8601 (UTC)', val: parsedDate.toISOString() },
                    {
                      key: 'sec',
                      label: 'Unix (seconds)',
                      val: String(Math.floor(parsedDate.getTime() / 1000)),
                    },
                    { key: 'ms', label: 'Unix (ms)', val: String(parsedDate.getTime()) },
                    { key: 'utc', label: 'RFC 2822 / UTC', val: parsedDate.toUTCString() },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] text-zinc-500">{item.label}</div>
                        <div className="truncate font-mono text-[11px] text-zinc-200">
                          {item.val}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void copy(item.val, { key: item.key, toastMessage: `Copied ${item.val}` })
                        }
                        className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        {copiedKey === item.key ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Multi-Timezone Grid */}
            {parsedDate && (
              <div className="overflow-hidden rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Timezone</th>
                      <th className="px-4 py-2.5 font-medium">IANA Zone</th>
                      <th className="px-4 py-2.5 font-medium">Formatted Date & Time</th>
                      <th className="px-4 py-2.5 text-right font-medium">Copy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    <tr className="bg-indigo-500/5">
                      <td className="px-4 py-2.5 font-medium text-indigo-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Globe className="h-3.5 w-3.5" /> Local System
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">{localTz}</td>
                      <td className="px-4 py-2.5 font-mono text-zinc-100">
                        {formatInTimeZone(parsedDate, localTz)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void copy(formatInTimeZone(parsedDate, localTz), {
                              key: 'tz-local',
                              toastMessage: 'Copied local time',
                            })
                          }
                        >
                          {copiedKey === 'tz-local' ? 'Copied' : 'Copy'}
                        </Button>
                      </td>
                    </tr>
                    {allZones.map((tz) => {
                      const formatted = formatInTimeZone(parsedDate, tz.timeZone);
                      return (
                        <tr key={tz.id} className="hover:bg-zinc-900/50">
                          <td className="px-4 py-2.5 font-medium text-zinc-200">{tz.label}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                            {tz.timeZone}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-zinc-100">{formatted}</td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void copy(formatted, {
                                  key: `tz-${tz.id}`,
                                  toastMessage: `Copied ${tz.label}`,
                                })
                              }
                            >
                              {copiedKey === `tz-${tz.id}` ? 'Copied' : 'Copy'}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
