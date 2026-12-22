import { ChevronDown, ChevronRight, Columns2, List } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';

interface ParsedDiffFile {
  header: string;
  filePath: string;
  additions: number;
  deletions: number;
  lines: string[];
}

interface SideBySideRow {
  leftNum?: number;
  leftText: string;
  leftKind: 'ctx' | 'del' | 'empty' | 'hunk';
  rightNum?: number;
  rightText: string;
  rightKind: 'ctx' | 'add' | 'empty' | 'hunk';
}

const CODE_TOKEN_RE =
  /("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b(?:import|export|from|const|let|var|function|return|if|else|for|while|switch|case|break|async|await|try|catch|throw|new|class|interface|type|extends|implements|true|false|null|undefined|void)\b|\b\d+(?:\.\d+)?\b|\/\/.*$)/g;

function highlightCodeTokens(text: string): React.ReactNode {
  if (!text) return ' ';
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  CODE_TOKEN_RE.lastIndex = 0;

  while ((m = CODE_TOKEN_RE.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(text.slice(last, m.index));
    }
    const tok = m[0];
    let cls = 'text-amber-300';
    if (tok.startsWith('//')) cls = 'text-zinc-500 italic';
    else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) cls = 'text-emerald-300';
    else if (/^(true|false|null|undefined)$/.test(tok)) cls = 'text-violet-300';
    else if (/^[a-zA-Z]/.test(tok)) cls = 'text-sky-300 font-medium';

    parts.push(
      <span key={`${m.index}-${tok}`} className={cls}>
        {tok}
      </span>
    );
    last = CODE_TOKEN_RE.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function splitDiffByFile(diffText: string): ParsedDiffFile[] {
  const rawLines = diffText.split(/\r?\n/);
  const files: ParsedDiffFile[] = [];
  let cur: ParsedDiffFile | null = null;

  for (const line of rawLines) {
    if (line.startsWith('diff --git ')) {
      if (cur) files.push(cur);
      const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      cur = {
        header: line,
        filePath: (m?.[2] ?? m?.[1] ?? 'file').trim(),
        additions: 0,
        deletions: 0,
        lines: [],
      };
      continue;
    }
    if (!cur) {
      cur = { header: '', filePath: 'Diff', additions: 0, deletions: 0, lines: [] };
    }
    cur.lines.push(line);
    if (line.startsWith('+') && !line.startsWith('+++')) cur.additions++;
    else if (line.startsWith('-') && !line.startsWith('---')) cur.deletions++;
  }
  if (cur && (cur.lines.length > 0 || cur.header)) files.push(cur);
  return files;
}

function buildSideBySide(lines: string[]): SideBySideRow[] {
  const rows: SideBySideRow[] = [];
  let leftLine = 0;
  let rightLine = 0;
  const delQueue: Array<{ num: number; text: string }> = [];
  const addQueue: Array<{ num: number; text: string }> = [];

  const flushQueues = () => {
    const len = Math.max(delQueue.length, addQueue.length);
    for (let i = 0; i < len; i++) {
      const d = delQueue[i];
      const a = addQueue[i];
      rows.push({
        leftNum: d?.num,
        leftText: d?.text ?? '',
        leftKind: d ? 'del' : 'empty',
        rightNum: a?.num,
        rightText: a?.text ?? '',
        rightKind: a ? 'add' : 'empty',
      });
    }
    delQueue.length = 0;
    addQueue.length = 0;
  };

  for (const line of lines) {
    if (line.startsWith('index ') || line.startsWith('--- ') || line.startsWith('+++ ') || line.startsWith('new file') || line.startsWith('deleted file')) {
      continue;
    }
    if (line.startsWith('@@')) {
      flushQueues();
      const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (m) {
        leftLine = Number(m[1]) - 1;
        rightLine = Number(m[2]) - 1;
      }
      rows.push({
        leftText: line,
        leftKind: 'hunk',
        rightText: line,
        rightKind: 'hunk',
      });
      continue;
    }
    if (line.startsWith('-')) {
      leftLine++;
      delQueue.push({ num: leftLine, text: line.slice(1) });
    } else if (line.startsWith('+')) {
      rightLine++;
      addQueue.push({ num: rightLine, text: line.slice(1) });
    } else {
      flushQueues();
      leftLine++;
      rightLine++;
      const text = line.startsWith(' ') ? line.slice(1) : line;
      rows.push({
        leftNum: leftLine,
        leftText: text,
        leftKind: 'ctx',
        rightNum: rightLine,
        rightText: text,
        rightKind: 'ctx',
      });
    }
  }
  flushQueues();
  return rows;
}

export interface JsonDiffEntry {
  path: string;
  kind: 'added' | 'removed' | 'changed';
  before?: unknown;
  after?: unknown;
}

/** Recursively computes exact structural differences between two JSON-like values. */
export function computeJsonDiffEntries(
  left: unknown,
  right: unknown,
  basePath = '$',
  maxEntries = 200
): JsonDiffEntry[] {
  const entries: JsonDiffEntry[] = [];

  const walk = (a: unknown, b: unknown, p: string) => {
    if (entries.length >= maxEntries) return;
    if (Object.is(a, b)) return;

    const aIsArr = Array.isArray(a);
    const bIsArr = Array.isArray(b);
    if (aIsArr && bIsArr) {
      const len = Math.max(a.length, b.length);
      for (let i = 0; i < len && entries.length < maxEntries; i++) {
        const itemPath = `${p}[${i}]`;
        if (i >= a.length) {
          entries.push({ path: itemPath, kind: 'added', after: b[i] });
        } else if (i >= b.length) {
          entries.push({ path: itemPath, kind: 'removed', before: a[i] });
        } else {
          walk(a[i], b[i], itemPath);
        }
      }
      return;
    }

    const aIsObj = a !== null && typeof a === 'object' && !aIsArr;
    const bIsObj = b !== null && typeof b === 'object' && !bIsArr;
    if (aIsObj && bIsObj) {
      const aObj = a as Record<string, unknown>;
      const bObj = b as Record<string, unknown>;
      const keys = Array.from(new Set([...Object.keys(aObj), ...Object.keys(bObj)])).sort();
      for (const k of keys) {
        if (entries.length >= maxEntries) break;
        const childPath = p === '$' ? k : `${p}.${k}`;
        const hasA = Object.prototype.hasOwnProperty.call(aObj, k);
        const hasB = Object.prototype.hasOwnProperty.call(bObj, k);
        if (!hasA) {
          entries.push({ path: childPath, kind: 'added', after: bObj[k] });
        } else if (!hasB) {
          entries.push({ path: childPath, kind: 'removed', before: aObj[k] });
        } else {
          walk(aObj[k], bObj[k], childPath);
        }
      }
      return;
    }

    entries.push({ path: p, kind: 'changed', before: a, after: b });
  };

  walk(left, right, basePath);
  return entries;
}

/** Builds a unified diff string (`diff --git ...`) between two text payloads for DiffViewer. */
export function buildUnifiedDiff(
  leftText: string,
  rightText: string,
  label = 'compare.json'
): string {
  if (leftText === rightText) return '';
  const a = leftText.split(/\r?\n/);
  const b = rightText.split(/\r?\n/);
  const header = `diff --git a/${label} b/${label}\n@@ -1,${a.length} +1,${b.length} @@`;

  if (a.length * b.length <= 250_000) {
    const m = a.length;
    const n = b.length;
    const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const body: string[] = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        body.push(` ${a[i]}`);
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        body.push(`-${a[i]}`);
        i++;
      } else {
        body.push(`+${b[j]}`);
        j++;
      }
    }
    while (i < m) body.push(`-${a[i++]}`);
    while (j < n) body.push(`+${b[j++]}`);
    return `${header}\n${body.join('\n')}`;
  }

  // Fallback for very large payloads (>250k cell matrix)
  const maxLen = Math.max(a.length, b.length);
  const body: string[] = [];
  for (let k = 0; k < maxLen; k++) {
    if (a[k] === b[k]) {
      body.push(` ${a[k] ?? ''}`);
    } else {
      if (k < a.length) body.push(`-${a[k]}`);
      if (k < b.length) body.push(`+${b[k]}`);
    }
  }
  return `${header}\n${body.join('\n')}`;
}

