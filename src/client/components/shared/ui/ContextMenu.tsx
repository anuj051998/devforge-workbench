import * as ContextMenuPrimitive from '@radix-ui/react-context-menu';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';

export const ContextMenu = ContextMenuPrimitive.Root;
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger;
export const ContextMenuGroup = ContextMenuPrimitive.Group;

export const ContextMenuContent = forwardRef<
  ElementRef<typeof ContextMenuPrimitive.Content>,
  ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Content>
>(({ className = '', ...props }, ref) => (
  <ContextMenuPrimitive.Portal>
    <ContextMenuPrimitive.Content
      ref={ref}
      className={`z-50 max-h-[80vh] min-w-[11rem] overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 p-1 text-zinc-100 shadow-2xl ${className}`.trim()}
      {...props}
    />
  </ContextMenuPrimitive.Portal>
));
ContextMenuContent.displayName = 'ContextMenuContent';

export const ContextMenuItem = forwardRef<
  ElementRef<typeof ContextMenuPrimitive.Item>,
  ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Item>
>(({ className = '', ...props }, ref) => (
  <ContextMenuPrimitive.Item
    ref={ref}
    className={`flex cursor-pointer select-none items-center gap-2 rounded px-2 py-1.5 text-xs text-zinc-200 outline-none focus:bg-indigo-600/20 focus:text-zinc-100 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 ${className}`.trim()}
    {...props}
  />
));
ContextMenuItem.displayName = 'ContextMenuItem';

export const ContextMenuSeparator = forwardRef<
  ElementRef<typeof ContextMenuPrimitive.Separator>,
  ComponentPropsWithoutRef<typeof ContextMenuPrimitive.Separator>
>(({ className = '', ...props }, ref) => (
  <ContextMenuPrimitive.Separator
    ref={ref}
    className={`my-1 h-px bg-zinc-800 ${className}`.trim()}
    {...props}
  />
));
ContextMenuSeparator.displayName = 'ContextMenuSeparator';
