import { ArrowLeftRight, Copy, GitCompare, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

type DiffMode = 'json' | 'text' | 'env';

function computeJsonPatch(
  leftVal: unknown,
  rightVal: unknown,
  basePath = ''
): Array<{ op: 'add' | 'remove' | 'replace'; path: string; value?: unknown }> {
  const ops: Array<{ op: 'add' | 'remove' | 'replace'; path: string; value?: unknown }> = [];
  if (
    leftVal &&
    rightVal &&
    typeof leftVal === 'object' &&
    typeof rightVal === 'object' &&
    !Array.isArray(leftVal) &&
    !Array.isArray(rightVal)
  ) {
    const lObj = leftVal as Record<string, unknown>;
    const rObj = rightVal as Record<string, unknown>;
    const keys = new Set([...Object.keys(lObj), ...Object.keys(rObj)]);
    for (const k of keys) {
      const p = `${basePath}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`;
      if (!(k in rObj)) {
        ops.push({ op: 'remove', path: p });
      } else if (!(k in lObj)) {
        ops.push({ op: 'add', path: p, value: rObj[k] });
      } else {
        ops.push(...computeJsonPatch(lObj[k], rObj[k], p));
      }
    }
    return ops;
  }
  if (JSON.stringify(leftVal) !== JSON.stringify(rightVal)) {
    ops.push({ op: 'replace', path: basePath || '', value: rightVal });
  }
  return ops;
}

interface DiffRow {
  type: 'same' | 'add' | 'del';
  line: string;
  leftNo?: number;
  rightNo?: number;
}

function canonicalizeJson(
  val: unknown,
  ignoreDynamic: boolean
): unknown {
  if (Array.isArray(val)) {
    return val.map((item) => canonicalizeJson(item, ignoreDynamic));
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      if (
        ignoreDynamic &&
        /^(id|uuid|createdAt|updatedAt|timestamp|requestId|_id)$/i.test(k)
      ) {
        out[k] = '<IGNORED>';
      } else {
        out[k] = canonicalizeJson(
          (val as Record<string, unknown>)[k],
          ignoreDynamic
        );
      }
    }
    return out;
  }
  return val;
}

function computeLineDiff(leftText: string, rightText: string): DiffRow[] {
  const a = leftText.split(/\r?\n/);
  const b = rightText.split(/\r?\n/);
  const n = a.length;
  const m = b.length;

  // Guard LCS DP for very large inputs
  if (n * m > 250_000) {
    const rows: DiffRow[] = [];
    const maxLen = Math.max(n, m);
    for (let i = 0; i < maxLen; i++) {
      if (a[i] === b[i]) {
        rows.push({ type: 'same', line: a[i] ?? '', leftNo: i + 1, rightNo: i + 1 });
      } else {
        if (i < n) rows.push({ type: 'del', line: a[i], leftNo: i + 1 });
        if (i < m) rows.push({ type: 'add', line: b[i], rightNo: i + 1 });
      }
    }
    return rows;
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    new Array(m + 1).fill(0)
  );
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j]
          ? 1 + dp[i + 1][j + 1]
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', line: a[i], leftNo: i + 1, rightNo: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: 'del', line: a[i], leftNo: i + 1 });
      i++;
    } else {
      rows.push({ type: 'add', line: b[j], rightNo: j + 1 });
      j++;
    }
  }
  while (i < n) rows.push({ type: 'del', line: a[i], leftNo: ++i });
  while (j < m) rows.push({ type: 'add', line: b[j], rightNo: ++j });
  return rows;
}

