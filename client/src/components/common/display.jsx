import { CheckCircle2, CircleDashed, CircleDot, Clock, RotateCcw, XCircle, AlertCircle, Flame } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTheme } from '@/context/ThemeContext';
import { subjectColor } from '@/utils/colors';
import { SESSION_STATUSES, SESSION_TYPES } from '@/utils/constants';
import { cn } from '@/utils/cn';

/** KPI tile: one headline number with label and optional context line. */
export function StatCard({ label, value, unit, hint, icon: Icon, accent = 'primary', className, children }) {
  const accents = {
    primary: 'bg-primary/10 text-primary',
    violet: 'bg-violet/10 text-violet',
    cyan: 'bg-cyan/12 text-info-foreground',
    success: 'bg-success/12 text-success-foreground',
    warning: 'bg-warning/15 text-warning-foreground',
    danger: 'bg-destructive/10 text-destructive-foreground',
  };
  return (
    <Card className={cn('flex flex-col gap-3 p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-muted-foreground text-sm font-medium">{label}</p>
        {Icon && (
          <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', accents[accent])}>
            <Icon className="size-[18px]" />
          </span>
        )}
      </div>
      <div>
        <p className="font-display tabular text-[1.75rem] leading-none font-bold tracking-tight">
          {value}
          {unit && <span className="text-muted-foreground ml-1 text-base font-semibold">{unit}</span>}
        </p>
        {hint && <p className="text-caption mt-2">{hint}</p>}
      </div>
      {children}
    </Card>
  );
}

const STATUS_ICONS = { SCHEDULED: Clock, IN_PROGRESS: CircleDot, COMPLETED: CheckCircle2, INCOMPLETE: AlertCircle, MISSED: XCircle };

/** Session status — icon + label, never colour alone. */
export function SessionStatusBadge({ status, className }) {
  const s = SESSION_STATUSES[status] ?? { label: status, tone: 'neutral' };
  const Icon = STATUS_ICONS[status] ?? CircleDashed;
  return (
    <Badge tone={s.tone} className={className}>
      <Icon /> {s.label}
    </Badge>
  );
}

export function SessionTypeBadge({ type, className }) {
  const t = SESSION_TYPES[type] ?? SESSION_TYPES.LEARNING;
  return <span className={cn('inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase', t.className, className)}>{t.label}</span>;
}

const PROGRESS_META = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral', icon: CircleDashed },
  IN_PROGRESS: { label: 'In progress', tone: 'info', icon: CircleDot },
  COMPLETED: { label: 'Completed', tone: 'success', icon: CheckCircle2 },
  NEEDS_REVISION: { label: 'Needs revision', tone: 'warning', icon: RotateCcw },
};
export function ProgressBadge({ status, className }) {
  const m = PROGRESS_META[status] ?? PROGRESS_META.NOT_STARTED;
  return (
    <Badge tone={m.tone} className={className}>
      <m.icon /> {m.label}
    </Badge>
  );
}

const LEVEL_TONE = { EASY: 'success', MEDIUM: 'warning', HARD: 'danger', LOW: 'neutral', HIGH: 'danger', MIXED: 'violet' };
export function LevelBadge({ value, prefix, className }) {
  if (!value) return null;
  const label = value.charAt(0) + value.slice(1).toLowerCase();
  return (
    <Badge tone={LEVEL_TONE[value] ?? 'neutral'} className={className}>
      {prefix ? `${prefix}: ` : ''}
      {label}
    </Badge>
  );
}

/** A subject's identity mark: colour swatch + name (name is always present). */
export function SubjectTag({ subject, className, dotOnly = false }) {
  const { isDark } = useTheme();
  if (!subject) return null;
  const color = subjectColor(subject.color, isDark);
  if (dotOnly) return <span className={cn('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ background: color }} aria-hidden />;
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 text-sm', className)}>
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
      <span className="truncate">{subject.name}</span>
    </span>
  );
}

export function useSubjectColor() {
  const { isDark } = useTheme();
  return (hex) => subjectColor(hex, isDark);
}

/** Circular progress ring for a single percentage. */
export function ProgressRing({ value = 0, size = 64, stroke = 6, label, className, color = 'var(--primary)' }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Progress'}: ${Math.round(v)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} className="transition-[stroke-dashoffset] duration-700 ease-out" />
      </svg>
      <span className="tabular absolute text-sm font-bold">{Math.round(v)}%</span>
    </div>
  );
}

export function StreakFlame({ days }) {
  return (
    <span className="inline-flex items-center gap-1 font-semibold">
      <Flame className={cn('size-4', days > 0 ? 'text-warning' : 'text-muted-foreground')} />
      <span className="tabular">{days}</span>
    </span>
  );
}

/** Key/value row used in detail panels. */
export function DetailRow({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="min-w-0 text-right font-medium">{children}</span>
    </div>
  );
}
