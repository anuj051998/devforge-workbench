import { type HTMLAttributes } from 'react';

/** Pulsing placeholder skeleton for loading states. */
export function Skeleton({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`animate-pulse rounded-md bg-zinc-800/70 ${className}`.trim()}
      {...props}
    />
  );
}
