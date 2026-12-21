import * as SwitchPrimitive from '@radix-ui/react-switch';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';

export interface SwitchProps extends ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  label?: string;
}

/** Accessible Radix Switch primitive with optional inline label. */
export const Switch = forwardRef<ElementRef<typeof SwitchPrimitive.Root>, SwitchProps>(
  ({ className = '', label, ...props }, ref) => {
    const sw = (
      <SwitchPrimitive.Root
        ref={ref}
        className={`peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-zinc-700 bg-zinc-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-indigo-500 data-[state=checked]:bg-indigo-600 ${className}`.trim()}
        {...props}
      >
        <SwitchPrimitive.Thumb className="pointer-events-none block h-3.5 w-3.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-4" />
      </SwitchPrimitive.Root>
    );

    if (!label) return sw;
    return (
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
        {sw}
        <span>{label}</span>
      </label>
    );
  }
);
Switch.displayName = 'Switch';
