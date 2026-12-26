import { Dialog as D, AlertDialog as AD } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';
import { buttonVariants } from './button';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

const overlay = 'fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0';
const panel =
  'fixed left-1/2 top-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-2xl border bg-card p-6 shadow-[var(--shadow-lift)] scrollbar-thin data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 duration-200';

export function DialogContent({ className, children, size = 'md', hideClose = false, ...props }) {
  const width = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' }[size];
  return (
    <D.Portal>
      <D.Overlay className={overlay} />
      <D.Content className={cn(panel, width, className)} {...props}>
        {children}
        {!hideClose && (
          <D.Close className="text-muted-foreground hover:bg-muted hover:text-foreground absolute top-4 right-4 rounded-lg p-1.5 transition-colors" aria-label="Close">
            <X className="size-4" />
          </D.Close>
        )}
      </D.Content>
    </D.Portal>
  );
}

export function DialogHeader({ className, ...props }) {
  return <div className={cn('flex flex-col gap-1.5 pr-8', className)} {...props} />;
}
export function DialogFooter({ className, ...props }) {
  return <div className={cn('flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end', className)} {...props} />;
}
export function DialogTitle({ className, ...props }) {
  return <D.Title className={cn('font-display text-lg font-semibold', className)} {...props} />;
}
export function DialogDescription({ className, ...props }) {
  return <D.Description className={cn('text-muted-foreground text-sm', className)} {...props} />;
}

// ── Alert dialog (destructive confirmations) ──
export const AlertDialog = AD.Root;
export const AlertDialogTrigger = AD.Trigger;

export function AlertDialogContent({ className, ...props }) {
  return (
    <AD.Portal>
      <AD.Overlay className={overlay} />
      <AD.Content className={cn(panel, 'sm:max-w-md', className)} {...props} />
    </AD.Portal>
  );
}
export const AlertDialogHeader = DialogHeader;
export const AlertDialogFooter = DialogFooter;
export function AlertDialogTitle({ className, ...props }) {
  return <AD.Title className={cn('font-display text-lg font-semibold', className)} {...props} />;
}
export function AlertDialogDescription({ className, ...props }) {
  return <AD.Description className={cn('text-muted-foreground text-sm', className)} {...props} />;
}
export function AlertDialogAction({ className, variant = 'destructive', ...props }) {
  return <AD.Action className={cn(buttonVariants({ variant }), className)} {...props} />;
}
export function AlertDialogCancel({ className, ...props }) {
  return <AD.Cancel className={cn(buttonVariants({ variant: 'outline' }), className)} {...props} />;
}
