import { useState } from 'react';
import { createPortal } from 'react-dom';

export interface RichTooltipProps {
  title: string;
  description?: string;
  badge?: string;
  badgeTone?: 'indigo' | 'emerald' | 'rose' | 'amber';
  shortcut?: string;
  children: React.ReactNode;
}

const BADGE_TONES = {
  indigo: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
  emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  rose: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  amber: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
};

export function FloatingTooltipCard({
  rect,
  title,
  description,
  badge,
  badgeTone = 'indigo',
  shortcut,
  monoDescription = false,
}: {
  rect: DOMRect;
  title: string;
  description?: string;
  badge?: string;
  badgeTone?: 'indigo' | 'emerald' | 'rose' | 'amber';
  shortcut?: string;
  monoDescription?: boolean;
}) {
  if (typeof document === 'undefined') return null;

  const showBelow = rect.top < 110;
  const top = showBelow ? rect.bottom + 6 : rect.top - 6;
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - 320);

  return createPortal(
    <div
      style={{
        position: 'fixed',
        top,
        left,
        transform: showBelow ? 'translateY(0)' : 'translateY(-100%)',
        zIndex: 9999,
      }}
      className="pointer-events-none w-max max-w-[300px] rounded-lg border border-zinc-700/80 bg-zinc-950/95 p-2.5 text-xs shadow-2xl backdrop-blur"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono font-semibold text-zinc-100">{title}</span>
        {badge && (
          <span
            className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${BADGE_TONES[badgeTone]}`}
          >
            {badge}
          </span>
        )}
      </div>
      {description !== undefined && (
        <div
          className={`mt-1 break-all text-[11px] leading-snug text-zinc-300 ${
            monoDescription ? 'font-mono text-emerald-300' : ''
          }`}
        >
          {description}
        </div>
      )}
      {shortcut && (
        <div className="mt-1.5 text-[10px] text-zinc-500">
          Shortcut: <kbd className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-zinc-300">{shortcut}</kbd>
        </div>
      )}
    </div>,
    document.body
  );
}

export function RichTooltip({
  title,
  description,
  badge,
  badgeTone,
  shortcut,
  children,
}: RichTooltipProps) {
  const [rect, setRect] = useState<DOMRect | null>(null);

  return (
    <span
      className="inline-flex"
      onMouseEnter={(e) => setRect(e.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => setRect(null)}
    >
      {children}
      {rect && (
        <FloatingTooltipCard
          rect={rect}
          title={title}
          description={description}
          badge={badge}
          badgeTone={badgeTone}
          shortcut={shortcut}
        />
      )}
    </span>
  );
}

export const DYNAMIC_VAR_DESCRIPTIONS: Record<string, string> = {
  $guid: 'Random UUID v4',
  $uuid: 'Random UUID v4',
  $timestamp: 'Unix timestamp (seconds)',
  $isoTimestamp: 'Current ISO-8601 UTC timestamp',
  $randomInt: 'Random integer (0–1000)',
  $randomEmail: 'Random email address',
  $randomFullName: 'Random full name',
  $randomBoolean: 'Random true / false',
  $randomPhoneNumber: 'Random 10-digit phone number',
};

export function VariableHoverTooltip({
  varName,
  rect,
  availableVars,
  pathParamValue,
}: {
  varName: string;
  rect: DOMRect;
  availableVars: Record<string, string>;
  pathParamValue?: string;
}) {
  const isPathParam = pathParamValue !== undefined;
  const isDynamic = varName.startsWith('$');
  const hasValue =
    !isDynamic &&
    Object.prototype.hasOwnProperty.call(availableVars, varName) &&
    availableVars[varName] !== undefined &&
    availableVars[varName] !== '';

  if (isPathParam) {
    const ok = pathParamValue.trim() !== '';
    return (
      <FloatingTooltipCard
        rect={rect}
        title={`Path :${varName}`}
        badge={ok ? 'Path Param' : 'Empty'}
        badgeTone={ok ? 'indigo' : 'rose'}
        description={ok ? pathParamValue : 'Set value in Path Vars tab'}
        monoDescription={ok}
      />
    );
  }

  if (isDynamic) {
    return (
      <FloatingTooltipCard
        rect={rect}
        title={`{{${varName}}}`}
        badge="Dynamic"
        badgeTone="amber"
        description={DYNAMIC_VAR_DESCRIPTIONS[varName] ?? 'Generated dynamically at send time'}
      />
    );
  }

  return (
    <FloatingTooltipCard
      rect={rect}
      title={`{{${varName}}}`}
      badge={hasValue ? 'Resolved' : 'Unresolved'}
      badgeTone={hasValue ? 'emerald' : 'rose'}
      description={
        hasValue
          ? availableVars[varName]
          : 'Not defined in active Project, Collection, or Environment'
      }
      monoDescription={hasValue}
    />
  );
}
