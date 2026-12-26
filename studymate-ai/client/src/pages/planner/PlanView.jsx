import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { addDays, format, isSameDay, startOfWeek } from 'date-fns';
import { AlertTriangle, Brain, CalendarDays, ChevronLeft, ChevronRight, Clock, Layers, ListChecks, Lightbulb, Sparkles } from 'lucide-react';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { Notice, EmptyState } from '@/components/common/states';
import { StatCard, useSubjectColor } from '@/components/common/display';
import { ChartCard, ChartTooltip, axisProps, barCursor, gridProps } from '@/components/common/charts';
import { SessionRow } from '@/components/sessions/SessionRow';
import { SessionDetailSheet } from '@/components/sessions/SessionDialogs';
import { formatMinutes, formatRelativeDay, formatTime, toHours } from '@/utils/format';
import { cn } from '@/utils/cn';

function groupByDay(sessions) {
  const map = new Map();
  for (const s of sessions) {
    const key = format(new Date(s.startTime), 'yyyy-MM-dd');
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(s);
  }
  return [...map.entries()];
}

function DayList({ sessions, readOnly }) {
  const [showAll, setShowAll] = useState(false);
  const days = groupByDay(sessions);
  const visible = showAll ? days : days.slice(0, 7);
  return (
    <div className="space-y-5">
      {visible.map(([day, list]) => {
        const minutes = list.filter((s) => s.type !== 'BREAK').reduce((m, s) => m + s.durationMinutes, 0);
        return (
          <section key={day} aria-label={day}>
            <div className="mb-2 flex items-baseline justify-between">
              <h4 className="font-semibold">
                {formatRelativeDay(`${day}T12:00`)} <span className="text-muted-foreground text-sm font-normal">· {format(new Date(`${day}T12:00`), 'd MMM')}</span>
              </h4>
              <span className="text-muted-foreground tabular text-xs">{formatMinutes(minutes)} of study</span>
            </div>
            <div className="space-y-1.5">
              {list.map((s) => (
                <SessionRow key={s.id} session={s} readOnly={readOnly} />
              ))}
            </div>
          </section>
        );
      })}
      {days.length > 7 && (
        <Button variant="outline" className="w-full" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer days' : `Show all ${days.length} days`}
        </Button>
      )}
    </div>
  );
}

