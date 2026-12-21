import { ChevronDown, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';

interface JsonHighlightProps {
  code: string;
  fontSize?: number;
  wordWrap?: boolean;
}

const TOKEN_RE =
  /("(?:\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g;

function highlightLine(line: string, lineIdx: number): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(
        <span key={`p-${lineIdx}-${lastIdx}`} className="text-zinc-500">
          {line.slice(lastIdx, match.index)}
        </span>
      );
    }

    const token = match[0];
    let cls = 'text-amber-300';
    if (token.startsWith('"')) {
      cls = token.endsWith(':') ? 'text-sky-400' : 'text-emerald-400';
    } else if (token === 'true' || token === 'false') {
      cls = 'text-violet-400';
    } else if (token === 'null') {
      cls = 'text-rose-400';
    }

    parts.push(
      <span key={`t-${lineIdx}-${match.index}`} className={cls}>
        {token}
      </span>
    );
    lastIdx = TOKEN_RE.lastIndex;
  }

  if (lastIdx < line.length) {
    parts.push(
      <span key={`p-${lineIdx}-${lastIdx}`} className="text-zinc-500">
        {line.slice(lastIdx)}
      </span>
    );
  }
  return parts;
}

interface FoldRange {
  startLine: number;
  endLine: number;
  openChar: '{' | '[';
  closeChar: '}' | ']';
}

function computeFoldRanges(lines: string[]): Map<number, FoldRange> {
  const map = new Map<number, FoldRange>();
  const stack: Array<{ line: number; openChar: '{' | '[' }> = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (trimmed.endsWith('{') || trimmed.endsWith('[')) {
      const openChar = trimmed.endsWith('{') ? '{' : '[';
      stack.push({ line: i, openChar });
    } else if (trimmed.startsWith('}') || trimmed.startsWith(']')) {
      const top = stack.pop();
      if (top && i > top.line) {
        map.set(top.line, {
          startLine: top.line,
          endLine: i,
          openChar: top.openChar,
          closeChar: top.openChar === '{' ? '}' : ']',
        });
      }
    }
  }
  return map;
}

/** Syntax-highlighted JSON viewer with line numbers and collapsible blocks. */
export function JsonHighlight({
  code,
  fontSize = 12,
  wordWrap = true,
}: JsonHighlightProps) {
  const lines = useMemo(() => code.split(/\r?\n/), [code]);
  const foldRanges = useMemo(() => computeFoldRanges(lines), [lines]);
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});

  const toggleLine = (lineIdx: number) => {
    setCollapsed((prev) => ({ ...prev, [lineIdx]: !prev[lineIdx] }));
  };

  const visibleRows: Array<{ lineIdx: number; fold?: FoldRange; isCollapsed: boolean }> = [];
  for (let i = 0; i < lines.length; i++) {
    const fold = foldRanges.get(i);
    const isCollapsed = Boolean(fold && collapsed[i]);
    visibleRows.push({ lineIdx: i, fold, isCollapsed });
    if (isCollapsed && fold) {
      i = fold.endLine;
    }
  }

  return (
    <div style={{ fontSize: `${fontSize}px` }} className="font-mono leading-relaxed">
      {foldRanges.size > 0 && (
        <div className="mb-1.5 flex items-center gap-2 text-[10px] text-zinc-500">
          <button
            type="button"
            onClick={() => setCollapsed({})}
            className="rounded px-1.5 py-0.5 hover:bg-zinc-800 hover:text-zinc-200"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={() => {
              const next: Record<number, boolean> = {};
              for (const k of foldRanges.keys()) {
                if (k > 0) next[k] = true;
              }
              setCollapsed(next);
            }}
            className="rounded px-1.5 py-0.5 hover:bg-zinc-800 hover:text-zinc-200"
          >
            Collapse Nested
          </button>
        </div>
      )}
      <div className={wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'}>
        {visibleRows.map(({ lineIdx, fold, isCollapsed }) => {
          const line = lines[lineIdx] ?? '';
          return (
            <div key={lineIdx} className="flex items-start hover:bg-zinc-900/40">
              <span className="w-9 shrink-0 select-none pr-2 text-right text-[10px] text-zinc-600">
                {lineIdx + 1}
              </span>
              <span className="flex w-4 shrink-0 items-center justify-center pt-0.5">
                {fold ? (
                  <button
                    type="button"
                    aria-label={isCollapsed ? `Expand line ${lineIdx + 1}` : `Collapse line ${lineIdx + 1}`}
                    onClick={() => toggleLine(lineIdx)}
                    className="rounded text-zinc-500 hover:text-zinc-200"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                {highlightLine(line, lineIdx)}
                {isCollapsed && fold && (
                  <button
                    type="button"
                    onClick={() => toggleLine(lineIdx)}
                    className="ml-1 rounded border border-zinc-700 bg-zinc-800/80 px-1.5 py-0 text-[10px] text-zinc-300 hover:border-indigo-500"
                  >
                    ... {fold.endLine - fold.startLine - 1} lines {fold.closeChar}
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
