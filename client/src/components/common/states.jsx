import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/controls';
import { getErrorMessage } from '@/services/api';
import { cn } from '@/utils/cn';

/** Page title row. */
export function PageHeader({ title, description, actions, icon: Icon, className }) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="from-primary to-violet mt-1 hidden size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-sm sm:flex">
            <Icon className="size-5" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="text-page-title">{title}</h1>
          {description && <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className, compact = false }) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'gap-2 px-4 py-8' : 'gap-3 px-6 py-14', className)}>
      {Icon && (
        <span className={cn('bg-accent text-accent-foreground flex items-center justify-center rounded-2xl', compact ? 'size-11' : 'size-14')}>
          <Icon className={compact ? 'size-5' : 'size-6'} />
        </span>
      )}
      <div className="max-w-sm">
        <p className="font-display text-base font-semibold">{title}</p>
        {description && <p className="text-muted-foreground mt-1 text-sm">{description}</p>}
      </div>
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, title = 'Could not load this', onRetry, className, compact = false }) {
  const offline = error && !error.response;
  const Icon = offline ? WifiOff : AlertTriangle;
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center gap-3 text-center', compact ? 'px-4 py-8' : 'px-6 py-14', className)}>
      <span className="bg-destructive/10 text-destructive-foreground flex size-12 items-center justify-center rounded-2xl">
        <Icon className="size-5" />
      </span>
      <div className="max-w-md">
        <p className="font-display font-semibold">{title}</p>
        <p className="text-muted-foreground mt-1 text-sm">{getErrorMessage(error)}</p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}

/** Renders loading / error / empty / content for a react-query result. */
export function QueryState({ query, skeleton, empty, isEmpty, errorTitle, children }) {
  if (query.isPending) return skeleton ?? <CardSkeleton />;
  if (query.isError) return <ErrorState error={query.error} title={errorTitle} onRetry={() => query.refetch()} />;
  if (isEmpty?.(query.data)) return empty ?? null;
  return children(query.data);
}

export function CardSkeleton({ rows = 3, className }) {
  return (
    <Card className={cn('space-y-3 p-6', className)}>
      <Skeleton className="h-5 w-1/3" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-4" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </Card>
  );
}

export function GridSkeleton({ count = 6, className, itemClassName = 'h-40' }) {
  return (
    <div className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-3', className)}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn('rounded-2xl', itemClassName)} />
      ))}
    </div>
  );
}

export function ListSkeleton({ count = 5, className }) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl border p-3">
          <Skeleton className="size-9 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );
}

/** Small inline notice (info / warning / danger), always icon + text — never colour alone. */
export function Notice({ tone = 'info', icon: Icon, title, children, className, action }) {
  const tones = {
    info: 'border-info/25 bg-info/8 text-foreground [&_.notice-icon]:text-info-foreground',
    warning: 'border-warning/30 bg-warning/10 text-foreground [&_.notice-icon]:text-warning-foreground',
    danger: 'border-destructive/25 bg-destructive/8 text-foreground [&_.notice-icon]:text-destructive-foreground',
    success: 'border-success/25 bg-success/8 text-foreground [&_.notice-icon]:text-success-foreground',
    primary: 'border-primary/20 bg-primary/6 text-foreground [&_.notice-icon]:text-primary',
  };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-xl border p-3.5 text-sm', tones[tone], className)}>
      {Icon && <Icon className="notice-icon mt-0.5 size-4 shrink-0" />}
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn('text-muted-foreground', title && 'mt-0.5')}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}
