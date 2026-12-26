import { useState } from 'react';
import { ArrowRight, CalendarCheck2, CalendarClock, CheckCircle2, Info, Search, ShieldCheck, AlertTriangle } from 'lucide-react';
import { plannerApi } from '@/services';
import { getErrorMessage } from '@/services/api';
import { useApiMutation } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Notice, EmptyState } from '@/components/common/states';
import { SessionStatusBadge, SessionTypeBadge, useSubjectColor } from '@/components/common/display';
import { SESSION_KEYS } from '@/components/sessions/SessionDialogs';
import { formatDate, formatMinutes, formatTime } from '@/utils/format';
import { cn } from '@/utils/cn';

/**
 * Smart rescheduling: the server proposes slots, the student reviews them, and only the
 * confirmed ones are applied. Nothing in the timetable changes before confirmation.
 */
export function Reschedule() {
  const [proposals, setProposals] = useState(null);
  const [message, setMessage] = useState('');
  const [picked, setPicked] = useState(new Set());
  const colorOf = useSubjectColor();

  const find = useApiMutation(() => plannerApi.reschedule(), {
    invalidate: ['sessions'],
    onSuccess: (data) => {
      setProposals(data.proposals);
      setMessage(data.message ?? '');
      setPicked(new Set(data.proposals.filter((p) => !p.error).map((p) => p.sessionId)));
    },
  });
  const confirm = useApiMutation((list) => plannerApi.confirmReschedule(list), {
    invalidate: SESSION_KEYS,
    success: (res) => res.message,
    onSuccess: () => {
      setProposals(null);
      setMessage('');
    },
  });

  const valid = (proposals ?? []).filter((p) => !p.error);
  const chosen = valid.filter((p) => picked.has(p.sessionId));

  return (
    <div className="space-y-5">
      <Card>
        <CardHeaderRow
          icon={CalendarClock}
          title="Smart rescheduling"
          description="Find new slots for missed or incomplete sessions inside your study window — without moving anything else."
          actions={
            <Button onClick={() => find.mutate()} loading={find.isPending}>
              {!find.isPending && <Search />} Find new slots
            </Button>
          }
        />
        <CardContent>
          <Notice tone="primary" icon={ShieldCheck}>
            Suggestions respect your daily study limit, study days, exam dates and existing sessions. Your timetable only changes for the suggestions you confirm.
          </Notice>
        </CardContent>
      </Card>

      {proposals && proposals.length === 0 && (
        <Card>
          <EmptyState icon={CalendarCheck2} title="You’re all caught up" description={message || 'There are no missed or incomplete sessions to reschedule.'} />
        </Card>
      )}

      {proposals && proposals.length > 0 && (
        <Card>
          <CardHeaderRow
            title={`${valid.length} suggestion${valid.length === 1 ? '' : 's'}`}
            description="Untick any you’d rather handle yourself."
            actions={
              <Button variant="success" disabled={!chosen.length} loading={confirm.isPending} onClick={() => confirm.mutate(chosen.map((p) => ({ sessionId: p.sessionId, startTime: p.startTime, endTime: p.endTime })))}>
                {!confirm.isPending && <CheckCircle2 />} Confirm {chosen.length}
              </Button>
            }
          />
          <CardContent>
            {confirm.isError && (
              <Notice tone="danger" icon={AlertTriangle} className="mb-3">
                {getErrorMessage(confirm.error)} — run “Find new slots” again to get fresh suggestions.
              </Notice>
            )}
            <ul className="space-y-2">
              {proposals.map((p) => {
                const s = p.session;
                const on = picked.has(p.sessionId);
                return (
                  <li key={p.sessionId} className={cn('rounded-xl border p-3', p.error && 'bg-muted/40', on && 'border-primary/40')}>
                    <div className="flex items-start gap-3">
                      <Checkbox
                        className="mt-1"
                        checked={on}
                        disabled={Boolean(p.error)}
                        onCheckedChange={(v) =>
                          setPicked((prev) => {
                            const n = new Set(prev);
                            v ? n.add(p.sessionId) : n.delete(p.sessionId);
                            return n;
                          })
                        }
                        aria-label={`Reschedule ${s.title}`}
                      />
                      <span className="mt-1 h-10 w-1 shrink-0 rounded-full" style={{ background: colorOf(s.subject?.color) }} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold">{s.title}</p>
                          <SessionTypeBadge type={s.type} />
                          <SessionStatusBadge status={s.status} />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
                          <span className="text-muted-foreground line-through decoration-1">
                            {formatDate(s.originalStart, 'EEE d MMM')}, {formatTime(s.originalStart)}
                          </span>
                          {!p.error && (
                            <>
                              <ArrowRight className="text-muted-foreground size-3.5" />
                              <span className="font-semibold">
                                {formatDate(p.startTime, 'EEE d MMM')}, {formatTime(p.startTime)}–{formatTime(p.endTime)}
                              </span>
                            </>
                          )}
                          <span className="text-muted-foreground text-xs">· {formatMinutes(s.durationMinutes)}</span>
                        </div>
                        {p.error ? (
                          <p className="text-warning-foreground mt-1 flex items-center gap-1 text-xs">
                            <AlertTriangle className="size-3.5" /> {p.error}
                          </p>
                        ) : (
                          p.reason && (
                            <p className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
                              <Info className="size-3.5" /> {p.reason}
                              {p.exam && ` · before ${p.exam.title} (${formatDate(p.exam.examDate, 'd MMM')})`}
                            </p>
                          )
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
