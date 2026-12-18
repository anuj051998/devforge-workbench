import { useMemo } from 'react';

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
}

const PAIRS: Record<string, string> = {
  '{': '}',
  '[': ']',
  '(': ')',
  '"': '"',
};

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
}: CodeEditorProps) {
  const lineCount = useMemo(() => Math.max(1, value.split('\n').length), [value]);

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
      // Avoid double-closing quotes if next char is already the same quote
      if (e.key === '"' && value[start] === '"') return;
      e.preventDefault();
      const next = value.slice(0, start) + e.key + close + value.slice(start);
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 1;
      });
    }
  };

  return (
    <div className="flex overflow-hidden rounded-md border border-zinc-800 bg-zinc-900/70 focus-within:border-indigo-500">
      {showLineNumbers && (
        <div
          aria-hidden="true"
          className="select-none border-r border-zinc-800/80 bg-zinc-950/40 px-2 py-2.5 text-right font-mono text-[11px] leading-relaxed text-zinc-600"
        >
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
      )}
      <textarea
        aria-label={ariaLabel}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        spellCheck={false}
        className={`w-full resize-y bg-transparent p-2.5 font-mono text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:outline-none ${className}`}
      />
    </div>
  );
}
