import { forwardRef, type TextareaHTMLAttributes } from 'react';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  mono?: boolean;
}

/** Shared textarea primitive with consistent theme & focus styles. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ mono = false, className = '', ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={`w-full rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${mono ? 'font-mono' : ''} ${className}`.trim()}
        {...props}
      />
    );
  }
);
Textarea.displayName = 'Textarea';
export const TextArea = Textarea;
