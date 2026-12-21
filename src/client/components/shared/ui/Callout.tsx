import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import { type HTMLAttributes, type ReactNode } from 'react';

export type CalloutVariant = 'info' | 'success' | 'warning' | 'danger';

const CALLOUT_STYLES: Record<CalloutVariant, { box: string; Icon: typeof Info }> = {
  info: { box: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200', Icon: Info },
  success: { box: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200', Icon: CheckCircle2 },
  warning: { box: 'border-amber-500/30 bg-amber-500/10 text-amber-200', Icon: AlertTriangle },
  danger: { box: 'border-rose-500/30 bg-rose-500/10 text-rose-200', Icon: AlertCircle },
};

export interface CalloutProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  variant?: CalloutVariant;
  title?: ReactNode;
}

/** Inline alert/callout banner for info, warning, success, and error messages. */
export function Callout({ variant = 'info', title, children, className = '', ...props }: CalloutProps) {
  const { box, Icon } = CALLOUT_STYLES[variant];
  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs ${box} ${className}`.trim()}
      {...props}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <div className="font-semibold">{title}</div>}
        <div className="opacity-90">{children}</div>
      </div>
    </div>
  );
}
