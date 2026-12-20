import { AlertCircle } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { VariableHoverTooltip } from './shared/RichTooltip';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  onSendShortcut?: () => void;
  ariaLabel?: string;
  tabSize?: number;
  showLineNumbers?: boolean;
  autoClosePairs?: boolean;
  language?: 'json' | 'text' | 'javascript' | 'graphql' | 'xml' | 'html';
  availableVars?: Record<string, string>;
}

const PAIRS: Record<string, string> = {
  '{': '}',
  '[': ']',
  '(': ')',
  '"': '"',
};

function validateTemplatedJson(raw: string): { line: number; message: string } | null {
  if (!raw.trim()) return null;
  // Replace unquoted {{var}} with 0 and quoted {{var}} stays valid string
  const sanitized = raw
    .replace(/"[^"]*\{\{[^}]+\}\}[^"]*"/g, '"__VAR__"')
    .replace(/\{\{[^}]+\}\}/g, '0');
  try {
    JSON.parse(sanitized);
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    const lineColMatch = msg.match(/line\s+(\d+)/i);
    if (lineColMatch) {
      return { line: Number(lineColMatch[1]), message: msg };
    }
    const posMatch = msg.match(/position\s+(\d+)/i);
    if (posMatch) {
      const pos = Number(posMatch[1]);
      const line = sanitized.slice(0, pos).split('\n').length;
      return { line, message: msg };
    }
    return { line: 1, message: msg };
  }
}

function renderWithVars(
  text: string,
  baseCls: string,
  availableVars?: Record<string, string>
): React.ReactNode {
  if (!text.includes('{{')) return <span className={baseCls}>{text}</span>;
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(/\{\{([^}]+)\}\}/g)) {
    const idx = m.index ?? 0;
    if (idx > last) {
      parts.push(
        <span key={`t-${last}`} className={baseCls}>
          {text.slice(last, idx)}
        </span>
      );
    }
    const varName = m[1].trim();
    const isDyn = varName.startsWith('$');
    const resolved =
      isDyn ||
      !availableVars ||
      (Object.prototype.hasOwnProperty.call(availableVars, varName) &&
        availableVars[varName] !== undefined &&
        availableVars[varName] !== '');
    parts.push(
      <span
        key={`v-${idx}`}
        data-var-name={varName}
        className={
          resolved
            ? 'rounded bg-emerald-500/20 text-emerald-300'
            : 'rounded bg-rose-500/25 text-rose-400 underline decoration-rose-500/80'
        }
      >
        {m[0]}
      </span>
    );
    last = idx + m[0].length;
  }
  if (last < text.length) {
    parts.push(
      <span key={`t-${last}`} className={baseCls}>
        {text.slice(last)}
      </span>
    );
  }
  return parts;
}

const JSON_LINE_TOKEN_RE =
  /("(?:\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*"\s*:)|("(?:\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*")|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(\{\{[^}]+\}\})|([{}[\],:])/g;

function highlightJsonLine(
  line: string,
  availableVars?: Record<string, string>
): React.ReactNode {
  if (!line) return ' ';
  const nodes: React.ReactNode[] = [];
  let last = 0;
  JSON_LINE_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = JSON_LINE_TOKEN_RE.exec(line)) !== null) {
    if (m.index > last) {
      nodes.push(
        <span key={`w-${last}`} className="text-zinc-200">
          {line.slice(last, m.index)}
        </span>
      );
    }
    const [full, keyColon, strVal, boolNull, numVal, varTok, punct] = m;
    if (keyColon) {
      const colonIdx = keyColon.lastIndexOf(':');
      nodes.push(
        <span key={`k-${m.index}`}>
          <span className="text-sky-400">{keyColon.slice(0, colonIdx)}</span>
          <span className="text-zinc-500">{keyColon.slice(colonIdx)}</span>
        </span>
      );
    } else if (strVal) {
      nodes.push(
        <span key={`s-${m.index}`}>{renderWithVars(strVal, 'text-emerald-300', availableVars)}</span>
      );
    } else if (boolNull) {
      nodes.push(
        <span key={`b-${m.index}`} className="text-purple-400">
          {boolNull}
        </span>
      );
    } else if (numVal) {
      nodes.push(
        <span key={`n-${m.index}`} className="text-amber-300">
          {numVal}
        </span>
      );
    } else if (varTok) {
      nodes.push(
        <span key={`vr-${m.index}`}>{renderWithVars(varTok, 'text-emerald-300', availableVars)}</span>
      );
    } else if (punct) {
      nodes.push(
        <span key={`p-${m.index}`} className="text-zinc-400">
          {punct}
        </span>
      );
    } else {
      nodes.push(full);
    }
    last = m.index + full.length;
  }
  if (last < line.length) {
    nodes.push(
      <span key={`e-${last}`} className="text-zinc-200">
        {line.slice(last)}
      </span>
    );
  }
  return nodes;
}

