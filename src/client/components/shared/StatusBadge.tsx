export function StatusBadge({
  status,
  className = '',
}: {
  status: number;
  className?: string;
}) {
  const ok = status >= 200 && status < 300;
  const redirect = status >= 300 && status < 400;
  const clientErr = status >= 400 && status < 500;

  const tone = ok
    ? 'bg-emerald-500/15 text-emerald-400'
    : redirect
      ? 'bg-sky-500/15 text-sky-400'
      : clientErr
        ? 'bg-amber-500/15 text-amber-400'
        : 'bg-rose-500/15 text-rose-400';

  return (
    <span
      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${tone} ${className}`}
    >
      {status > 0 ? status : 'ERR'}
    </span>
  );
}
