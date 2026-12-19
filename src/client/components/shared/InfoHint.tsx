import { Check, Copy, Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export function InfoHint({
  title,
  description,
  example,
  align = 'right',
}: {
  title: string;
  description: string;
  example?: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div ref={ref} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={title}
        aria-label={title}
        className={`inline-flex h-4 w-4 items-center justify-center rounded-full border text-[10px] transition ${
          open
            ? 'border-indigo-400 bg-indigo-500/20 text-indigo-300'
            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-indigo-500/50 hover:text-indigo-300'
        }`}
      >
        <Info className="h-2.5 w-2.5" />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full z-50 mt-1.5 w-80 rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-left text-[11px] shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="font-semibold text-zinc-100">{title}</div>
          <p className="mt-1 whitespace-pre-line leading-relaxed text-zinc-400">
            {description}
          </p>
          {example && (
            <div className="mt-2">
              <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-500">
                <span>Example</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(example);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1200);
                  }}
                  className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200"
                >
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded border border-zinc-800 bg-zinc-900 p-2 font-mono text-[10px] text-emerald-300">
                {example}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const MOCK_VALIDATION_SNIPPETS: Array<{ label: string; code: string }> = [
  {
    label: '+ 400 Require',
    code: 'assert(Number(req.params.id) > 0, "id must be a positive number");',
  },
  {
    label: '+ 401 Auth',
    code: 'if (!req.headers.authorization?.startsWith("Bearer ")) {\n  reject(401, "Missing or invalid Bearer token");\n}',
  },
  {
    label: '+ 404 Not Found',
    code: 'if (req.params.id === "999") {\n  reject(404, "Item not found");\n}',
  },
  {
    label: '+ Dynamic Body',
    code: 'if (req.query.role === "admin") {\n  res.status = 200;\n  res.body = JSON.stringify({ ok: true, role: "admin" });\n} else {\n  res.status = 403;\n  res.body = JSON.stringify({ ok: false, error: "Forbidden" });\n}',
  },
  {
    label: '+ CRUD List (db)',
    code: 'db.items = db.items || [];\nres.body = JSON.stringify({ items: db.items, count: db.items.length });',
  },
  {
    label: '+ CRUD Create (db)',
    code: 'assert(req.body && typeof req.body === "object", "JSON body required");\ndb.items = db.items || [];\nconst created = { id: uuid(), ...req.body };\ndb.items.push(created);\nres.status = 201;\nres.body = JSON.stringify(created);',
  },
];
