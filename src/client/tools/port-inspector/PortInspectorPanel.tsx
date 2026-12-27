import { Activity, Network, RefreshCw, Search, Skull, Wifi } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DataTable, type DataTableColumn } from '../../components/shared/DataTable';
import { useToast } from '../../components/ToastProvider';

interface PortEntry {
  protocol: string;
  localAddress: string;
  port: number;
  state: string;
  pid: number;
  processName: string;
}

const COMMON_PORTS = [3000, 4310, 5173, 8080, 5432, 1433, 6379];

export function PortInspectorPanel() {
  const { notify } = useToast();
  const [entries, setEntries] = useState<PortEntry[]>([]);
  const [platform, setPlatform] = useState('');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<'ALL' | 'LISTENING' | 'ESTABLISHED'>('LISTENING');
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [pingHost, setPingHost] = useState('127.0.0.1');
  const [pingPort, setPingPort] = useState('4310');
  const [pingResult, setPingResult] = useState<{
    reachable: boolean;
    latencyMs: number;
    error?: string;
    port: number;
  } | null>(null);
  const [confirmKillPid, setConfirmKillPid] = useState<number | null>(null);

  const scan = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ports');
      if (!res.ok) {
        notify('Failed to scan local ports', 'error');
        return;
      }
      const data = (await res.json()) as { entries?: PortEntry[]; platform?: string };
      setEntries(data.entries ?? []);
      setPlatform(data.platform ?? '');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Port scan failed', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void scan();
  }, [scan]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void scan();
    }, 5000);
    return () => clearInterval(id);
  }, [autoRefresh, scan]);

  const handlePing = async () => {
    const port = Number(pingPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      notify('Enter a valid port (1-65535)', 'error');
      return;
    }
    try {
      const res = await fetch('/api/ports/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: pingHost.trim() || '127.0.0.1', port }),
      });
      const data = (await res.json()) as {
        reachable: boolean;
        latencyMs: number;
        error?: string;
        port: number;
      };
      setPingResult(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Ping failed', 'error');
    }
  };

  const handleKill = async (pid: number) => {
    try {
      const res = await fetch('/api/ports/kill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pid }),
      });
      const data = (await res.json()) as { killed?: boolean; error?: string; message?: string };
      if (!res.ok) {
        notify(data.message || data.error || `Failed to stop PID ${pid}`, 'error');
        return;
      }
      notify(`Stopped process PID ${pid}`, 'success');
      setConfirmKillPid(null);
      await scan();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to stop process', 'error');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (stateFilter !== 'ALL' && e.state !== stateFilter) return false;
      if (!q) return true;
      return (
        String(e.port).includes(q) ||
        String(e.pid).includes(q) ||
        e.processName.toLowerCase().includes(q) ||
        e.localAddress.toLowerCase().includes(q)
      );
    });
  }, [entries, search, stateFilter]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <Network className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            Local Port &amp; Process Inspector
          </span>
          {platform && (
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600">
              {platform}
            </span>
          )}
          <span className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-400 [html.light_&]:text-sky-700">
            {filtered.length} sockets
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            Auto (5s)
          </label>
          <button
            type="button"
            onClick={() => void scan()}
            disabled={loading}
            className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter + TCP Port Ping Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/30 px-4 py-2 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter port, PID, or process..."
              className="w-56 rounded border border-zinc-800 bg-zinc-950 py-1 pl-8 pr-2 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
            />
          </div>
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value as 'ALL' | 'LISTENING' | 'ESTABLISHED')}
            aria-label="Socket state filter"
            className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
          >
            <option value="LISTENING">LISTENING</option>
            <option value="ESTABLISHED">ESTABLISHED</option>
            <option value="ALL">ALL STATES</option>
          </select>
          <div className="flex flex-wrap items-center gap-1">
            {COMMON_PORTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setSearch((prev) => (prev === String(p) ? '' : String(p)))}
                className={`rounded px-2 py-0.5 font-mono text-[10px] transition ${
                  search === String(p)
                    ? 'bg-indigo-600 text-white'
                    : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-600'
                }`}
              >
                :{p}
              </button>
            ))}
          </div>
        </div>

        {/* TCP Ping */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          <input
            type="text"
            value={pingHost}
            onChange={(e) => setPingHost(e.target.value)}
            placeholder="127.0.0.1"
            className="w-28 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
          />
          <input
            type="number"
            value={pingPort}
            onChange={(e) => setPingPort(e.target.value)}
            placeholder="Port"
            className="w-20 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
          />
          <button
            type="button"
            onClick={() => void handlePing()}
            className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 [html.light_&]:border-emerald-300 [html.light_&]:bg-emerald-50 [html.light_&]:text-emerald-700"
          >
            <Activity className="h-3 w-3" /> Ping TCP
          </button>
          {pingResult && (
            <span
              className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                pingResult.reachable
                  ? 'bg-emerald-500/15 text-emerald-300 [html.light_&]:text-emerald-700'
                  : 'bg-rose-500/15 text-rose-300 [html.light_&]:text-rose-700'
              }`}
            >
              :{pingResult.port}{' '}
              {pingResult.reachable ? `Open (${pingResult.latencyMs}ms)` : pingResult.error || 'Closed'}
            </span>
          )}
        </div>
      </div>

      {/* Ports DataTable */}
      <div className="flex-1 overflow-hidden p-3">
        <DataTable<PortEntry>
          data={filtered}
          searchable={false}
          defaultPageSize={50}
          maxHeightClassName="h-full"
          className="h-full"
          emptyMessage={loading ? 'Scanning local ports...' : 'No matching sockets found.'}
          getRowKey={(entry, idx) => `${entry.port}-${entry.pid}-${entry.localAddress}-${idx}`}
          columns={[
            {
              id: 'port',
              header: 'Port',
              accessor: (e) => e.port,
              cell: (e) => (
                <span className="font-mono font-bold text-indigo-300 [html.light_&]:text-indigo-700">
                  :{e.port}
                </span>
              ),
            },
            {
              id: 'protocol',
              header: 'Proto',
              accessor: (e) => e.protocol,
              cell: (e) => (
                <span className="font-mono text-zinc-400 [html.light_&]:text-slate-600">
                  {e.protocol}
                </span>
              ),
            },
            {
              id: 'localAddress',
              header: 'Local Address',
              accessor: (e) => e.localAddress,
              cell: (e) => (
                <span className="font-mono text-zinc-300 [html.light_&]:text-slate-700">
                  {e.localAddress}
                </span>
              ),
            },
            {
              id: 'state',
              header: 'State',
              accessor: (e) => e.state,
              cell: (e) => (
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    e.state === 'LISTENING'
                      ? 'bg-emerald-500/15 text-emerald-300 [html.light_&]:text-emerald-700'
                      : 'bg-sky-500/15 text-sky-300 [html.light_&]:text-sky-700'
                  }`}
                >
                  {e.state}
                </span>
              ),
            },
            {
              id: 'pid',
              header: 'PID',
              accessor: (e) => e.pid,
              cell: (e) => (
                <span className="font-mono text-zinc-300 [html.light_&]:text-slate-700">
                  {e.pid}
                </span>
              ),
            },
            {
              id: 'processName',
              header: 'Process',
              accessor: (e) => e.processName,
              cell: (e) => (
                <span className="font-medium text-zinc-100 [html.light_&]:text-slate-900">
                  {e.processName}
                </span>
              ),
            },
            {
              id: 'actions',
              header: 'Actions',
              align: 'right',
              sortable: false,
              cell: (entry) =>
                entry.pid > 4 ? (
                  confirmKillPid === entry.pid ? (
                    <span className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleKill(entry.pid)}
                        className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-rose-500"
                      >
                        Confirm Kill
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmKillPid(null)}
                        className="rounded border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-300 [html.light_&]:border-slate-300 [html.light_&]:text-slate-700"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmKillPid(entry.pid)}
                      className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/20 [html.light_&]:border-rose-200 [html.light_&]:bg-rose-50 [html.light_&]:text-rose-700"
                    >
                      <Skull className="h-3 w-3" /> Stop
                    </button>
                  )
                ) : (
                  <span className="text-[10px] text-zinc-500">System</span>
                ),
            },
          ] satisfies DataTableColumn<PortEntry>[]}
        />
      </div>
    </div>
  );
}
