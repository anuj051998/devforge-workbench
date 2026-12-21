import { forwardRef, type InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  mono?: boolean;
}

/** Shared text/search/number input primitive with consistent theme & focus styles. */
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ mono = false, className = '', ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={`w-full rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${mono ? 'font-mono' : ''} ${className}`.trim()}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';
export const TextField = Input;
