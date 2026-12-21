import { forwardRef, type InputHTMLAttributes, useRef, useState } from 'react';
import type { KeyValuePair } from '../../../shared/types';
import { VariableHoverTooltip } from './RichTooltip';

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
        <span
          key={i}
          data-var-name={p.text.slice(2, -2).trim()}
          className="rounded bg-emerald-500/20 text-emerald-300"
        >
          {p.text}
        </span>
      );
    }
    if (p.kind === 'unresolved' || p.kind === 'placeholder-missing') {
      const isVar = p.text.startsWith('{{');
      const vName = isVar
        ? p.text.slice(2, -2).trim()
        : p.text.startsWith(':')
          ? p.text.slice(1)
          : p.text.slice(1, -1);
      return (
        <span
          key={i}
          data-var-name={vName}
          data-is-path={isVar ? undefined : '1'}
          className="rounded bg-rose-500/25 text-rose-400 underline decoration-rose-500/80"
        >
          {p.text}
        </span>
      );
    }
    if (p.kind === 'placeholder-ok') {
      const pName = p.text.startsWith(':') ? p.text.slice(1) : p.text.slice(1, -1);
      return (
        <span
          key={i}
          data-var-name={pName}
          data-is-path="1"
          className="rounded bg-sky-500/20 text-sky-300"
        >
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
  const [hoverToken, setHoverToken] = useState<{
    name: string;
    isPath: boolean;
    rect: DOMRect;
  } | null>(null);

  return (
    <div className="relative w-full rounded-md bg-zinc-900/70">
      <div
        ref={overlayRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre rounded-md border border-transparent px-3 py-2 font-mono text-xs leading-[normal]"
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
        onChange={(e) => {
          setHoverToken(null);
          onChangeValue(e.target.value);
        }}
        onMouseMove={(e) => {
          const ov = overlayRef.current;
          if (!ov) return;
          const spans = ov.querySelectorAll<HTMLElement>('[data-var-name]');
          let hit: { name: string; isPath: boolean; rect: DOMRect } | null = null;
          for (const sp of spans) {
            const r = sp.getBoundingClientRect();
            if (
              e.clientX >= r.left - 4 &&
              e.clientX <= r.right + 4 &&
              e.clientY >= r.top - 6 &&
              e.clientY <= r.bottom + 6
            ) {
              const name = sp.dataset.varName;
              if (name) {
                hit = { name, isPath: sp.dataset.isPath === '1', rect: r };
                break;
              }
            }
          }
          setHoverToken(hit);
        }}
        onMouseLeave={() => setHoverToken(null)}
        onScroll={(e) => {
          if (overlayRef.current) {
            overlayRef.current.scrollLeft = e.currentTarget.scrollLeft;
          }
        }}
        {...rest}
        placeholder=""
        className={`relative z-10 w-full rounded-md border border-zinc-700 bg-transparent px-3 py-2 font-mono text-xs leading-[normal] text-transparent caret-zinc-100 focus:border-indigo-500 focus:outline-none ${className}`}
      />
      {hoverToken && (
        <VariableHoverTooltip
          varName={hoverToken.name}
          rect={hoverToken.rect}
          availableVars={availableVars}
          pathParamValue={
            hoverToken.isPath
              ? pathParams?.find((p) => p.enabled && p.key === hoverToken.name)?.value ?? ''
              : undefined
          }
        />
      )}
    </div>
  );
});