export function CodeEditor({
  value,
  onChange,
  placeholder,
  rows = 7,
  className = '',
  onSendShortcut,
  ariaLabel = 'Code editor',
  tabSize = 2,
  showLineNumbers = true,
  autoClosePairs = true,
  language = 'text',
  availableVars,
}: CodeEditorProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [hoverVar, setHoverVar] = useState<{ name: string; rect: DOMRect } | null>(null);

  const lines = useMemo(() => value.split('\n'), [value]);
  const lineCount = Math.max(1, lines.length);

  const isJsonLike = useMemo(() => {
    if (language === 'json') return true;
    const t = value.trim();
    return language === 'text' && (t.startsWith('{') || t.startsWith('['));
  }, [language, value]);

  const jsonError = useMemo(
    () => (language === 'json' ? validateTemplatedJson(value) : null),
    [language, value]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onSendShortcut) {
      e.preventDefault();
      onSendShortcut();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const indent = ' '.repeat(tabSize);
      const next = value.slice(0, start) + indent + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + indent.length;
      });
      return;
    }

    if (autoClosePairs && e.key in PAIRS && el.selectionStart === el.selectionEnd) {
      const start = el.selectionStart;
      const close = PAIRS[e.key];
      if (e.key === '"' && value[start] === '"') return;
      e.preventDefault();
      const next = value.slice(0, start) + e.key + close + value.slice(start);
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 1;
      });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    const ov = overlayRef.current;
    if (!ov || !availableVars) {
      if (hoverVar) setHoverVar(null);
      return;
    }
    const spans = ov.querySelectorAll<HTMLElement>('[data-var-name]');
    let hit: { name: string; rect: DOMRect } | null = null;
    for (const sp of spans) {
      const r = sp.getBoundingClientRect();
      if (
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom
      ) {
        const name = sp.dataset.varName;
        if (name) {
          hit = { name, rect: r };
          break;
        }
      }
    }
    setHoverVar(hit);
  };

  const useOverlay = isJsonLike || Boolean(availableVars && value.includes('{{'));

  return (
    <div className="flex flex-col overflow-hidden rounded-md border border-zinc-800 bg-zinc-900/70 focus-within:border-indigo-500">
      <div className="relative flex overflow-hidden">
        {showLineNumbers && (
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="select-none overflow-hidden border-r border-zinc-800/80 bg-zinc-950/40 px-2 py-2.5 text-right font-mono text-[11px] leading-relaxed text-zinc-600"
          >
            {Array.from({ length: lineCount }, (_, i) => {
              const isErrLine = jsonError?.line === i + 1;
              return (
                <div
                  key={i}
                  className={
                    isErrLine
                      ? 'rounded bg-rose-500/25 px-1 font-bold text-rose-300'
                      : ''
                  }
                >
                  {i + 1}
                </div>
              );
            })}
          </div>
        )}

        <div className="relative flex-1 overflow-hidden">
          {useOverlay && (
            <div
              ref={overlayRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden p-2.5 font-mono text-xs leading-relaxed"
            >
              {value ? (
                lines.map((ln, idx) => {
                  const isErrLine = jsonError?.line === idx + 1;
                  return (
                    <div
                      key={idx}
                      className={`whitespace-pre-wrap break-words ${
                        isErrLine ? 'rounded bg-rose-500/15' : ''
                      }`}
                    >
                      {isJsonLike
                        ? highlightJsonLine(ln, availableVars)
                        : renderWithVars(ln || ' ', 'text-zinc-100', availableVars)}
                    </div>
                  );
                })
              ) : (
                <span className="text-zinc-600">{placeholder}</span>
              )}
            </div>
          )}

          <textarea
            aria-label={ariaLabel}
            rows={rows}
            value={value}
            onChange={(e) => {
              setHoverVar(null);
              onChange(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverVar(null)}
            onScroll={(e) => {
              if (overlayRef.current) {
                overlayRef.current.scrollTop = e.currentTarget.scrollTop;
                overlayRef.current.scrollLeft = e.currentTarget.scrollLeft;
              }
              if (gutterRef.current) {
                gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            placeholder={useOverlay ? '' : placeholder}
            spellCheck={false}
            className={`relative z-10 w-full resize-y bg-transparent p-2.5 font-mono text-xs leading-relaxed focus:outline-none ${
              useOverlay
                ? 'text-transparent caret-zinc-100'
                : 'text-zinc-100 placeholder:text-zinc-600'
            } ${className}`}
          />
        </div>
      </div>

      {jsonError && (
        <div className="flex items-center gap-1.5 border-t border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-[11px] text-rose-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span className="truncate">
            Line {jsonError.line}: {jsonError.message}
          </span>
        </div>
      )}

      {hoverVar && availableVars && (
        <VariableHoverTooltip
          varName={hoverVar.name}
          rect={hoverVar.rect}
          availableVars={availableVars}
        />
      )}
    </div>
  );
}
