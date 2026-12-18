import { Cookie, RefreshCw, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { StoredCookie } from '../../shared/types';
import { api } from '../api';
import { useToast } from './ToastProvider';

export function CookieJarDrawer({
  folderPath,
  onClose,
}: {
  folderPath: string;
  onClose: () => void;
}) {
  const [cookies, setCookies] = useState<StoredCookie[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const { notify } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getCookies(folderPath);
      setCookies(res.cookies);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [folderPath]);

  const handleClear = async () => {
    await api.clearCookies(folderPath);
    setCookies([]);
    notify('Cleared project cookie jar', 'info');
  };

  const q = filter.trim().toLowerCase();
  const filtered = cookies.filter(
    (c) =>
      !q ||
      c.domain.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.value.toLowerCase().includes(q)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Cookie className="h-4 w-4 text-amber-400" />
            <span className="text-sm font-semibold text-zinc-100">
              Persistent Cookie Jar ({cookies.length})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void load()}
              className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              title="Refresh"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            {cookies.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3 w-3" />
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-zinc-800 px-5 py-2.5">
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by domain, cookie name, or value..."
            className="w-full rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {loading ? (
            <div className="py-8 text-center text-zinc-500">Loading cookies...</div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
              No stored cookies yet. Cookies received from HTTP <code>Set-Cookie</code> headers
              are automatically saved here per domain.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filtered.map((c, idx) => (
                <div
                  key={`${c.domain}-${c.name}-${idx}`}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-amber-300">
                      {c.name}
                    </span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                      {c.domain}
                    </span>
                  </div>
                  <div className="mt-1 break-all font-mono text-[11px] text-zinc-300">
                    {c.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
