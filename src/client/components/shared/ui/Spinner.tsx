import { Loader2 } from 'lucide-react';

export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <Loader2 style={{ width: size, height: size }} className={`animate-spin text-indigo-400 ${className}`.trim()} />;
}
