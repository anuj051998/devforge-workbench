import { AlertCircle } from 'lucide-react';

export function ErrorBanner({
  message,
  className = '',
}: {
  message?: string | null;
  className?: string;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-[11px] text-rose-300 [html.light_&]:border-rose-300 [html.light_&]:bg-rose-50 [html.light_&]:text-rose-700 ${className}`}
    >
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400 [html.light_&]:text-rose-600" />
      <span className="break-words">{message}</span>
    </div>
  );
}
