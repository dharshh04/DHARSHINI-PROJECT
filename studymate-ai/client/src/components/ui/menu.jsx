import { DropdownMenu as DM, Popover as P, Tooltip as T } from 'radix-ui';
import { Check } from 'lucide-react';
import { cn } from '@/utils/cn';

const surface = 'z-50 rounded-xl border bg-popover text-popover-foreground shadow-[var(--shadow-lift)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95';

// ── Dropdown menu ──
export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;
export const DropdownMenuGroup = DM.Group;

export function DropdownMenuContent({ className, sideOffset = 6, align = 'end', ...props }) {
  return (
    <DM.Portal>
      <DM.Content sideOffset={sideOffset} align={align} className={cn(surface, 'min-w-44 p-1.5', className)} {...props} />
    </DM.Portal>
  );
}
export function DropdownMenuItem({ className, destructive, ...props }) {
  return (
    <DM.Item
      className={cn(
        'relative flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:text-muted-foreground',
        destructive ? 'text-destructive-foreground focus:bg-destructive/10 [&_svg]:!text-destructive-foreground' : 'focus:bg-muted',
        className
      )}
      {...props}
    />
  );
}
export function DropdownMenuCheckboxItem({ className, children, ...props }) {
  return (
    <DM.CheckboxItem className={cn('focus:bg-muted relative flex cursor-pointer items-center gap-2 rounded-lg py-2 pr-2.5 pl-8 text-sm outline-none', className)} {...props}>
      <span className="absolute left-2.5 flex size-4 items-center justify-center">
        <DM.ItemIndicator>
          <Check className="size-4" />
        </DM.ItemIndicator>
      </span>
      {children}
    </DM.CheckboxItem>
  );
}
export function DropdownMenuLabel({ className, ...props }) {
  return <DM.Label className={cn('text-muted-foreground px-2.5 py-1.5 text-xs font-semibold', className)} {...props} />;
}
export function DropdownMenuSeparator({ className, ...props }) {
  return <DM.Separator className={cn('bg-border -mx-1.5 my-1.5 h-px', className)} {...props} />;
}

// ── Popover ──
export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;
export function PopoverContent({ className, sideOffset = 6, align = 'center', ...props }) {
  return (
    <P.Portal>
      <P.Content sideOffset={sideOffset} align={align} className={cn(surface, 'w-72 p-4 outline-none', className)} {...props} />
    </P.Portal>
  );
}

// ── Tooltip ──
export const TooltipProvider = T.Provider;
export function Tooltip({ content, children, side = 'top', disabled = false, delay }) {
  if (disabled || !content) return children;
  return (
    <T.Root delayDuration={delay}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="bg-foreground text-background animate-in fade-in-0 zoom-in-95 z-50 rounded-lg px-2.5 py-1.5 text-xs font-medium shadow-md">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
