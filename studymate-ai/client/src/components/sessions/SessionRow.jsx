import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Coffee, Info, MoreVertical, Play, Timer, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/menu';
import { SessionStatusBadge, SessionTypeBadge, useSubjectColor } from '@/components/common/display';
import { CompleteSessionDialog, IncompleteSessionDialog, SessionDetailSheet, SESSION_KEYS } from './SessionDialogs';
import { sessionsApi } from '@/services';
import { useApiMutation } from '@/hooks';
import { formatMinutes, formatTime } from '@/utils/format';
import { cn } from '@/utils/cn';

/** One session in a list, with inline start/complete and a menu of every other action. */
export function SessionRow({ session: s, readOnly = false, showDate = false, className }) {
  const [dialog, setDialog] = useState(null);
  const color = useSubjectColor()(s.subject?.color);
  const start = useApiMutation(() => sessionsApi.start(s.id), { success: 'Session started — good luck!', invalidate: SESSION_KEYS });
  const isBreak = s.type === 'BREAK';
  const done = s.status === 'COMPLETED';
  const canAct = !readOnly && !isBreak && !done;
  const now = Date.now();
  const live = new Date(s.startTime) <= now && new Date(s.endTime) >= now && !done && !isBreak;

  if (isBreak) {
    return (
      <div className={cn('text-muted-foreground flex items-center gap-3 px-3 py-1.5 text-xs', className)}>
        <span className="tabular w-[92px] shrink-0">{formatTime(s.startTime)}</span>
        <Coffee className="size-3.5" />
        <span>Break · {formatMinutes(s.durationMinutes)}</span>
      </div>
    );
  }

  return (
    <>
      <div className={cn('group bg-card relative flex items-center gap-3 rounded-xl border p-3 transition-colors', live && 'border-primary/40 bg-primary/[0.03] ring-primary/15 ring-2', done && 'opacity-75', className)}>
        <div className="tabular w-[92px] shrink-0 text-sm">
          {showDate && <p className="text-muted-foreground text-xs">{new Date(s.startTime).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</p>}
          <p className="font-semibold">{formatTime(s.startTime)}</p>
          <p className="text-muted-foreground text-xs">{formatMinutes(s.durationMinutes, { short: true })}</p>
        </div>
        <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        <button type="button" onClick={() => setDialog('detail')} className="min-w-0 flex-1 cursor-pointer text-left">
          <p className={cn('truncate text-sm font-semibold', done && 'line-through decoration-1')}>{s.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <SessionTypeBadge type={s.type} />
            {s.subject && <span className="text-muted-foreground truncate text-xs">{s.subject.name}</span>}
            {live && <span className="text-primary text-xs font-semibold">● Now</span>}
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          <SessionStatusBadge status={s.status} className="hidden sm:inline-flex" />
          {canAct && s.status === 'SCHEDULED' && (
            <Button size="sm" variant={live ? 'default' : 'outline'} onClick={() => start.mutate()} loading={start.isPending} className="hidden md:inline-flex">
              {!start.isPending && <Play />} Start
            </Button>
          )}
          {canAct && s.status === 'IN_PROGRESS' && (
            <Button size="sm" variant="success" onClick={() => setDialog('complete')} className="hidden md:inline-flex">
              <CheckCircle2 /> Done
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${s.title}`}>
                <MoreVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {canAct && s.status === 'SCHEDULED' && (
                <DropdownMenuItem onSelect={() => start.mutate()}>
                  <Play /> Start session
                </DropdownMenuItem>
              )}
              {canAct && (
                <DropdownMenuItem onSelect={() => setDialog('complete')}>
                  <CheckCircle2 /> Mark complete
                </DropdownMenuItem>
              )}
              {canAct && (
                <DropdownMenuItem onSelect={() => setDialog('incomplete')}>
                  <XCircle /> Mark incomplete
                </DropdownMenuItem>
              )}
              {canAct && (
                <DropdownMenuItem asChild>
                  <Link to={`/focus?session=${s.id}`}>
                    <Timer /> Focus timer
                  </Link>
                </DropdownMenuItem>
              )}
              {!readOnly && (s.status === 'MISSED' || s.status === 'INCOMPLETE') && (
                <DropdownMenuItem asChild>
                  <Link to="/planner?tab=reschedule">
                    <CalendarClock /> Reschedule
                  </Link>
                </DropdownMenuItem>
              )}
              {canAct && <DropdownMenuSeparator />}
              <DropdownMenuItem onSelect={() => setDialog('detail')}>
                <Info /> View details
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <CompleteSessionDialog session={s} open={dialog === 'complete'} onOpenChange={(o) => !o && setDialog(null)} />
      <IncompleteSessionDialog session={s} open={dialog === 'incomplete'} onOpenChange={(o) => !o && setDialog(null)} />
      <SessionDetailSheet sessionId={s.id} open={dialog === 'detail'} onOpenChange={(o) => !o && setDialog(null)} />
    </>
  );
}
