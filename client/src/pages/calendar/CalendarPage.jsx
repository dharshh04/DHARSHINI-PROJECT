import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import { CalendarDays, Plus, ArrowRight, AlertTriangle } from 'lucide-react';
import { sessionsApi, examsApi } from '@/services';
import { getErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useApiMutation, useMediaQuery } from '@/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/input';
import { Switch } from '@/components/ui/controls';
import { PageHeader, ErrorState, Notice } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useSubjectColor } from '@/components/common/display';
import { SessionDetailSheet, SessionFormDialog, SESSION_KEYS } from '@/components/sessions/SessionDialogs';
import { onColor } from '@/utils/colors';
import { formatDate, formatTime } from '@/utils/format';

const MOVABLE = new Set(['SCHEDULED', 'MISSED', 'INCOMPLETE']);

export default function CalendarPage() {
  const { user } = useAuth();
  const prefs = user?.preferences;
  const isMobile = useMediaQuery('(max-width: 767px)');
  const calRef = useRef(null);
  const colorOf = useSubjectColor();
  const [range, setRange] = useState(null);
  const [showBreaks, setShowBreaks] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(null); // { startTime, endTime }
  const [pendingMove, setPendingMove] = useState(null); // { info, session, start, end }
  const [moveError, setMoveError] = useState('');
  const movedRef = useRef(false);

  const sessions = useQuery({
    queryKey: ['sessions', 'range', range?.from, range?.to],
    queryFn: () => sessionsApi.list({ from: range.from, to: range.to, limit: 1000 }),
    enabled: Boolean(range),
    placeholderData: keepPreviousData,
  });
  const exams = useQuery({ queryKey: ['exams', 'all'], queryFn: () => examsApi.list() });

  const events = useMemo(() => {
    const list = (sessions.data ?? [])
      .filter((s) => showBreaks || s.type !== 'BREAK')
      .map((s) => {
        const color = s.type === 'BREAK' ? 'var(--muted)' : colorOf(s.subject?.color);
        return {
          id: String(s.id),
          title: s.title,
          start: s.startTime,
          end: s.endTime,
          backgroundColor: color,
          borderColor: color,
          textColor: s.type === 'BREAK' ? 'var(--muted-foreground)' : onColor(color),
          editable: MOVABLE.has(s.status) && s.type !== 'BREAK',
          classNames: [`sm-ev-${s.status.toLowerCase()}`, s.type === 'BREAK' ? 'sm-ev-break' : ''],
          extendedProps: { session: s },
        };
      });
    const examEvents = (exams.data ?? []).map((e) => ({
      id: `exam-${e.id}`,
      title: `🎓 ${e.title}`,
      start: e.examDate,
      allDay: true,
      editable: false,
      backgroundColor: 'transparent',
      borderColor: colorOf(e.subject?.color ?? '#6A4CE2'),
      textColor: 'var(--foreground)',
      classNames: ['sm-ev-exam'],
      extendedProps: { exam: e },
    }));
    return [...list, ...examEvents];
  }, [sessions.data, exams.data, showBreaks, colorOf]);

  const businessHours = useMemo(
    () =>
      prefs
        ? {
            daysOfWeek: (prefs.studyDays ?? [1, 2, 3, 4, 5, 6, 7]).map((d) => d % 7),
            startTime: prefs.studyWindowStart,
            endTime: prefs.studyWindowEnd,
          }
        : false,
    [prefs]
  );

  const move = useApiMutation(({ id, start, end }) => sessionsApi.update(id, { startTime: start.toISOString(), endTime: end.toISOString() }), {
    error: false,
    invalidate: SESSION_KEYS,
    success: 'Session moved',
  });

  const onDatesSet = useCallback((arg) => setRange({ from: arg.start.toISOString(), to: arg.end.toISOString() }), []);

  const onChange = (info) => {
    const s = info.event.extendedProps.session;
    if (!s) return info.revert();
    setMoveError('');
    setPendingMove({ info, session: s, start: info.event.start, end: info.event.end ?? new Date(info.event.start.getTime() + s.durationMinutes * 60000) });
  };

  const scrollTime = prefs?.studyWindowStart ? `${String(Math.max(0, Number(prefs.studyWindowStart.slice(0, 2)) - 1)).padStart(2, '0')}:00:00` : '07:00:00';

  return (
    <div>
      <PageHeader
        icon={CalendarDays}
        title="Calendar"
        description="Your approved study sessions and exams. Drag a session to move it — you’ll confirm before anything changes."
        actions={
          <>
            <div className="flex items-center gap-2">
              <Switch id="breaks" checked={showBreaks} onCheckedChange={setShowBreaks} />
              <Label htmlFor="breaks" className="font-normal">
                Show breaks
              </Label>
            </div>
            <Button onClick={() => setCreating({})}>
              <Plus /> Add session
            </Button>
          </>
        }
      />

      {sessions.isError && (
        <Card className="mb-4">
          <ErrorState compact error={sessions.error} onRetry={sessions.refetch} title="Could not load sessions" />
        </Card>
      )}

      <Card className="sm-calendar relative p-3 sm:p-5">
        {sessions.isFetching && <div className="bg-primary/60 absolute inset-x-0 top-0 h-0.5 animate-pulse rounded-t-2xl" aria-hidden />}
        <FullCalendar
          ref={calRef}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
          initialView={isMobile ? 'listWeek' : 'timeGridWeek'}
          headerToolbar={isMobile ? { left: 'prev,next', center: 'title', right: 'today' } : { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek' }}
          footerToolbar={isMobile ? { center: 'dayGridMonth,timeGridDay,listWeek' } : undefined}
          buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'Agenda' }}
          firstDay={1}
          // A bounded height lets the time grid scroll internally, so scrollTime opens at the study window.
          height={isMobile ? 'auto' : 'max(600px, calc(100dvh - 15rem))'}
          expandRows
          nowIndicator
          allDaySlot
          slotMinTime="05:00:00"
          slotMaxTime="24:00:00"
          scrollTime={scrollTime}
          slotDuration="00:30:00"
          snapDuration="00:15:00"
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          businessHours={businessHours}
          events={events}
          datesSet={onDatesSet}
          editable
          eventDurationEditable
          selectable
          selectMirror
          dayMaxEvents={4}
          select={(sel) => {
            if (sel.allDay) setCreating({ startTime: new Date(sel.start.setHours(17, 0, 0, 0)), endTime: new Date(sel.start.getTime() + 50 * 60000) });
            else setCreating({ startTime: sel.start, endTime: sel.end });
            calRef.current?.getApi().unselect();
          }}
          eventClick={(info) => {
            info.jsEvent.preventDefault();
            const s = info.event.extendedProps.session;
            if (s) setOpenId(s.id);
          }}
          eventDrop={onChange}
          eventResize={onChange}
          eventAllow={(drop) => drop.start >= new Date(Date.now() - 5 * 60000)}
        />
      </Card>
      <p className="text-caption mt-3">Shaded hours are your study window. Completed sessions are locked; missed ones can be dragged into the future to reschedule them.</p>

      <SessionDetailSheet sessionId={openId} open={openId !== null} onOpenChange={(o) => !o && setOpenId(null)} />
      <SessionFormDialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)} defaults={creating} />
      <ConfirmDialog
        open={Boolean(pendingMove)}
        onOpenChange={(o) => {
          if (!o && pendingMove) {
            if (!movedRef.current) pendingMove.info.revert();
            movedRef.current = false;
            setPendingMove(null);
          }
        }}
        variant="default"
        title="Move this session?"
        description={
          pendingMove ? (
            <span className="flex flex-wrap items-center gap-1.5">
              “{pendingMove.session.title}”: {formatDate(pendingMove.session.startTime, 'EEE d MMM')} {formatTime(pendingMove.session.startTime)}
              <ArrowRight className="size-3.5" />
              <strong className="text-foreground">
                {formatDate(pendingMove.start, 'EEE d MMM')} {formatTime(pendingMove.start)}–{formatTime(pendingMove.end)}
              </strong>
            </span>
          ) : null
        }
        confirmLabel="Move session"
        onConfirm={async () => {
          try {
            await move.mutateAsync({ id: pendingMove.session.id, start: pendingMove.start, end: pendingMove.end });
            movedRef.current = true;
          } catch (err) {
            setMoveError(getErrorMessage(err));
            throw err;
          }
        }}
      >
        {moveError && (
          <Notice tone="danger" icon={AlertTriangle}>
            {moveError}
          </Notice>
        )}
      </ConfirmDialog>
    </div>
  );
}
