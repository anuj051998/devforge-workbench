import { type HTMLAttributes } from 'react';

export type BadgeVariant = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
  primary: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
  success: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  warning: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  danger: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

/** Compact status/tag badge primitive. */
export function Badge({ variant = 'neutral', className = '', ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${BADGE_CLASSES[variant]} ${className}`.trim()}
      {...props}
    />
  );
}