const DEFAULT_DIFF_LINE_LIMIT = 200;

/** Syntax-highlighted unified & side-by-side diff viewer with collapsible per-file sections. */
export function DiffViewer({
  diffText,
  emptyMessage = 'No diff to display.',
  maxInitialLines = DEFAULT_DIFF_LINE_LIMIT,
}: {
  diffText: string;
  emptyMessage?: string;
  maxInitialLines?: number;
}) {
  const files = useMemo(() => (diffText.trim() ? splitDiffByFile(diffText) : []), [diffText]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [mode, setMode] = useState<'unified' | 'split'>('unified');

  if (files.length === 0) {
    return (
      <div className="flex min-h-[180px] items-center justify-center rounded-md border border-dashed border-zinc-800 p-4 text-xs text-zinc-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-2 font-mono text-[11px]">
      <div className="flex items-center justify-end gap-1">
        <Button
          size="xs"
          variant={mode === 'unified' ? 'primary' : 'outline'}
          onClick={() => setMode('unified')}
        >
          <List className="h-3 w-3" /> Unified
        </Button>
        <Button
          size="xs"
          variant={mode === 'split' ? 'primary' : 'outline'}
          onClick={() => setMode('split')}
        >
          <Columns2 className="h-3 w-3" /> Side-by-Side
        </Button>
      </div>

      {files.map((file, idx) => {
        const key = `${file.filePath}-${idx}`;
        const isCollapsed = Boolean(collapsed[key]);
        const isExpanded = Boolean(expandedFiles[key]);
        const splitRows = mode === 'split' && !isCollapsed ? buildSideBySide(file.lines) : [];
        const visibleUnifiedLines = isExpanded ? file.lines : file.lines.slice(0, maxInitialLines);
        const visibleSplitRows = isExpanded ? splitRows : splitRows.slice(0, maxInitialLines);
        const hiddenUnifiedCount = Math.max(0, file.lines.length - visibleUnifiedLines.length);
        const hiddenSplitCount = Math.max(0, splitRows.length - visibleSplitRows.length);

        return (
          <div key={key} className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-950/60">
            <button
              type="button"
              onClick={() => setCollapsed((p) => ({ ...p, [key]: !p[key] }))}
              className="flex w-full items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/60 px-2.5 py-1.5 text-left hover:bg-zinc-900"
            >
              <span className="flex min-w-0 items-center gap-1.5 font-medium text-zinc-200">
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                )}
                <span className="truncate">{file.filePath}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <Badge variant="success">+{file.additions}</Badge>
                <Badge variant="danger">-{file.deletions}</Badge>
              </span>
            </button>

            {!isCollapsed && mode === 'unified' && (
              <div className="max-h-96 overflow-auto leading-relaxed">
                {visibleUnifiedLines.map((line, lineIdx) => {
                  const isAdd = line.startsWith('+') && !line.startsWith('+++');
                  const isDel = line.startsWith('-') && !line.startsWith('---');
                  const isHunk = line.startsWith('@@');
                  const rowCls = isAdd
                    ? 'bg-emerald-500/10'
                    : isDel
                      ? 'bg-rose-500/10'
                      : isHunk
                        ? 'bg-sky-500/10 text-sky-300'
                        : '';
                  const prefix = isAdd ? '+' : isDel ? '-' : ' ';
                  const body = isAdd || isDel ? line.slice(1) : line;
                  return (
                    <div key={lineIdx} className={`flex px-2 py-0.5 ${rowCls}`}>
                      <span className="w-8 shrink-0 select-none pr-2 text-right text-[10px] text-zinc-500">
                        {lineIdx + 1}
                      </span>
                      <span
                        className={`w-4 shrink-0 select-none ${
                          isAdd ? 'text-emerald-400' : isDel ? 'text-rose-400' : 'text-zinc-600'
                        }`}
                      >
                        {isHunk ? '' : prefix}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-all text-zinc-200">
                        {isHunk ? line : highlightCodeTokens(body)}
                      </span>
                    </div>
                  );
                })}
                {hiddenUnifiedCount > 0 && (
                  <div className="flex items-center justify-center border-t border-zinc-800/80 bg-zinc-900/40 p-2">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setExpandedFiles((p) => ({ ...p, [key]: true }))}
                    >
                      Show all {file.lines.length} lines ({hiddenUnifiedCount} more)
                    </Button>
                  </div>
                )}
              </div>
            )}

            {!isCollapsed && mode === 'split' && (
              <div className="max-h-96 overflow-auto leading-relaxed">
                {visibleSplitRows.map((row, rowIdx) => (
                  <div key={rowIdx} className="grid grid-cols-2 divide-x divide-zinc-800/80 border-b border-zinc-900/50">
                    <div
                      className={`flex px-2 py-0.5 ${
                        row.leftKind === 'del'
                          ? 'bg-rose-500/10'
                          : row.leftKind === 'hunk'
                            ? 'bg-sky-500/10 text-sky-300'
                            : row.leftKind === 'empty'
                              ? 'bg-zinc-900/30'
                              : ''
                      }`}
                    >
                      <span className="w-7 shrink-0 select-none pr-1.5 text-right text-[10px] text-zinc-500">
                        {row.leftNum ?? ''}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-all text-zinc-200">
                        {row.leftKind === 'hunk' ? row.leftText : highlightCodeTokens(row.leftText)}
                      </span>
                    </div>
                    <div
                      className={`flex px-2 py-0.5 ${
                        row.rightKind === 'add'
                          ? 'bg-emerald-500/10'
                          : row.rightKind === 'hunk'
                            ? 'bg-sky-500/10 text-sky-300'
                            : row.rightKind === 'empty'
                              ? 'bg-zinc-900/30'
                              : ''
                      }`}
                    >
                      <span className="w-7 shrink-0 select-none pr-1.5 text-right text-[10px] text-zinc-500">
                        {row.rightNum ?? ''}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-all text-zinc-200">
                        {row.rightKind === 'hunk' ? row.rightText : highlightCodeTokens(row.rightText)}
                      </span>
                    </div>
                  </div>
                ))}
                {hiddenSplitCount > 0 && (
                  <div className="flex items-center justify-center border-t border-zinc-800/80 bg-zinc-900/40 p-2">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setExpandedFiles((p) => ({ ...p, [key]: true }))}
                    >
                      Show all {splitRows.length} lines ({hiddenSplitCount} more)
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