export function DeepDiffStudio({
  initialLeft,
  initialRight,
  seedKey,
}: {
  initialLeft?: string;
  initialRight?: string;
  seedKey?: number;
}) {
  const { notify } = useToast();
  const [mode, setMode] = usePersistedToolState<DiffMode>('diff', 'mode', 'json');
  const [ignoreKeyOrder, setIgnoreKeyOrder] = usePersistedToolState('diff', 'ignoreKeyOrder', true);
  const [ignoreDynamic, setIgnoreDynamic] = usePersistedToolState('diff', 'ignoreDynamic', false);
  const [onlyChanges, setOnlyChanges] = usePersistedToolState('diff', 'onlyChanges', false);
  const [left, setLeft] = usePersistedToolState(
    'diff',
    'left',
    initialLeft ||
      '{\n  "id": "101",\n  "user": { "role": "admin", "name": "Alice" },\n  "active": true\n}'
  );
  const [right, setRight] = usePersistedToolState(
    'diff',
    'right',
    initialRight ||
      '{\n  "user": { "name": "Alice", "role": "editor" },\n  "active": true,\n  "id": "999",\n  "region": "ap-south-1"\n}'
  );

  useEffect(() => {
    if (initialLeft !== undefined) setLeft(initialLeft);
    if (initialRight !== undefined) setRight(initialRight);
  }, [initialLeft, initialRight, seedKey]);

  const { rows, leftValidation, rightValidation, parseError, stats } = useMemo(() => {
    let normLeft = left;
    let normRight = right;
    let err: string | null = null;
    let leftVal: { valid: boolean; error?: string } = { valid: true };
    let rightVal: { valid: boolean; error?: string } = { valid: true };

    if (mode === 'json') {
      let lObj: unknown;
      let rObj: unknown;
      try {
        lObj = JSON.parse(left);
      } catch (e) {
        leftVal = { valid: false, error: e instanceof Error ? e.message : 'Invalid JSON' };
      }
      try {
        rObj = JSON.parse(right);
      } catch (e) {
        rightVal = { valid: false, error: e instanceof Error ? e.message : 'Invalid JSON' };
      }

      if (leftVal.valid && rightVal.valid) {
        normLeft = JSON.stringify(
          ignoreKeyOrder ? canonicalizeJson(lObj, ignoreDynamic) : lObj,
          null,
          2
        );
        normRight = JSON.stringify(
          ignoreKeyOrder ? canonicalizeJson(rObj, ignoreDynamic) : rObj,
          null,
          2
        );
      } else {
        err = [
          !leftVal.valid ? `Left: ${leftVal.error}` : null,
          !rightVal.valid ? `Right: ${rightVal.error}` : null,
        ]
          .filter(Boolean)
          .join(' | ');
      }
    } else if (mode === 'env') {
      const sortEnv = (txt: string) =>
        txt
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#'))
          .sort()
          .join('\n');
      normLeft = sortEnv(left);
      normRight = sortEnv(right);
    }

    const diffRows = computeLineDiff(normLeft, normRight);
    const added = diffRows.filter((r) => r.type === 'add').length;
    const removed = diffRows.filter((r) => r.type === 'del').length;
    const unchanged = diffRows.filter((r) => r.type === 'same').length;
    return {
      rows: onlyChanges ? diffRows.filter((r) => r.type !== 'same') : diffRows,
      leftValidation: leftVal,
      rightValidation: rightVal,
      parseError: err,
      stats: { added, removed, unchanged },
    };
  }, [left, right, mode, ignoreKeyOrder, ignoreDynamic, onlyChanges]);

  const leftRef = useRef<HTMLTextAreaElement>(null);
  const rightRef = useRef<HTMLTextAreaElement>(null);
  const leftFind = useEditorFindShortcut(leftRef);
  const rightFind = useEditorFindShortcut(rightRef);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <GitCompare className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-semibold text-zinc-200 [html.light_&]:text-slate-800">Mode:</span>
          {(['json', 'env', 'text'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded px-2.5 py-1 text-xs font-medium uppercase ${
                mode === m
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
          {mode === 'json' && (
            <>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={ignoreKeyOrder}
                  onChange={(e) => setIgnoreKeyOrder(e.target.checked)}
                />
                <span>Ignore Key Order</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={ignoreDynamic}
                  onChange={(e) => setIgnoreDynamic(e.target.checked)}
                />
                <span>Ignore IDs/Timestamps</span>
              </label>
            </>
          )}
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={onlyChanges}
              onChange={(e) => setOnlyChanges(e.target.checked)}
            />
            <span>Only Changes</span>
          </label>
          <button
            type="button"
            onClick={() => {
              const tmp = left;
              setLeft(right);
              setRight(tmp);
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" /> Swap
          </button>
          {mode === 'json' && (
            <>
              <button
                type="button"
                onClick={() => {
                  try {
                    setLeft(JSON.stringify(JSON.parse(left), null, 2));
                    setRight(JSON.stringify(JSON.parse(right), null, 2));
                    notify('Formatted JSON', 'success');
                  } catch {
                    notify('Both sides must be valid JSON to format', 'error');
                  }
                }}
                className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                Format JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    const patch = computeJsonPatch(JSON.parse(left), JSON.parse(right));
                    navigator.clipboard.writeText(JSON.stringify(patch, null, 2));
                    notify(`Copied JSON Patch (${patch.length} op(s))`, 'success');
                  } catch {
                    notify('Both sides must be valid JSON to generate JSON Patch', 'error');
                  }
                }}
                className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                <Copy className="h-3.5 w-3.5" /> JSON Patch
              </button>
            </>
          )}
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="text-emerald-400">+{stats.added}</span>
            <span className="text-rose-400">-{stats.removed}</span>
            <span className="text-zinc-500">={stats.unchanged}</span>
          </div>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-deep-diff"
        className="h-56 shrink-0 border-b border-zinc-800"
        left={
          <div className="flex h-full flex-col" onKeyDown={leftFind.onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1 text-[11px] font-medium text-zinc-400">
              <div className="flex items-center gap-2">
                <span>Left (Baseline / UAT)</span>
                {mode === 'json' && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      leftValidation.valid
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {leftValidation.valid ? 'Valid JSON' : 'Invalid JSON'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={leftFind.openFind}
                  className="text-[10px] text-zinc-400 hover:text-zinc-200"
                >
                  Ctrl+F
                </button>
                <label className="flex cursor-pointer items-center gap-1 text-[10px] text-zinc-300 hover:text-white">
                  <Upload className="h-3 w-3" /> Load
                  <input
                    type="file"
                    accept=".json,.env,.txt"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setLeft(await f.text());
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
            <EditorFindReplaceBar
              open={leftFind.findOpen}
              showReplace={leftFind.showReplace}
              onToggleReplace={leftFind.toggleReplace}
              onClose={leftFind.closeFind}
              text={left}
              onChangeText={setLeft}
              textareaRef={leftRef}
              initialQuery={leftFind.seedQuery}
            />
            <textarea
              ref={leftRef}
              value={left}
              onChange={(e) => setLeft(e.target.value)}
              spellCheck={false}
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none [html.light_&]:bg-white [html.light_&]:text-slate-900"
            />
            {mode === 'json' && !leftValidation.valid && (
              <div className="border-t border-rose-500/30 bg-rose-500/10 px-3 py-1 font-mono text-[11px] text-rose-300">
                {leftValidation.error}
              </div>
            )}
          </div>
        }
        right={
          <div className="flex h-full flex-col" onKeyDown={rightFind.onFindKeyDown}>
          <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1 text-[11px] font-medium text-zinc-400">
            <div className="flex items-center gap-2">
              <span>Right (Target / Prod)</span>
              {mode === 'json' && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    rightValidation.valid
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {rightValidation.valid ? 'Valid JSON' : 'Invalid JSON'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={rightFind.openFind}
                className="text-[10px] text-zinc-400 hover:text-zinc-200"
              >
                Ctrl+F
              </button>
              <label className="flex cursor-pointer items-center gap-1 text-[10px] text-zinc-300 hover:text-white">
                <Upload className="h-3 w-3" /> Load
                <input
                  type="file"
                  accept=".json,.env,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setRight(await f.text());
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
          <EditorFindReplaceBar
            open={rightFind.findOpen}
            showReplace={rightFind.showReplace}
            onToggleReplace={rightFind.toggleReplace}
            onClose={rightFind.closeFind}
            text={right}
            onChangeText={setRight}
            textareaRef={rightRef}
            initialQuery={rightFind.seedQuery}
          />
          <textarea
            ref={rightRef}
            value={right}
            onChange={(e) => setRight(e.target.value)}
            spellCheck={false}
            className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none [html.light_&]:bg-white [html.light_&]:text-slate-900"
          />
          {mode === 'json' && !rightValidation.valid && (
            <div className="border-t border-rose-500/30 bg-rose-500/10 px-3 py-1 font-mono text-[11px] text-rose-300">
              {rightValidation.error}
            </div>
          )}
          </div>
        }
      />

      <div className="flex-1 overflow-auto p-3">
        {parseError && (
          <div className="mb-2 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 font-mono text-xs text-amber-300">
            JSON parse fallback to raw diff: {parseError}
          </div>
        )}
        <div className="overflow-hidden rounded-lg border border-zinc-800 font-mono text-xs">
          {rows.length === 0 ? (
            <div className="p-6 text-center text-zinc-500">
              No differences found.
            </div>
          ) : (
            rows.map((r, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-3 px-3 py-0.5 ${
                  r.type === 'add'
                    ? 'bg-emerald-500/10 text-emerald-300'
                    : r.type === 'del'
                      ? 'bg-rose-500/10 text-rose-300'
                      : 'text-zinc-400'
                }`}
              >
                <span className="w-8 shrink-0 select-none text-right text-[10px] text-zinc-600">
                  {r.leftNo ?? ''}
                </span>
                <span className="w-8 shrink-0 select-none text-right text-[10px] text-zinc-600">
                  {r.rightNo ?? ''}
                </span>
                <span className="w-3 shrink-0 select-none font-bold">
                  {r.type === 'add' ? '+' : r.type === 'del' ? '-' : ' '}
                </span>
                <pre className="flex-1 whitespace-pre-wrap break-all">
                  {r.line || ' '}
                </pre>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
