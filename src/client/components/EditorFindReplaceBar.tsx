import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Replace,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface EditorFindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  onToggleReplace: () => void;
  onClose: () => void;
  text: string;
  onChangeText: (next: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  initialQuery?: string;
}

interface MatchRange {
  start: number;
  end: number;
}

function findMatches(
  text: string,
  query: string,
  caseSensitive: boolean,
  useRegex: boolean
): { matches: MatchRange[]; error?: string } {
  if (!query) return { matches: [] };
  const matches: MatchRange[] = [];
  try {
    if (useRegex) {
      const flags = caseSensitive ? 'g' : 'gi';
      const re = new RegExp(query, flags);
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        if (m[0].length === 0) {
          re.lastIndex++;
          continue;
        }
        matches.push({ start: m.index, end: m.index + m[0].length });
        if (matches.length >= 2000) break;
      }
      return { matches };
    }

    const hay = caseSensitive ? text : text.toLowerCase();
    const needle = caseSensitive ? query : query.toLowerCase();
    let pos = 0;
    while (pos <= hay.length) {
      const idx = hay.indexOf(needle, pos);
      if (idx === -1) break;
      matches.push({ start: idx, end: idx + needle.length });
      pos = idx + needle.length;
      if (matches.length >= 2000) break;
    }
    return { matches };
  } catch (err) {
    return {
      matches: [],
      error: err instanceof Error ? err.message : 'Invalid regex',
    };
  }
}

export function EditorFindReplaceBar({
  open,
  showReplace,
  onToggleReplace,
  onClose,
  text,
  onChangeText,
  textareaRef,
  initialQuery,
}: EditorFindReplaceBarProps) {
  const findInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initialQuery ?? '');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (open) {
      if (initialQuery) setQuery(initialQuery);
      setTimeout(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      }, 0);
    }
  }, [open, initialQuery]);

  const { matches, error } = useMemo(
    () => findMatches(text, query, caseSensitive, useRegex),
    [text, query, caseSensitive, useRegex]
  );

  useEffect(() => {
    if (matches.length === 0) setActiveIdx(0);
    else if (activeIdx >= matches.length) setActiveIdx(0);
  }, [matches.length, activeIdx]);

  const selectMatchInEditor = useCallback(
    (idx: number) => {
      const ta = textareaRef.current;
      const m = matches[idx];
      if (!ta || !m) return;
      ta.focus();
      ta.setSelectionRange(m.start, m.end);
      // Scroll line into view approximately
      const linesBefore = text.slice(0, m.start).split('\n').length - 1;
      const lineHeight = 18;
      const targetScroll = Math.max(0, linesBefore * lineHeight - ta.clientHeight / 3);
      ta.scrollTop = targetScroll;
      setTimeout(() => findInputRef.current?.focus(), 0);
    },
    [matches, text, textareaRef]
  );

  const stepMatch = (delta: number) => {
    if (matches.length === 0) return;
    const next = (activeIdx + delta + matches.length) % matches.length;
    setActiveIdx(next);
    selectMatchInEditor(next);
  };

  const replaceCurrent = () => {
    if (matches.length === 0) return;
    const m = matches[activeIdx] ?? matches[0];
    if (!m) return;
    const nextText = text.slice(0, m.start) + replacement + text.slice(m.end);
    onChangeText(nextText);
    setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.setSelectionRange(m.start, m.start + replacement.length);
      }
    }, 0);
  };

  const replaceAll = () => {
    if (matches.length === 0 || !query) return;
    try {
      if (useRegex) {
        const re = new RegExp(query, caseSensitive ? 'g' : 'gi');
        onChangeText(text.replace(re, replacement));
      } else {
        const parts: string[] = [];
        let last = 0;
        for (const m of matches) {
          parts.push(text.slice(last, m.start), replacement);
          last = m.end;
        }
        parts.push(text.slice(last));
        onChangeText(parts.join(''));
      }
    } catch {
      // ignore invalid regex
    }
  };

  if (!open) return null;

  return (
    <div
      className="z-30 flex flex-col gap-1.5 border-b border-zinc-800 bg-zinc-900/95 px-3 py-2 text-xs shadow-lg"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
          textareaRef.current?.focus();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleReplace}
          title={showReplace ? 'Hide Replace' : 'Show Replace (Ctrl+H)'}
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
        >
          {showReplace ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>

        <div className="relative flex flex-1 items-center min-w-[160px]">
          <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-zinc-500" />
          <input
            ref={findInputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find..."
            className="w-full rounded border border-zinc-700 bg-zinc-950 py-1 pl-7 pr-2 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => setCaseSensitive((v) => !v)}
          title="Match Case"
          className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
            caseSensitive
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
              : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Aa
        </button>
        <button
          type="button"
          onClick={() => setUseRegex((v) => !v)}
          title="Use Regular Expression"
          className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
            useRegex
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
              : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          .*
        </button>

        <span className="min-w-[68px] text-center font-mono text-[11px] text-zinc-400">
          {error
            ? 'Invalid'
            : query
              ? matches.length > 0
                ? `${activeIdx + 1} of ${matches.length}`
                : 'No results'
              : '0 results'}
        </span>

        <button
          type="button"
          onClick={() => stepMatch(-1)}
          disabled={matches.length === 0}
          title="Previous Match (Shift+Enter)"
          className="rounded border border-zinc-700 bg-zinc-950 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => stepMatch(1)}
          disabled={matches.length === 0}
          title="Next Match (Enter)"
          className="rounded border border-zinc-700 bg-zinc-950 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            textareaRef.current?.focus();
          }}
          title="Close (Esc)"
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {showReplace && (
        <div className="flex flex-wrap items-center gap-1.5 pl-6">
          <div className="relative flex flex-1 items-center min-w-[160px]">
            <Replace className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  replaceCurrent();
                }
              }}
              placeholder="Replace with..."
              className="w-full rounded border border-zinc-700 bg-zinc-950 py-1 pl-7 pr-2 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={replaceCurrent}
            disabled={matches.length === 0}
            className="rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
          >
            Replace
          </button>
          <button
            type="button"
            onClick={replaceAll}
            disabled={matches.length === 0}
            className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            Replace All
          </button>
        </div>
      )}
    </div>
  );
}

export function useEditorFindShortcut(
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
) {
  const [open, setOpen] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [seedQuery, setSeedQuery] = useState<string | undefined>(undefined);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const ta = textareaRef.current;
        if (ta && ta.selectionStart !== ta.selectionEnd) {
          const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
          if (sel && !sel.includes('\n')) setSeedQuery(sel);
        }
        setOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setShowReplace(true);
        setOpen(true);
      }
    },
    [textareaRef]
  );

  return {
    findOpen: open,
    showReplace,
    seedQuery,
    openFind: () => setOpen(true),
    toggleReplace: () => setShowReplace((v) => !v),
    closeFind: () => setOpen(false),
    onFindKeyDown: onKeyDown,
  };
}
