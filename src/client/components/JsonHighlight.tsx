import { useMemo } from 'react';

interface JsonHighlightProps {
  code: string;
  fontSize?: number;
  wordWrap?: boolean;
}

const TOKEN_RE =
  /("(?:\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g;

export function JsonHighlight({
  code,
  fontSize = 12,
  wordWrap = true,
}: JsonHighlightProps) {
  const nodes = useMemo(() => {
    const parts: React.ReactNode[] = [];
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    TOKEN_RE.lastIndex = 0;

    while ((match = TOKEN_RE.exec(code)) !== null) {
      if (match.index > lastIdx) {
        parts.push(
          <span key={`p-${lastIdx}`} className="text-zinc-500">
            {code.slice(lastIdx, match.index)}
          </span>
        );
      }

      const token = match[0];
      let cls = 'text-amber-300'; // number
      if (token.startsWith('"')) {
        if (token.endsWith(':')) {
          cls = 'text-sky-400'; // JSON key
        } else {
          cls = 'text-emerald-400'; // string
        }
      } else if (token === 'true' || token === 'false') {
        cls = 'text-violet-400';
      } else if (token === 'null') {
        cls = 'text-rose-400';
      }

      parts.push(
        <span key={`t-${match.index}`} className={cls}>
          {token}
        </span>
      );
      lastIdx = TOKEN_RE.lastIndex;
    }

    if (lastIdx < code.length) {
      parts.push(
        <span key={`p-${lastIdx}`} className="text-zinc-500">
          {code.slice(lastIdx)}
        </span>
      );
    }
    return parts;
  }, [code]);

  return (
    <pre
      style={{ fontSize: `${fontSize}px` }}
      className={`font-mono leading-relaxed ${
        wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
      }`}
    >
      {nodes}
    </pre>
  );
}
