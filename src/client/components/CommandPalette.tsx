import { Cpu, Search, Send, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CollectionFolder, FeatureToggles, HttpRequestItem, ProjectData } from '../../shared/types';
import { methodColor } from './Sidebar';

interface PaletteItem {
  id: string;
  label: string;
  sub: string;
  kind: 'page' | 'request';
  method?: HttpRequestItem['method'];
  onPick: () => void;
}

export function CommandPalette({
  project,
  features,
  onClose,
  onNavigate,
  onSelectRequest,
}: {
  project: ProjectData;
  features?: FeatureToggles;
  onClose: () => void;
  onNavigate: (
    page:
      | 'launcher'
      | 'workbench'
      | 'data-studio'
      | 'http'
      | 'flows'
      | 'mcp'
      | 'ws'
      | 'grpc'
      | 'runner'
      | 'dashboard'
      | 'monitors'
      | 'load-test'
      | 'environments'
      | 'projects'
      | 'settings'
  ) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const items = useMemo<PaletteItem[]>(() => {
    const f = features;
    const allPages: Array<PaletteItem & { enabled: boolean }> = [
      { id: 'p-launcher', label: 'All Tools Dashboard (Alt+1)', sub: 'Cockpit', kind: 'page', enabled: true, onPick: () => onNavigate('launcher') },
      { id: 'p-http', label: 'LocalPost — HTTP / REST Studio (Alt+2)', sub: 'LocalPost', kind: 'page', enabled: f?.http !== false, onPick: () => onNavigate('http') },
      { id: 'p-workbench', label: 'Dev Workbench — Diagrams, Diff, JSON, Regex, Certs (Alt+3)', sub: 'Tool', kind: 'page', enabled: f?.workbench !== false, onPick: () => onNavigate('workbench') },
      { id: 'p-datastudio', label: 'Data Studio — SQLite, CSV & JSON SQL Workbench (Alt+4)', sub: 'Tool', kind: 'page', enabled: true, onPick: () => onNavigate('data-studio') },
      { id: 'p-flows', label: 'LocalPost — API Flows (Sequence Builder)', sub: 'LocalPost', kind: 'page', enabled: f?.flows !== false, onPick: () => onNavigate('flows') },
      { id: 'p-mcp', label: 'LocalPost — MCP Studio', sub: 'LocalPost', kind: 'page', enabled: f?.mcp !== false, onPick: () => onNavigate('mcp') },
      { id: 'p-ws', label: 'Go to WebSocket / SSE Tester', sub: 'Page', kind: 'page', enabled: f?.ws !== false, onPick: () => onNavigate('ws') },
      { id: 'p-grpc', label: 'Go to gRPC Studio', sub: 'Page', kind: 'page', enabled: f?.grpc !== false, onPick: () => onNavigate('grpc') },
      { id: 'p-runner', label: 'Go to Collection Runner', sub: 'Page', kind: 'page', enabled: f?.runner !== false, onPick: () => onNavigate('runner') },
      { id: 'p-dash', label: 'Go to API Performance Dashboard', sub: 'Page', kind: 'page', enabled: f?.runner !== false, onPick: () => onNavigate('dashboard') },
      { id: 'p-mon', label: 'Go to Scheduled Monitors', sub: 'Page', kind: 'page', enabled: f?.monitors !== false, onPick: () => onNavigate('monitors') },
      { id: 'p-load', label: 'Go to Load Tester', sub: 'Page', kind: 'page', enabled: f?.loadTest !== false, onPick: () => onNavigate('load-test') },
      { id: 'p-env', label: 'Go to Environments & Variables', sub: 'Page', kind: 'page', enabled: f?.environments !== false, onPick: () => onNavigate('environments') },
      { id: 'p-proj', label: 'Go to Projects & Folders', sub: 'Page', kind: 'page', enabled: true, onPick: () => onNavigate('projects') },
      { id: 'p-set', label: 'Go to App Settings & Theme', sub: 'Page', kind: 'page', enabled: true, onPick: () => onNavigate('settings') },
    ];
    const list: PaletteItem[] = allPages.filter((p) => p.enabled);

    const walk = (prefix: string, colId: string, folder: CollectionFolder) => {
      for (const r of folder.requests) {
        list.push({
          id: r.id,
          label: r.name,
          sub: `${prefix} / ${folder.name} — ${r.url}`,
          kind: 'request',
          method: r.method,
          onPick: () => {
            onNavigate('http');
            onSelectRequest(r, colId);
          },
        });
      }
      for (const sub of folder.folders) walk(`${prefix} / ${folder.name}`, colId, sub);
    };

    for (const col of project.collections) {
      for (const r of col.requests) {
        list.push({
          id: r.id,
          label: r.name,
          sub: `${col.name} — ${r.url}`,
          kind: 'request',
          method: r.method,
          onPick: () => {
            onNavigate('http');
            onSelectRequest(r, col.id);
          },
        });
      }
      for (const f of col.folders) walk(col.name, col.id, f);
    }

    return list;
  }, [project, onNavigate, onSelectRequest]);

  const lower = query.trim().toLowerCase();
  const filtered = lower
    ? items.filter(
        (i) =>
          i.label.toLowerCase().includes(lower) ||
          i.sub.toLowerCase().includes(lower)
      )
    : items.slice(0, 15);

  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center bg-black/70 pt-20 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-2.5">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search requests, pages, or tools..."
            className="flex-1 bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5 text-xs">
          {filtered.length === 0 ? (
            <div className="p-4 text-center text-zinc-500">No matches found.</div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onPick();
                  onClose();
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left hover:bg-zinc-900"
              >
                {item.kind === 'request' && item.method ? (
                  <span className={`w-12 shrink-0 font-mono text-[10px] font-bold ${methodColor(item.method)}`}>
                    {item.method}
                  </span>
                ) : item.id === 'p-mcp' ? (
                  <Cpu className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                ) : (
                  <Send className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-zinc-200">{item.label}</div>
                  <div className="truncate font-mono text-[10px] text-zinc-500">{item.sub}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
