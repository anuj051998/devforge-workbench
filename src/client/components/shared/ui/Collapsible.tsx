import * as CollapsiblePrimitive from '@radix-ui/react-collapsible';
import { ChevronRight } from 'lucide-react';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef, type ReactNode } from 'react';

export const Collapsible = CollapsiblePrimitive.Root;
export const CollapsibleTrigger = CollapsiblePrimitive.Trigger;
export const CollapsibleContent = CollapsiblePrimitive.Content;

export interface AppCollapsibleProps {
  title: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}

/** Convenience wrapper around Radix Collapsible for replacing raw <details> blocks. */
export const AppCollapsible = forwardRef<HTMLDivElement, AppCollapsibleProps>(
  ({ title, defaultOpen = false, open, onOpenChange, children, className = '' }, ref) => (
    <Collapsible
      ref={ref}
      defaultOpen={defaultOpen}
      open={open}
      onOpenChange={onOpenChange}
      className={`rounded-md border border-zinc-800/80 bg-zinc-900/30 p-2 ${className}`.trim()}
    >
      <CollapsibleTrigger className="group flex w-full cursor-pointer items-center gap-1.5 text-left text-[11px] font-medium text-zinc-400 hover:text-zinc-200 focus:outline-none">
        <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
        <span>{title}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">{children}</CollapsibleContent>
    </Collapsible>
  )
);
AppCollapsible.displayName = 'AppCollapsible';