function WeekGrid({ sessions, from, to }) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(Math.max(Date.now(), new Date(from).getTime())), { weekStartsOn: 1 }));
  const [openId, setOpenId] = useState(null);
  const colorOf = useSubjectColor();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const canPrev = addDays(weekStart, -1) >= startOfWeek(new Date(from), { weekStartsOn: 1 });
  const canNext = addDays(weekStart, 7) <= new Date(to);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <Button variant="outline" size="icon-sm" onClick={() => setWeekStart((d) => addDays(d, -7))} disabled={!canPrev} aria-label="Previous week">
          <ChevronLeft />
        </Button>
        <p className="text-sm font-semibold">
          {format(weekStart, 'd MMM')} – {format(addDays(weekStart, 6), 'd MMM yyyy')}
        </p>
        <Button variant="outline" size="icon-sm" onClick={() => setWeekStart((d) => addDays(d, 7))} disabled={!canNext} aria-label="Next week">
          <ChevronRight />
        </Button>
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <div className="grid min-w-[760px] grid-cols-7 gap-2">
          {days.map((d) => {
            const list = sessions.filter((s) => s.type !== 'BREAK' && isSameDay(new Date(s.startTime), d));
            const today = isSameDay(d, new Date());
            return (
              <div key={d.toISOString()} className={cn('bg-muted/30 min-h-40 rounded-xl border p-2', today && 'border-primary/50 bg-primary/[0.03]')}>
                <p className={cn('mb-2 text-center text-xs font-semibold', today ? 'text-primary' : 'text-muted-foreground')}>
                  {format(d, 'EEE')} <span className="tabular">{format(d, 'd')}</span>
                </p>
                <div className="space-y-1.5">
                  {list.length === 0 && <p className="text-muted-foreground/70 py-4 text-center text-[11px]">—</p>}
                  {list.map((s) => (
                    <button key={s.id} type="button" onClick={() => setOpenId(s.id)} className="bg-card w-full cursor-pointer rounded-lg border-l-[3px] p-1.5 text-left shadow-xs transition-shadow hover:shadow-sm" style={{ borderLeftColor: colorOf(s.subject?.color) }}>
                      <p className="tabular text-muted-foreground text-[10px]">
                        {formatTime(s.startTime)} · {formatMinutes(s.durationMinutes, { short: true })}
                      </p>
                      <p className="line-clamp-2 text-[11px] leading-snug font-medium">{s.title}</p>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <SessionDetailSheet sessionId={openId} open={openId !== null} onOpenChange={(o) => !o && setOpenId(null)} />
    </div>
  );
}

function SubjectAllocation({ plan }) {
  const colorOf = useSubjectColor();
  const subjects = plan.summary?.subjects ?? {};
  const rows = Object.entries(plan.summary?.minutesBySubject ?? {})
    .map(([id, minutes]) => ({ id, name: subjects[id]?.name ?? 'Other', color: colorOf(subjects[id]?.color), hours: toHours(minutes), minutes }))
    .sort((a, b) => b.minutes - a.minutes);
  const total = rows.reduce((m, r) => m + r.minutes, 0);
  const weights = plan.aiInsights?.subjectWeights ?? [];
  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <ChartCard
        className="lg:col-span-3"
        title="Time per subject"
        description={`${toHours(total)} h of study across ${rows.length} subjects`}
        height={Math.max(160, rows.length * 44)}
        table={{
          columns: [
            { key: 'name', label: 'Subject' },
            { key: 'hours', label: 'Hours', align: 'right' },
            { key: 'minutes', label: 'Share', align: 'right', format: (m) => `${total ? Math.round((m / total) * 100) : 0}%` },
          ],
          rows,
        }}
        empty={!rows.length ? <EmptyState compact icon={Layers} title="No study time allocated" /> : null}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 48, left: 8, bottom: 4 }} barCategoryGap={10}>
            <CartesianGrid {...gridProps} horizontal={false} vertical />
            <XAxis type="number" {...axisProps} unit="h" />
            <YAxis type="category" dataKey="name" {...axisProps} width={120} axisLine={false} />
            <RTooltip cursor={barCursor} content={<ChartTooltip formatter={(v) => `${v} h`} />} />
            <Bar dataKey="hours" name="Hours" radius={[0, 4, 4, 0]} maxBarSize={26}>
              {rows.map((r) => (
                <Cell key={r.id} fill={r.color} />
              ))}
              <LabelList dataKey="hours" position="right" formatter={(v) => `${v} h`} style={{ fill: 'var(--chart-ink-2)', fontSize: 12 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
      <Card className="lg:col-span-2">
        <CardHeaderRow icon={Brain} title="Why this allocation" description={plan.aiUsed ? 'AI-adjusted priorities (clamped to safe limits)' : 'Rule-based priorities'} />
        <CardContent>
          {weights.length ? (
            <ul className="space-y-3">
              {weights.map((w) => (
                <li key={w.subjectId} className="text-sm">
                  <p className="flex items-center justify-between gap-2 font-medium">
                    <span className="truncate">{w.subjectName}</span>
                    <span className={cn('tabular text-xs font-semibold', w.weight > 1 ? 'text-warning-foreground' : w.weight < 1 ? 'text-muted-foreground' : '')}>
                      {w.weight > 1 ? '▲' : w.weight < 1 ? '▼' : '='} ×{w.weight.toFixed(2)}
                    </span>
                  </p>
                  {w.reason && <p className="text-muted-foreground mt-0.5 text-xs">{w.reason}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Time is split by subject priority, difficulty, exam proximity, your topic mastery and recent quiz results.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Full read-out of a plan: summary, AI strategy, warnings and three session views. */
export function PlanView({ plan, readOnly = false }) {
  const [view, setView] = useState('days');
  const summary = plan.summary ?? {};
  const counts = summary.sessionCounts ?? {};
  const study = plan.sessions.filter((s) => s.type !== 'BREAK');
  const completed = study.filter((s) => s.status === 'COMPLETED').length;
  const upcoming = useMemo(() => (plan.status === 'APPROVED' ? plan.sessions.filter((s) => new Date(s.endTime) >= new Date(new Date().setHours(0, 0, 0, 0))) : plan.sessions), [plan]);
  const ai = plan.aiInsights;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Planned study" value={toHours(summary.studyMinutes)} unit="h" icon={Clock} hint={`${format(new Date(plan.startDate), 'd MMM')} – ${format(new Date(plan.endDate), 'd MMM')}`} />
        <StatCard label="Sessions" value={study.length} icon={ListChecks} accent="violet" hint={plan.status === 'APPROVED' ? `${completed} completed` : `${counts.LEARNING ?? 0} learning · ${counts.REVISION ?? 0} revision · ${counts.PRACTICE ?? 0} practice`} />
        <StatCard label="Study days" value={groupByDay(study).length} icon={CalendarDays} accent="cyan" hint={`${counts.BREAK ?? 0} breaks scheduled`} />
        <StatCard label="Topics covered" value={summary.itemsPlanned ?? Object.keys(summary.minutesByTopic ?? {}).length} icon={Layers} accent="success" hint={summary.unscheduledMinutes ? `${toHours(summary.unscheduledMinutes)} h did not fit` : 'Everything fit'} />
      </div>

      {summary.warnings?.length > 0 && (
        <Notice tone="warning" icon={AlertTriangle} title="Heads up">
          <ul className="list-disc space-y-0.5 pl-4">
            {summary.warnings.slice(0, 6).map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}
      {summary.aiError && (
        <Notice tone="info" icon={Sparkles}>
          AI analysis wasn’t available ({summary.aiError}), so this plan uses the built-in priority rules. The schedule itself is complete.
        </Notice>
      )}

      {ai && (ai.strategy || ai.insights?.length > 0) && (
        <Card className="from-primary/[0.04] to-violet/[0.06] bg-gradient-to-br">
          <CardHeaderRow icon={Lightbulb} title="AI study strategy" description="Based only on your subjects, exams, progress and quiz results" />
          <CardContent className="space-y-3">
            {ai.strategy && <p className="text-sm leading-relaxed">{ai.strategy}</p>}
            {ai.insights?.length > 0 && (
              <ul className="grid gap-2 md:grid-cols-2">
                {ai.insights.map((x, i) => (
                  <li key={i} className="bg-card text-muted-foreground flex gap-2 rounded-xl border p-3 text-sm">
                    <Sparkles className="text-primary mt-0.5 size-4 shrink-0" /> {x}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          aria-label="Plan view"
          value={view}
          onChange={setView}
          options={[
            { value: 'days', label: 'Day by day' },
            { value: 'week', label: 'Week grid' },
            { value: 'subjects', label: 'By subject' },
          ]}
        />
        {readOnly && <p className="text-muted-foreground text-xs">Draft preview — open a session to adjust or remove it before approving.</p>}
      </div>

      {view === 'days' && (upcoming.length ? <DayList sessions={upcoming} readOnly={readOnly} /> : <EmptyState compact icon={CalendarDays} title="No upcoming sessions in this plan" />)}
      {view === 'week' && <WeekGrid sessions={plan.sessions} from={plan.startDate} to={plan.endDate} />}
      {view === 'subjects' && <SubjectAllocation plan={plan} />}
    </div>
  );
}
