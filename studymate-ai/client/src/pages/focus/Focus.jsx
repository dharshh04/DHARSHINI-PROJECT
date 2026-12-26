import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { BellRing, Brain, CheckCircle2, Clock, Coffee, Flame, History, Link2, Minus, Pause, Play, Plus, Settings2, Square, Timer, Trophy, Volume2, VolumeX, X, XCircle, BarChart3, CalendarClock } from 'lucide-react';
import { toast } from 'sonner';
import { focusApi, sessionsApi } from '@/services';
import { getErrorMessage } from '@/services/api';
import { useApiMutation, useLocalStorage, useNow, useSubjects } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, FormField } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox, Progress, Segmented, Select, Skeleton } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tooltip } from '@/components/ui/menu';
import { PageHeader, EmptyState, ErrorState, ListSkeleton, Notice } from '@/components/common/states';
import { StatCard, SubjectTag, SessionTypeBadge } from '@/components/common/display';
import { ChartCard, ChartTooltip, axisProps, barCursor, gridProps } from '@/components/common/charts';
import { formatDate, formatMinutes, formatTime, formatTimeRange, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const FOCUS_KEYS = ['focus', 'analytics', 'sessions', 'goals', 'subjects'];

const MODES = {
  FOCUS: { label: 'Focus', short: 'Focus', icon: Brain, color: 'var(--primary)', setting: 'focusDuration' },
  SHORT_BREAK: { label: 'Short break', short: 'Short break', icon: Coffee, color: 'var(--cyan)', setting: 'shortBreakDuration' },
  LONG_BREAK: { label: 'Long break', short: 'Long break', icon: Coffee, color: 'var(--violet)', setting: 'longBreakDuration' },
};
const DEFAULT_SETTINGS = { focusDuration: 25, shortBreakDuration: 5, longBreakDuration: 15, dailyFocusGoal: 4 };

const pad = (n) => String(n).padStart(2, '0');
const clock = (sec) => {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
};

/** Pause bookkeeping lives on this device only; the server just records start and actual minutes. */
const pauseKey = (id) => `sm-focus-${id}`;
const readPause = (id) => {
  try {
    return JSON.parse(localStorage.getItem(pauseKey(id))) ?? { pausedMs: 0, pausedAt: null, completeSession: false };
  } catch {
    return { pausedMs: 0, pausedAt: null, completeSession: false };
  }
};
const writePause = (id, v) => localStorage.setItem(pauseKey(id), JSON.stringify(v));
const clearPause = (id) => localStorage.removeItem(pauseKey(id));

function activeMs(focus, pause, now) {
  const started = new Date(focus.startedAt).getTime();
  const pausedNow = pause.pausedAt ? now - pause.pausedAt : 0;
  return Math.max(0, now - started - pause.pausedMs - pausedNow);
}

/** Short two-note chime via Web Audio (no asset needed). */
function chime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch {
    /* audio is optional */
  }
}

function desktopNotify(title, body) {
  try {
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(title, { body, icon: '/favicon.svg' });
  } catch {
    /* optional */
  }
}

