import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';

export interface CheckboxProps extends ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> {
  label?: string;
}

/** Accessible Radix Checkbox primitive with optional inline label. */
export const Checkbox = forwardRef<ElementRef<typeof CheckboxPrimitive.Root>, CheckboxProps>(
  ({ className = '', label, ...props }, ref) => {
    const box = (
      <CheckboxPrimitive.Root
        ref={ref}
        className={`peer flex h-4 w-4 shrink-0 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-indigo-500 data-[state=checked]:bg-indigo-600 ${className}`.trim()}
        {...props}
      >
        <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
          <Check className="h-3 w-3 stroke-[2.5]" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
    );

    if (!label) return box;
    return (
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
        {box}
        <span>{label}</span>
      </label>
    );
  }
);
Checkbox.displayName = 'Checkbox';
