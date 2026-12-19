import { Replace, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  Collection,
  CollectionFolder,
  Environment,
  HttpRequestItem,
  ProjectData,
} from '../../shared/types';
import { api } from '../api';
import { useToast } from './ToastProvider';

interface MatchEntry {
  scope: string;
  field: string;
  preview: string;
  onSelect?: () => void;
}

function replaceText(
  input: string,
  find: string,
  replace: string,
  caseSensitive: boolean
): { next: string; count: number } {
  if (!find) return { next: input, count: 0 };
  if (caseSensitive) {
    const parts = input.split(find);
    return {
      next: parts.join(replace),
      count: parts.length - 1,
    };
  }
  const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'gi');
  let count = 0;
  const next = input.replace(regex, () => {
    count++;
    return replace;
  });
  return { next, count };
}

function containsText(input: string | undefined, find: string, caseSensitive: boolean): boolean {
  if (!input || !find) return false;
  return caseSensitive
    ? input.includes(find)
    : input.toLowerCase().includes(find.toLowerCase());
}

export function FindReplaceModal({
  project,
  onClose,
  onUpdatedProject,
  onSelectRequest,
}: {
  project: ProjectData;
  onClose: () => void;
  onUpdatedProject: (next: ProjectData) => void;
  onSelectRequest: (req: HttpRequestItem, collectionId: string) => void;
}) {
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();

  const matches = useMemo<MatchEntry[]>(() => {
    if (!find.trim()) return [];
    const list: MatchEntry[] = [];

    const scanReq = (colId: string, scope: string, req: HttpRequestItem) => {
      const open = () => {
        onSelectRequest(req, colId);
        onClose();
      };
      if (containsText(req.name, find, caseSensitive)) {
        list.push({ scope, field: 'Name', preview: req.name, onSelect: open });
      }
      if (containsText(req.url, find, caseSensitive)) {
        list.push({ scope, field: 'URL', preview: req.url, onSelect: open });
      }
      for (const h of req.headers) {
        if (containsText(h.key, find, caseSensitive) || containsText(h.value, find, caseSensitive)) {
          list.push({ scope, field: 'Header', preview: `${h.key}: ${h.value}`, onSelect: open });
        }
      }
      for (const p of req.params) {
        if (containsText(p.key, find, caseSensitive) || containsText(p.value, find, caseSensitive)) {
          list.push({ scope, field: 'Param', preview: `${p.key}=${p.value}`, onSelect: open });
        }
      }
      if (containsText(req.body.raw, find, caseSensitive)) {
        list.push({
          scope,
          field: 'Body',
          preview: req.body.raw!.slice(0, 140),
          onSelect: open,
        });
      }
      if (containsText(req.preRequestScript, find, caseSensitive)) {
        list.push({ scope, field: 'Pre-Script', preview: req.preRequestScript!.slice(0, 140), onSelect: open });
      }
      if (containsText(req.postResponseScript, find, caseSensitive)) {
        list.push({ scope, field: 'Post-Script', preview: req.postResponseScript!.slice(0, 140), onSelect: open });
      }
    };

    const scanFolder = (colId: string, prefix: string, folder: CollectionFolder) => {
      const label = `${prefix} / ${folder.name}`;
      for (const r of folder.requests) scanReq(colId, `${label} / ${r.name}`, r);
      for (const sub of folder.folders) scanFolder(colId, label, sub);
    };

    for (const col of project.collections) {
      for (const r of col.requests) scanReq(col.id, `${col.name} / ${r.name}`, r);
      for (const f of col.folders) scanFolder(col.id, col.name, f);
    }

    for (const env of project.environments) {
      for (const v of env.variables) {
        if (containsText(v.key, find, caseSensitive) || containsText(v.value, find, caseSensitive)) {
          list.push({
            scope: `Env: ${env.name}`,
            field: 'Variable',
            preview: `${v.key} = ${v.secret ? '••••' : v.value}`,
          });
        }
      }
    }

    return list;
  }, [project, find, caseSensitive, onSelectRequest, onClose]);

  const handleReplaceAll = async () => {
    if (!find) return;
    setBusy(true);
    try {
      let totalCount = 0;

      const mutateReq = (req: HttpRequestItem): { req: HttpRequestItem; changed: boolean } => {
        let changed = false;
        const rName = replaceText(req.name, find, replace, caseSensitive);
        totalCount += rName.count;
        if (rName.count) changed = true;

        const rUrl = replaceText(req.url, find, replace, caseSensitive);
        totalCount += rUrl.count;
        if (rUrl.count) changed = true;

        const headers = req.headers.map((h) => {
          const rk = replaceText(h.key, find, replace, caseSensitive);
          const rv = replaceText(h.value, find, replace, caseSensitive);
          if (rk.count || rv.count) {
            totalCount += rk.count + rv.count;
            changed = true;
            return { ...h, key: rk.next, value: rv.next };
          }
          return h;
        });

        const params = req.params.map((p) => {
          const rk = replaceText(p.key, find, replace, caseSensitive);
          const rv = replaceText(p.value, find, replace, caseSensitive);
          if (rk.count || rv.count) {
            totalCount += rk.count + rv.count;
            changed = true;
            return { ...p, key: rk.next, value: rv.next };
          }
          return p;
        });

        let body = req.body;
        if (body.raw) {
          const rb = replaceText(body.raw, find, replace, caseSensitive);
          if (rb.count) {
            totalCount += rb.count;
            changed = true;
            body = { ...body, raw: rb.next };
          }
        }

        let preRequestScript = req.preRequestScript;
        if (preRequestScript) {
          const rp = replaceText(preRequestScript, find, replace, caseSensitive);
          if (rp.count) {
            totalCount += rp.count;
            changed = true;
            preRequestScript = rp.next;
          }
        }

        let postResponseScript = req.postResponseScript;
        if (postResponseScript) {
          const rp = replaceText(postResponseScript, find, replace, caseSensitive);
          if (rp.count) {
            totalCount += rp.count;
            changed = true;
            postResponseScript = rp.next;
          }
        }

        return {
          req: changed
            ? {
                ...req,
                name: rName.next,
                url: rUrl.next,
                headers,
                params,
                body,
                preRequestScript,
                postResponseScript,
              }
            : req,
          changed,
        };
      };

      const mutateFolder = (folder: CollectionFolder): { folder: CollectionFolder; changed: boolean } => {
        let changed = false;
        const requests = folder.requests.map((r) => {
          const res = mutateReq(r);
          if (res.changed) changed = true;
          return res.req;
        });
        const folders = folder.folders.map((sub) => {
          const res = mutateFolder(sub);
          if (res.changed) changed = true;
          return res.folder;
        });
        return {
          folder: changed ? { ...folder, requests, folders } : folder,
          changed,
        };
      };

      const nextCollections: Collection[] = [];
      for (const col of project.collections) {
        let colChanged = false;
        const requests = col.requests.map((r) => {
          const res = mutateReq(r);
          if (res.changed) colChanged = true;
          return res.req;
        });
        const folders = col.folders.map((f) => {
          const res = mutateFolder(f);
          if (res.changed) colChanged = true;
          return res.folder;
        });
        const updatedCol = colChanged ? { ...col, requests, folders } : col;
        if (colChanged) {
          await api.saveCollection(project.folderPath, updatedCol);
        }
        nextCollections.push(updatedCol);
      }

      const nextEnvs: Environment[] = [];
      for (const env of project.environments) {
        let envChanged = false;
        const variables = env.variables.map((v) => {
          const rk = replaceText(v.key, find, replace, caseSensitive);
          const rv = replaceText(v.value, find, replace, caseSensitive);
          if (rk.count || rv.count) {
            totalCount += rk.count + rv.count;
            envChanged = true;
            return { ...v, key: rk.next, value: rv.next };
          }
          return v;
        });
        const updatedEnv = envChanged ? { ...env, variables } : env;
        if (envChanged) {
          await api.saveEnvironment(project.folderPath, updatedEnv);
        }
        nextEnvs.push(updatedEnv);
      }

      onUpdatedProject({
        ...project,
        collections: nextCollections,
        environments: nextEnvs,
      });
      notify(`Replaced ${totalCount} occurrence(s) across workspace`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Replace failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
            <Replace className="h-4 w-4 text-indigo-400" />
            Global Find &amp; Replace (Ctrl+Shift+F)
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2.5 border-b border-zinc-800 p-4 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
              <input
                autoFocus
                type="text"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Find across URLs, headers, bodies, scripts, envs..."
                className="w-full rounded border border-zinc-700 bg-zinc-900 py-1.5 pl-8 pr-2.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <input
              type="text"
              value={replace}
              onChange={(e) => setReplace(e.target.value)}
              placeholder="Replace with..."
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-zinc-400">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.target.checked)}
                className="accent-indigo-500"
              />
              Match Case
              <span className="ml-2 text-zinc-500">({matches.length} matches)</span>
            </label>
            <button
              type="button"
              disabled={!find || matches.length === 0 || busy}
              onClick={handleReplaceAll}
              className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              <Replace className="h-3.5 w-3.5" />
              {busy ? 'Replacing...' : 'Replace All'}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 text-xs">
          {!find.trim() ? (
            <div className="py-10 text-center text-zinc-500">
              Type a query to search every collection, request, script, and environment.
            </div>
          ) : matches.length === 0 ? (
            <div className="py-10 text-center text-zinc-500">No matches found.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {matches.slice(0, 100).map((m, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={m.onSelect}
                  disabled={!m.onSelect}
                  className="flex flex-col items-start gap-0.5 rounded border border-zinc-800/80 bg-zinc-900/40 px-3 py-2 text-left hover:border-indigo-500/40 hover:bg-zinc-900 disabled:cursor-default"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-medium text-zinc-200">{m.scope}</span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-indigo-300">
                      {m.field}
                    </span>
                  </div>
                  <div className="w-full truncate font-mono text-[11px] text-zinc-400">
                    {m.preview}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
