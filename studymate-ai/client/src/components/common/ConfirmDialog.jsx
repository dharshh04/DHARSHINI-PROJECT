import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

/**
 * Controlled confirmation dialog. `onConfirm` may be async; the dialog stays open
 * (with a spinner) until it resolves, and stays open if it throws so the caller's
 * error toast is visible next to the action that failed.
 */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Confirm', variant = 'destructive', onConfirm, children }) {
  const [busy, setBusy] = useState(false);
  const handle = async () => {
    setBusy(true);
    try {
      await onConfirm?.();
      onOpenChange(false);
    } catch {
      /* caller shows the error */
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertDialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            {variant === 'destructive' && (
              <span className="bg-destructive/10 text-destructive-foreground flex size-10 shrink-0 items-center justify-center rounded-xl">
                <AlertTriangle className="size-5" />
              </span>
            )}
            <div className="space-y-1.5">
              <AlertDialogTitle>{title}</AlertDialogTitle>
              <AlertDialogDescription>{description}</AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button variant={variant} loading={busy} onClick={handle}>
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Hook helper: const confirm = useConfirm(); confirm.ask({...}); <ConfirmDialog {...confirm.props} /> */
export function useConfirm() {
  const [state, setState] = useState({ open: false });
  return {
    ask: (opts) => setState({ ...opts, open: true }),
    props: { ...state, onOpenChange: (open) => setState((s) => ({ ...s, open })) },
  };
}
