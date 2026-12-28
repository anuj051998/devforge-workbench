import { Cpu, Search, Send } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CollectionFolder, FeatureToggles, HttpRequestItem, ProjectData } from '../../shared/types';
import { UNIFIED_TOOLS } from '../toolRegistry';
import { Dialog, DialogContent, ScrollArea } from './shared/ui';
import { methodColor } from './Sidebar';

interface PaletteItem {
  id: string;
  label: string;
  sub: string;
  keywords?: string;
  kind: 'page' | 'request' | 'tool';
  method?: HttpRequestItem['method'];
  icon?: React.ComponentType<{ className?: string }>;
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
      | 'http'
      | 'flows'
      | 'mcp'
      | 'ws'
      | 'grpc'
      | 'runner'
      | 'mock'
      | 'dashboard'
      | 'monitors'
      | 'load-test'
      | 'environments'
      | 'projects'
      | 'settings'
      | 'tools'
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
      { id: 'p-http', label: 'Go to HTTP / REST Studio', sub: 'Page', kind: 'page', enabled: f?.http !== false, onPick: () => onNavigate('http') },
      { id: 'p-tools', label: 'Go to Developer Tools (Shadow, Sequence, Contract, JSON, Diff)', sub: 'Page', kind: 'page', enabled: f?.workbench !== false, onPick: () => onNavigate('tools') },
      { id: 'p-flows', label: 'Go to API Flows (Sequence Builder)', sub: 'Page', kind: 'page', enabled: f?.flows !== false, onPick: () => onNavigate('flows') },
      { id: 'p-mcp', label: 'Go to MCP Studio', sub: 'Page', kind: 'page', enabled: f?.mcp !== false, onPick: () => onNavigate('mcp') },
      { id: 'p-ws', label: 'Go to WebSocket / SSE Tester', sub: 'Page', kind: 'page', enabled: f?.ws !== false, onPick: () => onNavigate('ws') },
      { id: 'p-grpc', label: 'Go to gRPC Studio', sub: 'Page', kind: 'page', enabled: f?.grpc !== false, onPick: () => onNavigate('grpc') },
      { id: 'p-runner', label: 'Go to Collection Runner', sub: 'Page', kind: 'page', enabled: f?.runner !== false, onPick: () => onNavigate('runner') },
      { id: 'p-mock', label: 'Go to Local Mock Server', sub: 'Page', kind: 'page', enabled: f?.mock !== false, onPick: () => onNavigate('mock') },
      { id: 'p-mon', label: 'Go to Scheduled Monitors', sub: 'Page', kind: 'page', enabled: f?.monitors !== false, onPick: () => onNavigate('monitors') },
      { id: 'p-load', label: 'Go to Load Tester', sub: 'Page', kind: 'page', enabled: f?.loadTest !== false, onPick: () => onNavigate('load-test') },
      { id: 'p-env', label: 'Go to Environments & Variables', sub: 'Page', kind: 'page', enabled: f?.environments !== false, onPick: () => onNavigate('environments') },
      { id: 'p-set', label: 'Go to App Settings & Theme', sub: 'Page', kind: 'page', enabled: true, onPick: () => onNavigate('settings') },
    ];
    const list: PaletteItem[] = allPages.filter((p) => p.enabled);

    for (const tool of UNIFIED_TOOLS) {
      if (
        tool.featureKey &&
        f &&
        (f as unknown as Record<string, boolean | undefined>)[tool.featureKey] === false
      ) {
        continue;
      }
      list.push({
        id: `tool-${tool.id}`,
        label: tool.label,
        sub: `${tool.category} — ${tool.desc}`,
        keywords: `${tool.id} ${tool.railLabel} ${tool.route} ${(tool.keywords ?? []).join(' ')}`,
        kind: 'tool',
        icon: tool.icon,
        onPick: () => {
          window.location.hash = `#/${tool.route}`;
        },
      });
    }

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
  const tokens = lower ? lower.split(/\s+/).filter(Boolean) : [];
  const filtered = tokens.length > 0
    ? items.filter((i) => {
        const haystack = `${i.label} ${i.sub} ${i.keywords ?? ''}`.toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      })
    : items.slice(0, 15);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent hideClose className="top-20 max-w-xl translate-y-0 overflow-hidden p-0">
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
        </div>
        <ScrollArea className="max-h-80 p-1.5 text-xs">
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
                ) : item.kind === 'tool' && item.icon ? (
                  <item.icon className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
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
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
