import { AlarmClock, CalendarClock, CalendarX2, GraduationCap, ListTodo, RotateCcw, Target, Info } from 'lucide-react';
import { cn } from '@/utils/cn';

const MAP = {
  STUDY_REMINDER: { icon: AlarmClock, className: 'bg-primary/10 text-primary' },
  UPCOMING_EXAM: { icon: GraduationCap, className: 'bg-violet/10 text-violet' },
  PENDING_TASK: { icon: ListTodo, className: 'bg-warning/15 text-warning-foreground' },
  REVISION_REMINDER: { icon: RotateCcw, className: 'bg-info/12 text-info-foreground' },
  GOAL_DEADLINE: { icon: Target, className: 'bg-success/12 text-success-foreground' },
  MISSED_SESSION: { icon: CalendarX2, className: 'bg-destructive/10 text-destructive-foreground' },
  TIMETABLE_UPDATE: { icon: CalendarClock, className: 'bg-primary/10 text-primary' },
  SYSTEM: { icon: Info, className: 'bg-muted text-muted-foreground' },
};

export function NotificationIcon({ type, className }) {
  const m = MAP[type] ?? MAP.SYSTEM;
  return (
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', m.className, className)}>
      <m.icon className="size-4" />
    </span>
  );
}
