import { cn } from '@/utils/cn';

export function Card({ className, interactive = false, ...props }) {
  return (
    <div
      className={cn(
        'bg-card text-card-foreground rounded-2xl border shadow-[var(--shadow-soft)]',
        interactive && 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]',
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }) {
  return <div className={cn('flex flex-col gap-1 p-5 pb-3 sm:p-6 sm:pb-3', className)} {...props} />;
}

export function CardTitle({ className, ...props }) {
  return <h3 className={cn('text-card-title leading-tight', className)} {...props} />;
}

export function CardDescription({ className, ...props }) {
  return <p className={cn('text-muted-foreground text-sm', className)} {...props} />;
}

export function CardContent({ className, ...props }) {
  return <div className={cn('p-5 pt-0 sm:p-6 sm:pt-0', className)} {...props} />;
}

export function CardFooter({ className, ...props }) {
  return <div className={cn('flex items-center gap-2 border-t p-4 sm:px-6', className)} {...props} />;
}

/** Card header row with title/description on the left and actions on the right. */
export function CardHeaderRow({ title, description, actions, icon: Icon, className }) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 p-5 pb-3 sm:p-6 sm:pb-3', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="bg-accent text-accent-foreground mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl">
            <Icon className="size-[18px]" />
          </span>
        )}
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription className="mt-0.5">{description}</CardDescription>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
