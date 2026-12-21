import { Loader2 } from 'lucide-react';

export function LoadingSpinner({
  label = 'Loading...',
  overlay = false,
}: {
  label?: string;
  overlay?: boolean;
}) {
  if (overlay) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[1px]">
        <div className="flex items-center gap-2.5 rounded-lg border border-zinc-800 bg-zinc-950/95 px-4 py-2.5 text-xs text-zinc-300 shadow-xl">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          <span>{label}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 items-center justify-center bg-zinc-950 p-6">
      <div className="flex items-center gap-2.5 rounded-lg border border-zinc-800/70 bg-zinc-900/40 px-4 py-2.5 text-xs text-zinc-300">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
        <span>{label}</span>
      </div>
    </div>
  );
}
