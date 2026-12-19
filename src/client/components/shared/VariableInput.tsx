import { forwardRef, type InputHTMLAttributes, useRef } from 'react';
import type { KeyValuePair } from '../../../shared/types';

function renderHighlightedSegments(
  value: string,
  availableVars: Record<string, string>,
  pathParams?: KeyValuePair[]
) {
  // Match {{var}} OR {param} (single braces) OR /:param
  const tokenRegex = /(\{\{[^}]+\}\}|(?<!\{)\{[a-zA-Z_][a-zA-Z0-9_]*\}(?!\})|(?<=\/):[a-zA-Z_][a-zA-Z0-9_]*)/g;
  const parts: Array<{ text: string; kind: 'text' | 'resolved' | 'unresolved' | 'placeholder-ok' | 'placeholder-missing' }> = [];

  let lastIdx = 0;
  for (const m of value.matchAll(tokenRegex)) {
    const idx = m.index ?? 0;
    if (idx > lastIdx) {
      parts.push({ text: value.slice(lastIdx, idx), kind: 'text' });
    }
    const token = m[0];
    if (token.startsWith('{{') && token.endsWith('}}')) {
      const varName = token.slice(2, -2).trim();
      const isDynamic = varName.startsWith('$');
      const isResolved =
        isDynamic ||
        (Object.prototype.hasOwnProperty.call(availableVars, varName) &&
          availableVars[varName] !== undefined &&
          availableVars[varName] !== '');
      parts.push({
        text: token,
        kind: isResolved ? 'resolved' : 'unresolved',
      });
    } else if (pathParams) {
      const pName = token.startsWith(':') ? token.slice(1) : token.slice(1, -1);
      const found = pathParams.find(
        (p) => p.enabled && p.key === pName && p.value.trim() !== ''
      );
      parts.push({
        text: token,
        kind: found ? 'placeholder-ok' : 'placeholder-missing',
      });
    } else {
      parts.push({ text: token, kind: 'text' });
    }
    lastIdx = idx + token.length;
  }
  if (lastIdx < value.length) {
    parts.push({ text: value.slice(lastIdx), kind: 'text' });
  }

  return parts.map((p, i) => {
    if (p.kind === 'resolved') {
      return (
        <span key={i} className="rounded bg-emerald-500/20 text-emerald-300">
          {p.text}
        </span>
      );
    }
    if (p.kind === 'unresolved' || p.kind === 'placeholder-missing') {
      return (
        <span
          key={i}
          className="rounded bg-rose-500/25 text-rose-400 underline decoration-rose-500/80"
        >
          {p.text}
        </span>
      );
    }
    if (p.kind === 'placeholder-ok') {
      return (
        <span key={i} className="rounded bg-sky-500/20 text-sky-300">
          {p.text}
        </span>
      );
    }
    return (
      <span key={i} className="text-zinc-100">
        {p.text}
      </span>
    );
  });
}

export const VariableInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
    value: string;
    onChangeValue: (val: string) => void;
    availableVars: Record<string, string>;
    pathParams?: KeyValuePair[];
  }
>(function VariableInput(
  { value, onChangeValue, availableVars, pathParams, className = '', ...rest },
  ref
) {
  const overlayRef = useRef<HTMLDivElement>(null);

  return (
    <div className="relative w-full rounded-md bg-zinc-900/70">
      <div
        ref={overlayRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre rounded-md border border-transparent px-3 py-2 font-mono text-xs"
      >
        {value ? (
          renderHighlightedSegments(value, availableVars, pathParams)
        ) : (
          <span className="text-zinc-600">{rest.placeholder}</span>
        )}
      </div>
      <input
        ref={ref}
        type="text"
        value={value}
        onChange={(e) => onChangeValue(e.target.value)}
        onScroll={(e) => {
          if (overlayRef.current) {
            overlayRef.current.scrollLeft = e.currentTarget.scrollLeft;
          }
        }}
        {...rest}
        placeholder=""
        className={`relative z-10 w-full rounded-md border border-zinc-700 bg-transparent px-3 py-2 font-mono text-xs text-transparent caret-zinc-100 focus:border-indigo-500 focus:outline-none ${className}`}
      />
    </div>
  );
});
