import { Check, Copy, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { JsonHighlight } from '../JsonHighlight';

export function JsonViewer({
  data,
  title,
  maxHeightClass = 'max-h-96',
  showSearch = true,
}: {
  data: unknown;
  title?: string;
  maxHeightClass?: string;
  showSearch?: boolean;
}) {
  const [rawMode, setRawMode] = useState(false);
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState(false);

  const { formatted, isJson } = useMemo(() => {
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        return { formatted: JSON.stringify(parsed, null, 2), isJson: true };
      } catch {
        return { formatted: data, isJson: false };
      }
    }
    try {
      return { formatted: JSON.stringify(data, null, 2), isJson: true };
    } catch {
      return { formatted: String(data), isJson: false };
    }
  }, [data]);

  const displayed = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return formatted;
    return formatted
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q))
      .join('\n');
  }, [formatted, filter]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(formatted);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-[11px]">
        <div className="font-medium text-zinc-300">{title ?? (isJson ? 'JSON' : 'Text')}</div>
        <div className="flex items-center gap-2">
          {showSearch && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-zinc-500" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter lines..."
                className="w-36 rounded border border-zinc-800 bg-zinc-950 py-0.5 pl-6 pr-2 text-[11px] text-zinc-200 outline-none focus:border-indigo-500"
              />
            </div>
          )}
          {isJson && (
            <button
              type="button"
              onClick={() => setRawMode((v) => !v)}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-300 hover:bg-zinc-800"
            >
              {rawMode ? 'Pretty' : 'Raw'}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-300 hover:bg-zinc-800"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <div className={`${maxHeightClass} overflow-auto p-3`}>
        {isJson && !rawMode ? (
          <JsonHighlight code={displayed} />
        ) : (
          <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-zinc-300">
            {displayed}
          </pre>
        )}
      </div>
    </div>
  );
}