// ───────────────────────── timer ring ─────────────────────────
function TimerRing({ progress, color, children, size = 280 }) {
  const stroke = 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto aspect-square w-full" style={{ maxWidth: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, progress)))}
          className="transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

// ───────────────────────── linked session card ─────────────────────────
function LinkedSession({ session, onClear, disabled }) {
  return (
    <div className="bg-muted/50 flex items-start gap-3 rounded-xl border p-3">
      <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
        <Link2 className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-caption">Focusing on</p>
        <p className="truncate font-semibold">{session.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {session.subject && <SubjectTag subject={session.subject} />}
          <SessionTypeBadge type={session.type} />
          <span className="text-caption tabular">{formatTimeRange(session.startTime, session.endTime)}</span>
        </div>
      </div>
      {!disabled && (
        <Tooltip content="Unlink session">
          <Button variant="ghost" size="icon-sm" onClick={onClear} aria-label="Unlink session">
            <X />
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

// ───────────────────────── stop dialog ─────────────────────────
function StopDialog({ open, onOpenChange, minutes, isFocus, onStop, pending }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>End this {isFocus ? 'focus session' : 'break'} early?</DialogTitle>
          <DialogDescription>
            {isFocus
              ? minutes > 0
                ? `You have focused for ${formatMinutes(minutes)}. You can keep that time in your study log or discard it.`
                : 'Less than a minute has passed, so no study time will be logged.'
              : 'The break will be recorded as stopped.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Keep going
          </Button>
          {isFocus && minutes > 0 && (
            <Button variant="ghost" onClick={() => onStop(0)} disabled={pending}>
              Discard time
            </Button>
          )}
          <Button variant={isFocus && minutes > 0 ? 'default' : 'destructive'} onClick={() => onStop(minutes)} loading={pending}>
            {isFocus && minutes > 0 ? `Stop & log ${formatMinutes(minutes)}` : 'Stop'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── timer card ─────────────────────────
function FocusTimer({ settings, todaySessions }) {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const linkedId = Number(params.get('session')) || null;
  const current = useQuery({ queryKey: ['focus', 'current'], queryFn: focusApi.current });
  const running = current.data ?? null;
  const sessionId = running?.studySessionId ?? linkedId;
  const linked = useQuery({ queryKey: ['sessions', 'detail', sessionId], queryFn: () => sessionsApi.get(sessionId), enabled: !!sessionId, retry: false });
  const { data: subjects = [] } = useSubjects();

  const [mode, setMode] = useState('FOCUS');
  const [minutes, setMinutes] = useState(settings.focusDuration);
  const [subjectId, setSubjectId] = useState(null);
  const [label, setLabel] = useState('');
  const [completeSession, setCompleteSession] = useState(false);
  const [pause, setPause] = useState({ pausedMs: 0, pausedAt: null, completeSession: false });
  const [stopOpen, setStopOpen] = useState(false);
  const [sound, setSound] = useLocalStorage('sm-focus-sound', true);
  const [notifyPerm, setNotifyPerm] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const finishing = useRef(false);
  const now = useNow(running ? 500 : 60_000);

  // Mode switch resets the duration to the student's preference.
  useEffect(() => {
    if (!running) setMinutes(settings[MODES[mode].setting]);
  }, [mode, settings, running]);

  // Restore device-local pause state for a running timer.
  useEffect(() => {
    if (running) {
      const p = readPause(running.id);
      setPause(p);
      setCompleteSession(!!p.completeSession);
      setMode(running.type);
    }
  }, [running?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalSec = running ? running.plannedMinutes * 60 : minutes * 60;
  const elapsedSec = running ? activeMs(running, pause, now) / 1000 : 0;
  const remaining = Math.max(0, totalSec - elapsedSec);
  const isPaused = !!(running && pause.pausedAt);
  const loggedMinutes = Math.floor(elapsedSec / 60);

  const invalidateAll = useCallback(() => Promise.all(FOCUS_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] }))), [qc]);

  const start = useApiMutation(focusApi.start, {
    onSuccess: (focus) => {
      const p = { pausedMs: 0, pausedAt: null, completeSession };
      writePause(focus.id, p);
      setPause(p);
      qc.setQueryData(['focus', 'current'], focus);
      invalidateAll();
    },
  });

  const complete = useApiMutation(focusApi.complete, {
    error: false,
    onSuccess: (focus, vars) => {
      clearPause(focus.id);
      qc.setQueryData(['focus', 'current'], null);
      invalidateAll();
      setStopOpen(false);
      if (vars.completed) {
        const wasFocus = focus.type === 'FOCUS';
        if (sound) chime();
        desktopNotify(wasFocus ? 'Focus session complete' : 'Break over', wasFocus ? 'Time for a break.' : 'Ready for the next focus session?');
        // Suggest the next step of the Pomodoro cycle (not auto-started).
        if (wasFocus) {
          const done = todaySessions + 1;
          setMode(done % 4 === 0 ? 'LONG_BREAK' : 'SHORT_BREAK');
          toast.success(`Focus complete — ${formatMinutes(focus.actualMinutes)} logged`, {
            description: vars.completeStudySession && focus.studySessionId ? 'Study session marked as completed.' : done % 4 === 0 ? 'Four in a row — take a long break.' : 'Take a short break.',
          });
        } else {
          setMode('FOCUS');
          toast.success('Break finished — ready when you are.');
        }
      } else {
        toast.message(focus.actualMinutes ? `Stopped — ${formatMinutes(focus.actualMinutes)} logged` : 'Stopped — no time logged');
      }
      finishing.current = false;
    },
    onError: (err) => {
      finishing.current = false;
      toast.error(getErrorMessage(err, 'Could not save the focus session'));
      // The session may have ended elsewhere; resync.
      qc.invalidateQueries({ queryKey: ['focus', 'current'] });
    },
  });

  // Auto-complete when the countdown reaches zero.
  useEffect(() => {
    if (running && !isPaused && remaining <= 0 && !finishing.current && !complete.isPending) {
      finishing.current = true;
      complete.mutate({
        focusSessionId: running.id,
        completed: true,
        actualMinutes: running.type === 'FOCUS' ? running.plannedMinutes : undefined,
        completeStudySession: running.type === 'FOCUS' && completeSession && !!running.studySessionId,
      });
    }
  }, [running, isPaused, remaining, completeSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tab title shows the countdown while a timer runs.
  useEffect(() => {
    if (!running) return undefined;
    const prev = document.title;
    document.title = `${isPaused ? '⏸ ' : ''}${clock(remaining)} · ${MODES[running.type].label}`;
    return () => {
      document.title = prev;
    };
  }, [running, remaining, isPaused]);

  const togglePause = useCallback(() => {
    if (!running) return;
    const t = Date.now();
    const next = pause.pausedAt ? { ...pause, pausedMs: pause.pausedMs + (t - pause.pausedAt), pausedAt: null } : { ...pause, pausedAt: t };
    writePause(running.id, next);
    setPause(next);
  }, [running, pause]);

  const onStart = () => {
    if (!minutes || minutes < 1 || minutes > 180) return;
    start.mutate({
      type: mode,
      plannedMinutes: minutes,
      studySessionId: mode === 'FOCUS' ? linked.data?.id ?? null : null,
      subjectId: mode === 'FOCUS' && !linked.data && subjectId ? Number(subjectId) : null,
      label: label.trim() || undefined,
    });
  };

  const onStop = (actual) => {
    if (!running) return;
    finishing.current = true;
    complete.mutate({ focusSessionId: running.id, completed: false, actualMinutes: actual });
  };

  const toggleCompleteSession = (v) => {
    setCompleteSession(v);
    if (running) {
      const next = { ...pause, completeSession: v };
      writePause(running.id, next);
      setPause(next);
    }
  };

  // Space starts or pauses (outside form fields).
  useEffect(() => {
    const on = (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      const tag = e.target?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag) || e.target?.isContentEditable || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      if (running) togglePause();
      else if (!start.isPending) onStart();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const askNotify = async () => {
    if (!('Notification' in window)) return;
    setNotifyPerm(await Notification.requestPermission());
  };

  if (current.isLoading) {
    return (
      <Card className="p-6">
        <Skeleton className="mx-auto aspect-square w-full max-w-[280px] rounded-full" />
        <Skeleton className="mx-auto mt-6 h-10 w-48" />
      </Card>
    );
  }
  if (current.isError) return <ErrorState error={current.error} onRetry={current.refetch} title="Could not load the timer" />;

  const m = MODES[running?.type ?? mode];
  const progress = running ? elapsedSec / totalSec : 0;
  const linkedSession = linked.data && linked.data.status !== 'COMPLETED' ? linked.data : null;
  const linkedDone = linked.data?.status === 'COMPLETED' && !running;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:px-6">
        <Segmented
          aria-label="Timer mode"
          value={running?.type ?? mode}
          onChange={(v) => !running && setMode(v)}
          options={Object.entries(MODES).map(([value, o]) => ({ value, label: o.short }))}
          className={cn(running && 'pointer-events-none opacity-60')}
        />
        <div className="flex items-center gap-1">
          {notifyPerm === 'default' && (
            <Tooltip content="Alert me when a timer ends while this tab is in the background">
              <Button variant="ghost" size="sm" onClick={askNotify}>
                <BellRing /> Desktop alerts
              </Button>
            </Tooltip>
          )}
          <Tooltip content={sound ? 'Mute end-of-timer sound' : 'Play a sound when the timer ends'}>
            <Button variant="ghost" size="icon-sm" onClick={() => setSound(!sound)} aria-label={sound ? 'Mute sound' : 'Unmute sound'} aria-pressed={sound}>
              {sound ? <Volume2 /> : <VolumeX />}
            </Button>
          </Tooltip>
          <Tooltip content="Timer durations">
            <Button variant="ghost" size="icon-sm" asChild>
              <Link to="/settings?tab=study" aria-label="Timer settings">
                <Settings2 />
              </Link>
            </Button>
          </Tooltip>
        </div>
      </div>

      <CardContent className="grid gap-8 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-center">
        <div>
          <TimerRing progress={progress} color={m.color}>
            <span className="text-muted-foreground flex items-center gap-1.5 text-sm font-medium">
              <m.icon className="size-4" /> {m.label}
            </span>
            <span className="font-display tabular mt-1 text-6xl font-bold tracking-tight sm:text-7xl" aria-live="off">
              {clock(running ? remaining : minutes * 60)}
            </span>
            {running ? (
              <span className={cn('mt-2 text-sm font-medium', isPaused ? 'text-warning-foreground' : 'text-muted-foreground')}>
                {isPaused ? 'Paused' : `Ends at ${formatTime(new Date(now + remaining * 1000))}`}
              </span>
            ) : (
              <div className="mt-3 flex items-center gap-2">
                <Button variant="outline" size="icon-sm" onClick={() => setMinutes((v) => Math.max(1, v - 5))} aria-label="Five minutes less" disabled={minutes <= 1}>
                  <Minus />
                </Button>
                <span className="text-muted-foreground tabular w-16 text-sm">{minutes} min</span>
                <Button variant="outline" size="icon-sm" onClick={() => setMinutes((v) => Math.min(180, v + 5))} aria-label="Five minutes more" disabled={minutes >= 180}>
                  <Plus />
                </Button>
              </div>
            )}
          </TimerRing>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {running ? (
              <>
                <Button size="lg" variant={isPaused ? 'gradient' : 'secondary'} onClick={togglePause} className="min-w-36" disabled={complete.isPending}>
                  {isPaused ? <Play /> : <Pause />} {isPaused ? 'Resume' : 'Pause'}
                </Button>
                <Button size="lg" variant="outline" onClick={() => setStopOpen(true)} disabled={complete.isPending}>
                  <Square /> Stop
                </Button>
              </>
            ) : (
              <Button size="lg" variant="gradient" onClick={onStart} loading={start.isPending} className="min-w-44">
                <Play /> Start {m.label.toLowerCase()}
              </Button>
            )}
          </div>
          <p className="text-caption mt-3 text-center">
            Press <kbd className="bg-muted rounded border px-1.5 py-0.5 font-mono text-[11px]">Space</kbd> to {running ? 'pause or resume' : 'start'}
          </p>
        </div>

        <div className="space-y-4">
          {running?.type === 'FOCUS' || (!running && mode === 'FOCUS') ? (
            <>
              {linked.isLoading && sessionId ? (
                <Skeleton className="h-20 w-full" />
              ) : linkedSession ? (
                <>
                  <LinkedSession session={linkedSession} disabled={!!running} onClear={() => setParams({}, { replace: true })} />
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-3">
                    <Checkbox checked={completeSession} onCheckedChange={(v) => toggleCompleteSession(!!v)} className="mt-0.5" />
                    <span className="text-sm">
                      <span className="font-medium">Mark this study session complete when the timer finishes</span>
                      <span className="text-caption block">Only when the full focus time is reached. Stopping early leaves the session as it is.</span>
                    </span>
                  </label>
                </>
              ) : linkedDone ? (
                <Notice tone="success" icon={CheckCircle2} title="That study session is already completed">
                  You can still run a focus session for extra practice.
                </Notice>
              ) : linked.isError ? (
                <Notice tone="warning" title="The linked study session could not be found">
                  It may have been deleted. The timer will run without a session.
                </Notice>
              ) : null}

              {running ? (
                <div className="bg-muted/50 space-y-1 rounded-xl border p-4 text-sm">
                  <p className="text-caption">This session</p>
                  <p className="font-semibold">{running.label || running.studySession?.title || running.subject?.name || 'Free focus'}</p>
                  {running.subject && !linkedSession && <SubjectTag subject={running.subject} />}
                  <p className="text-muted-foreground tabular">
                    Started {formatTime(running.startedAt)} · {running.plannedMinutes} min planned · {formatMinutes(loggedMinutes)} focused so far
                  </p>
                </div>
              ) : (
                <>
                  {!linkedSession && (
                    <FormField label="Subject" hint="Optional — focus time counts toward this subject's study hours">
                      <Select value={subjectId} onValueChange={setSubjectId} allowNone noneLabel="No subject" placeholder="No subject" options={subjects.map((s) => ({ value: s.id, label: s.name, color: s.color }))} />
                    </FormField>
                  )}
                  <FormField label="What are you working on?" htmlFor="focus-label" hint="Optional">
                    <Input id="focus-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={191} placeholder="e.g. Problem set 3, questions 1–10" />
                  </FormField>
                  {!linkedSession && <TodayPicker onPick={(id) => setParams({ session: String(id) }, { replace: true })} />}
                </>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <Notice tone="info" icon={Coffee} title={running ? 'Enjoy your break' : 'Time to recharge'}>
                Stand up, stretch, drink some water and look away from the screen. Breaks are not counted as study time.
              </Notice>
              <p className="text-caption">
                The Pomodoro cycle: {settings.focusDuration} min focus → {settings.shortBreakDuration} min break, with a {settings.longBreakDuration} min break after every four focus sessions.
              </p>
            </div>
          )}
        </div>
      </CardContent>

      <StopDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        minutes={loggedMinutes}
        isFocus={running?.type === 'FOCUS'}
        onStop={onStop}
        pending={complete.isPending}
      />
    </Card>
  );
}

/** Today's open sessions, to link the timer to one. */
function TodayPicker({ onPick }) {
  const today = useQuery({ queryKey: ['sessions', 'today'], queryFn: sessionsApi.today });
  const open = (today.data ?? []).filter((s) => s.type !== 'BREAK' && !['COMPLETED'].includes(s.status));
  if (today.isLoading) return <Skeleton className="h-16 w-full" />;
  if (today.isError || !open.length) return null;
  return (
    <div>
      <p className="text-caption mb-2 flex items-center gap-1.5">
        <CalendarClock className="size-3.5" /> Or focus on one of today's sessions
      </p>
      <div className="space-y-1.5">
        {open.slice(0, 4).map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s.id)}
            className="hover:bg-muted focus-visible:ring-ring/40 flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-[3px]"
          >
            <span className="tabular text-muted-foreground w-11 shrink-0 text-xs">{formatTime(s.startTime)}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
            {s.subject && <SubjectTag subject={s.subject} dotOnly />}
          </button>
        ))}
      </div>
    </div>
  );
}

// ───────────────────────── stats ─────────────────────────
function FocusStats({ stats }) {
  const goal = stats.today.goal || DEFAULT_SETTINGS.dailyFocusGoal;
  const daily = stats.daily;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Today" value={stats.today.sessions} unit={`/ ${goal}`} hint={`${formatMinutes(stats.today.minutes)} focused`} icon={Flame} accent="warning">
          <Progress value={Math.min(100, (stats.today.sessions / goal) * 100)} label="Daily focus goal" />
        </StatCard>
        <StatCard label="Last 7 days" value={formatMinutes(stats.week.minutes, { short: true })} hint={`${stats.week.sessions} completed sessions`} icon={Timer} accent="primary" />
        <StatCard label="Completion rate" value={stats.completionRate ?? '—'} unit={stats.completionRate !== null ? '%' : undefined} hint={stats.averageMinutes ? `Average ${stats.averageMinutes} min per session` : 'Finish a session to see this'} icon={Trophy} accent="success" />
        <StatCard label="Best focus hour" value={stats.bestHour !== null ? `${pad(stats.bestHour)}:00` : '—'} hint={stats.bestHour !== null ? 'When you complete the most focus time' : 'Not enough data yet'} icon={Clock} accent="violet" />
      </div>
      <ChartCard
        title="Focus minutes"
        description="Last 7 days"
        height={200}
        table={{
          columns: [
            { key: 'date', label: 'Date', format: (v) => formatDate(v, 'EEE d MMM') },
            { key: 'minutes', label: 'Minutes', align: 'right' },
            { key: 'sessions', label: 'Completed', align: 'right' },
          ],
          rows: daily,
        }}
        empty={daily.every((d) => !d.minutes) ? <EmptyState compact icon={BarChart3} title="No focus time in the last 7 days" description="Start a timer above — every completed minute shows up here." /> : null}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={daily} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={40} />
            <RTooltip cursor={barCursor} content={<ChartTooltip formatter={(v) => formatMinutes(v)} labelFormatter={(_, p) => (p?.[0] ? formatDate(p[0].payload.date, 'EEEE d MMM') : '')} />} />
            <Bar dataKey="minutes" name="Focus" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}

// ───────────────────────── history ─────────────────────────
const STATUS = {
  COMPLETED: { label: 'Completed', icon: CheckCircle2, tone: 'success' },
  CANCELLED: { label: 'Stopped early', icon: XCircle, tone: 'warning' },
};

function FocusHistory() {
  const [page, setPage] = useState(1);
  const history = useQuery({ queryKey: ['focus', 'history', page], queryFn: () => focusApi.history({ page, pageSize: 10 }), placeholderData: (prev) => prev });
  const items = history.data?.data ?? [];
  const meta = history.data?.meta;
  return (
    <Card>
      <CardHeaderRow title="History" description="Your recent timers" icon={History} />
      <CardContent className="pt-0">
        {history.isLoading ? (
          <ListSkeleton count={4} />
        ) : history.isError ? (
          <ErrorState compact error={history.error} onRetry={history.refetch} />
        ) : !items.length ? (
          <EmptyState compact icon={History} title="No focus sessions yet" description="Completed and stopped timers appear here." />
        ) : (
          <>
            <ul className="divide-y">
              {items.map((f) => {
                const st = STATUS[f.status] ?? { label: f.status, icon: Clock, tone: 'neutral' };
                const M = MODES[f.type] ?? MODES.FOCUS;
                return (
                  <li key={f.id} className="flex items-center gap-3 py-3">
                    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', f.type === 'FOCUS' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>
                      <M.icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.label || f.studySession?.title || (f.type === 'FOCUS' ? f.subject?.name || 'Free focus' : M.label)}</p>
                      <p className="text-caption tabular">
                        {formatDate(f.startedAt, 'EEE d MMM')} · {formatTime(f.startedAt)} · {timeAgo(f.startedAt)}
                      </p>
                    </div>
                    {f.subject && <SubjectTag subject={f.subject} className="hidden sm:inline-flex" />}
                    <span className="tabular w-16 text-right text-sm font-semibold">{formatMinutes(f.actualMinutes ?? 0, { short: true })}</span>
                    <Badge tone={st.tone} className="hidden md:inline-flex">
                      <st.icon className="size-3" /> {st.label}
                    </Badge>
                  </li>
                );
              })}
            </ul>
            {meta && meta.totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between">
                <p className="text-caption tabular">
                  Page {meta.page} of {meta.totalPages} · {meta.total} sessions
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1 || history.isFetching} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button variant="outline" size="sm" disabled={page >= meta.totalPages || history.isFetching} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function Focus() {
  const stats = useQuery({ queryKey: ['focus', 'stats'], queryFn: focusApi.stats });
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...(stats.data?.settings ?? {}) }), [stats.data?.settings]);

  return (
    <div className="space-y-6">
      <PageHeader title="Focus Center" description="Pomodoro timer — focused minutes are added to your study log automatically." icon={Timer} />
      {stats.isLoading ? (
        <Card className="p-6">
          <Skeleton className="mx-auto aspect-square w-full max-w-[280px] rounded-full" />
        </Card>
      ) : (
        <FocusTimer settings={settings} todaySessions={stats.data?.today.sessions ?? 0} />
      )}
      {stats.isError ? (
        <ErrorState error={stats.error} onRetry={stats.refetch} title="Could not load focus statistics" />
      ) : stats.data ? (
        <FocusStats stats={stats.data} />
      ) : null}
      <FocusHistory />
    </div>
  );
}
