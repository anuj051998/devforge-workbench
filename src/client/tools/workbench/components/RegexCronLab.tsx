import { Clock, Regex, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ResizableSplit } from '../../../components/ResizableSplit';

function parseCronField(field: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of field.split(',')) {
    const [rangePart, stepStr] = part.split('/');
    const step = stepStr ? Number(stepStr) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;

    if (rangePart === '*') {
      for (let i = min; i <= max; i += step) out.add(i);
    } else if (rangePart.includes('-')) {
      const [s, e] = rangePart.split('-').map(Number);
      if (!Number.isInteger(s) || !Number.isInteger(e) || s < min || e > max || s > e) {
        return null;
      }
      for (let i = s; i <= e; i += step) out.add(i);
    } else {
      const v = Number(rangePart);
      if (!Number.isInteger(v) || v < min || v > max) return null;
      if (stepStr) {
        for (let i = v; i <= max; i += step) out.add(i);
      } else {
        out.add(v);
      }
    }
  }
  return out;
}

function getNextCronRuns(expr: string, count = 10): { runs: string[]; error?: string } {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    return { runs: [], error: 'Expected 5-field cron: min hour dom month dow' };
  }
  const mins = parseCronField(parts[0], 0, 59);
  const hours = parseCronField(parts[1], 0, 23);
  const doms = parseCronField(parts[2], 1, 31);
  const months = parseCronField(parts[3], 1, 12);
  const dows = parseCronField(parts[4], 0, 6);

  if (!mins || !hours || !doms || !months || !dows) {
    return { runs: [], error: 'Invalid cron field syntax' };
  }

  const runs: string[] = [];
  const cursor = new Date();
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  const maxIterations = 60 * 24 * 366;
  for (let i = 0; i < maxIterations && runs.length < count; i++) {
    if (
      mins.has(cursor.getMinutes()) &&
      hours.has(cursor.getHours()) &&
      doms.has(cursor.getDate()) &&
      months.has(cursor.getMonth() + 1) &&
      dows.has(cursor.getDay())
    ) {
      runs.push(cursor.toLocaleString());
    }
    cursor.setMinutes(cursor.getMinutes() + 1);
  }
  return { runs };
}

export function RegexCronLab() {
  const [pattern, setPattern] = useState(
    '(?<level>ERROR|WARN)\\s+\\[(?<service>[a-z-]+)\\]\\s+(?<msg>.+)'
  );
  const [flags, setFlags] = useState('gm');
  const [sample, setSample] = useState(
    'INFO  [auth-api] Started on port 3000\nERROR [orders-db] Connection timeout after 5000ms\nWARN  [gateway] Rate limit approaching for 10.0.2.15'
  );
  const [cronExpr, setCronExpr] = useState('*/15 9-18 * * 1-5');

  const regexResult = useMemo(() => {
    if (!pattern) return { matches: [], error: null };
    try {
      const safeFlags = flags.includes('g') ? flags : `${flags}g`;
      const re = new RegExp(pattern, safeFlags);
      const matches: Array<{
        index: number;
        text: string;
        groups: Record<string, string>;
      }> = [];
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = re.exec(sample)) !== null && guard++ < 200) {
        matches.push({
          index: m.index,
          text: m[0],
          groups: m.groups ? { ...m.groups } : {},
        });
        if (m[0].length === 0) re.lastIndex++;
      }
      return { matches, error: null };
    } catch (e) {
      return {
        matches: [],
        error: e instanceof Error ? e.message : 'Invalid regex',
      };
    }
  }, [pattern, flags, sample]);

  const cronResult = useMemo(() => getNextCronRuns(cronExpr, 10), [cronExpr]);

  return (
    <ResizableSplit
      storageKey="lp-split-regex-cron"
      className="flex-1 overflow-hidden bg-zinc-950"
      left={
        <div className="flex h-full flex-col overflow-auto p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Regex className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Regex Tester</h2>
          </div>
          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800">
            <Upload className="h-3 w-3" /> Load Sample
            <input
              type="file"
              accept=".txt,.log,.json,.csv,.md"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setSample(await f.text());
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder="Regular expression..."
            className="flex-1 rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="text"
            value={flags}
            onChange={(e) => setFlags(e.target.value)}
            placeholder="flags"
            className="w-16 rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-center font-mono text-xs text-indigo-300 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {[
            ['UUID', '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'],
            ['Email', '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}'],
            ['IPv4', '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b'],
            ['ISO Date', '\\d{4}-\\d{2}-\\d{2}(?:T\\d{2}:\\d{2}:\\d{2})?'],
          ].map(([label, rx]) => (
            <button
              key={label}
              type="button"
              onClick={() => setPattern(rx)}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-indigo-500/50"
            >
              {label}
            </button>
          ))}
        </div>

        {regexResult.error && (
          <div className="mt-2 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-mono text-xs text-rose-300">
            {regexResult.error}
          </div>
        )}

        <textarea
          value={sample}
          onChange={(e) => setSample(e.target.value)}
          rows={7}
          spellCheck={false}
          className="mt-3 rounded border border-zinc-800 bg-zinc-900/60 p-3 font-mono text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
        />

        <div className="mt-3 flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Matches ({regexResult.matches.length})
          </div>
          {regexResult.matches.length === 0 ? (
            <p className="text-xs text-zinc-500">No matches.</p>
          ) : (
            <div className="space-y-2">
              {regexResult.matches.map((m, idx) => (
                <div
                  key={idx}
                  className="rounded border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs"
                >
                  <div className="flex items-center justify-between text-emerald-300">
                    <span>
                      #{idx + 1}: {m.text}
                    </span>
                    <span className="text-[10px] text-zinc-500">idx {m.index}</span>
                  </div>
                  {Object.keys(m.groups).length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-zinc-400">
                      {Object.entries(m.groups).map(([k, v]) => (
                        <span key={k} className="rounded bg-zinc-900 px-1.5 py-0.5">
                          <span className="text-indigo-300">{k}</span>={v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      }
      right={
        <div className="flex h-full flex-col overflow-auto p-4">
        <div className="mb-3 flex items-center gap-2">
          <Clock className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Cron Schedule Inspector (5-Field)
          </h2>
        </div>

        <input
          type="text"
          value={cronExpr}
          onChange={(e) => setCronExpr(e.target.value)}
          placeholder="*/15 9-18 * * 1-5"
          className="rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
        />

        <div className="mt-2 flex flex-wrap gap-1.5">
          {[
            ['Every 5 min', '*/5 * * * *'],
            ['Workdays 9-6', '*/15 9-18 * * 1-5'],
            ['Midnight daily', '0 0 * * *'],
            ['Sunday 2 AM', '0 2 * * 0'],
          ].map(([label, expr]) => (
            <button
              key={label}
              type="button"
              onClick={() => setCronExpr(expr)}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:border-indigo-500/50"
            >
              {label}
            </button>
          ))}
        </div>

        {cronResult.error && (
          <div className="mt-3 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-mono text-xs text-rose-300">
            {cronResult.error}
          </div>
        )}

        <div className="mt-4 flex-1 rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Next 10 Scheduled Runs (Local Time)
          </div>
          <ol className="space-y-1.5 font-mono text-xs text-zinc-200">
            {cronResult.runs.map((r, i) => (
              <li
                key={i}
                className="flex items-center gap-2 rounded bg-zinc-950 px-2.5 py-1.5"
              >
                <span className="w-5 text-zinc-500">{i + 1}.</span>
                <span>{r}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      }
    />
  );
}
