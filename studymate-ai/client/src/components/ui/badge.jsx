import { cva } from 'class-variance-authority';
import { cn } from '@/utils/cn';

// eslint-disable-next-line react-refresh/only-export-components
export const badgeVariants = cva('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3', {
  variants: {
    tone: {
      neutral: 'border-transparent bg-muted text-muted-foreground',
      primary: 'border-transparent bg-primary/10 text-primary',
      violet: 'border-transparent bg-violet/10 text-violet',
      info: 'border-transparent bg-info/12 text-info-foreground',
      success: 'border-transparent bg-success/12 text-success-foreground',
      warning: 'border-transparent bg-warning/15 text-warning-foreground',
      danger: 'border-transparent bg-destructive/10 text-destructive-foreground',
      outline: 'border-border text-foreground',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export function Badge({ className, tone, ...props }) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
