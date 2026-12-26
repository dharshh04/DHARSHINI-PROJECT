import { Dialog as D } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

export const Sheet = D.Root;
export const SheetTrigger = D.Trigger;
export const SheetClose = D.Close;

/** Side panel (mobile navigation, detail drawers). */
export function SheetContent({ side = 'right', className, children, title, description, ...props }) {
  const sides = {
    left: 'inset-y-0 left-0 h-full w-[86%] max-w-sm border-r data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left',
    right: 'inset-y-0 right-0 h-full w-full max-w-md border-l data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right',
  };
  return (
    <D.Portal>
      <D.Overlay className="data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 fixed inset-0 z-50 bg-slate-950/40" />
      <D.Content
        className={cn(
          'bg-card data-[state=open]:animate-in data-[state=closed]:animate-out fixed z-50 flex flex-col shadow-[var(--shadow-lift)] duration-300',
          sides[side],
          className
        )}
        {...props}
      >
        {title ? (
          <div className="flex items-start justify-between gap-3 border-b p-5">
            <div>
              <D.Title className="font-display text-lg font-semibold">{title}</D.Title>
              {description ? <D.Description className="text-muted-foreground mt-0.5 text-sm">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close className="text-muted-foreground hover:bg-muted rounded-lg p-1.5" aria-label="Close">
              <X className="size-4" />
            </D.Close>
          </div>
        ) : (
          <>
            <D.Title className="sr-only">Panel</D.Title>
            <D.Description className="sr-only">Panel</D.Description>
          </>
        )}
        <div className="scrollbar-thin flex-1 overflow-y-auto">{children}</div>
      </D.Content>
    </D.Portal>
  );
}
