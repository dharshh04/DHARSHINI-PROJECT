import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { format } from 'date-fns';
import { Activity, BarChart3, BookOpen, Bot, CalendarCheck2, ClipboardCheck, Clock, Flame, GaugeCircle, GraduationCap, Info, Target, TrendingDown, Trophy, CheckCircle2, AlertTriangle, XCircle, CircleDot } from 'lucide-react';
import { analyticsApi } from '@/services';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress, Segmented, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Tooltip } from '@/components/ui/menu';
import { PageHeader, EmptyState, ErrorState, ListSkeleton, Notice } from '@/components/common/states';
import { ProgressRing, StatCard, useSubjectColor, ProgressBadge } from '@/components/common/display';
import { ChartCard, ChartTooltip, DataTable, activeDot, axisProps, barCursor, gridProps, lineCursor } from '@/components/common/charts';
import { Recommendations } from '@/pages/dashboard/Dashboard';
import { formatDate, formatMinutes, toHours } from '@/utils/format';
import { cn } from '@/utils/cn';

const chartEmpty = (q, isEmpty, emptyProps) =>
  q.isPending ? <Skeleton className="h-[260px]" /> : q.isError ? <ErrorState compact error={q.error} onRetry={q.refetch} /> : isEmpty ? <EmptyState compact {...emptyProps} /> : null;

function StudyHours() {
  const [range, setRange] = useState('7d');
  const q = useQuery({ queryKey: ['analytics', 'study-hours', range], queryFn: () => analyticsApi.studyHours(range) });
  const rows = (q.data?.series ?? []).map((b) => ({ ...b, actual: toHours(b.actualMinutes), planned: toHours(b.plannedMinutes) }));
  return (
    <ChartCard
      title="Study hours"
      description={q.data ? `${toHours(q.data.totalActualMinutes)} h studied · ${toHours(q.data.totalPlannedMinutes)} h planned · avg ${toHours(q.data.averagePerBucket)} h per ${q.data.unit}` : 'Planned vs actual'}
      actions={
        <Segmented
          size="sm"
          aria-label="Range"
          value={range}
          onChange={setRange}
          options={[
            { value: '7d', label: '7D' },
            { value: '30d', label: '30D' },
            { value: '12w', label: '12W' },
            { value: '12m', label: '12M' },
          ]}
        />
      }
      legend={[
        { label: 'Studied', color: 'var(--series-1)' },
        { label: 'Planned', color: 'var(--chart-planned)' },
      ]}
      table={{
        columns: [
          { key: 'label', label: 'Period' },
          { key: 'actual', label: 'Studied (h)', align: 'right' },
          { key: 'planned', label: 'Planned (h)', align: 'right' },
          { key: 'completedSessions', label: 'Completed', align: 'right' },
          { key: 'missedSessions', label: 'Missed', align: 'right' },
        ],
        rows,
      }}
      height={280}
      empty={chartEmpty(q, q.isSuccess && rows.every((r) => !r.actual && !r.planned), { icon: Clock, title: 'No study time in this period' })}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={12} />
          <YAxis {...axisProps} axisLine={false} unit="h" width={48} />
          <RTooltip cursor={barCursor} content={<ChartTooltip formatter={(v) => `${v} h`} />} />
          <Bar dataKey="actual" name="Studied" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="planned" name="Planned" fill="var(--chart-planned)" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Calendar heatmap — one sequential hue, light → dark, with a Less/More key. */
function Consistency() {
  const q = useQuery({ queryKey: ['analytics', 'consistency', 16], queryFn: () => analyticsApi.consistency(16) });
  const [view, setView] = useState('chart');
  const weeks = useMemo(() => {
    const out = [];
    (q.data?.days ?? []).forEach((d) => {
      if (d.weekday === 1 || !out.length) out.push([]);
      out[out.length - 1].push(d);
    });
    return out;
  }, [q.data]);
  const max = Math.max(1, ...(q.data?.days ?? []).map((d) => d.minutes));
  const level = (m) => (m === 0 ? 0 : Math.min(5, Math.ceil((m / max) * 5)));
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-2 sm:px-6">
        <div>
          <h3 className="text-card-title">Study consistency</h3>
          <p className="text-muted-foreground mt-0.5 text-sm">{q.data ? `${q.data.activeDays} active days of ${q.data.totalDays} · ${q.data.consistency}% consistency` : 'Last 16 weeks'}</p>
        </div>
        <Segmented
          size="sm"
          aria-label="View"
          value={view}
          onChange={setView}
          options={[
            { value: 'chart', label: 'Heatmap' },
            { value: 'table', label: 'Table' },
          ]}
        />
      </div>
      <CardContent className="pt-2">
        {q.isPending ? (
          <Skeleton className="h-36" />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : view === 'table' ? (
          <DataTable
            maxHeight={300}
            columns={[
              { key: 'date', label: 'Date', format: (d) => format(new Date(`${d}T12:00`), 'EEE d MMM') },
              { key: 'minutes', label: 'Minutes', align: 'right' },
              { key: 'goalMet', label: 'Daily goal', format: (g) => (g ? '✓ Met' : '—') },
            ]}
            rows={[...q.data.days].reverse()}
          />
        ) : (
          <div className="scrollbar-thin overflow-x-auto pb-1">
            <div className="flex gap-1.5">
              <div className="text-muted-foreground mr-1 grid grid-rows-7 gap-[3px] pt-5 text-[10px]">
                {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((d, i) => (
                  <span key={i} className="flex h-3.5 items-center">
                    {d}
                  </span>
                ))}
              </div>
              {weeks.map((w, wi) => (
                <div key={wi} className="flex flex-col gap-[3px]">
                  <span className="text-muted-foreground h-4 text-[10px] whitespace-nowrap">{w[0] && new Date(`${w[0].date}T12:00`).getDate() <= 7 ? format(new Date(`${w[0].date}T12:00`), 'MMM') : ''}</span>
                  {Array.from({ length: 7 }, (_, di) => {
                    const d = w.find((x) => x.weekday === di + 1);
                    if (!d) return <span key={di} className="size-3.5" />;
                    return (
                      <Tooltip key={di} content={`${format(new Date(`${d.date}T12:00`), 'EEE d MMM')}: ${formatMinutes(d.minutes)}${d.goalMet ? ' · goal met' : ''}`}>
                        <span
                          tabIndex={0}
                          role="img"
                          aria-label={`${d.date}: ${d.minutes} minutes`}
                          className={cn('size-3.5 rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring', d.goalMet && 'ring-foreground/40 ring-1 ring-offset-0')}
                          style={{ background: `var(--seq-${level(d.minutes)})` }}
                        />
                      </Tooltip>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="text-muted-foreground mt-3 flex items-center gap-1.5 text-[11px]">
              Less
              {[0, 1, 2, 3, 4, 5].map((l) => (
                <span key={l} className="size-3 rounded-[3px]" style={{ background: `var(--seq-${l})` }} />
              ))}
              More
              <span className="ml-3 inline-flex items-center gap-1">
                <span className="ring-foreground/40 size-3 rounded-[3px] ring-1" /> daily goal met
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SubjectsTab() {
  const q = useQuery({ queryKey: ['analytics', 'subjects'], queryFn: analyticsApi.subjects });
  const colorOf = useSubjectColor();
  const rows = (q.data ?? []).map((s) => ({ ...s, hours: toHours(s.studiedMinutes), fill: colorOf(s.color) }));
  return (
    <div className="space-y-5">
      <ChartCard
        title="Time spent per subject"
        description="All logged study sessions and focus timers"
        height={Math.max(180, rows.length * 44)}
        table={{
          columns: [
            { key: 'name', label: 'Subject' },
            { key: 'hours', label: 'Hours', align: 'right' },
            { key: 'timeShare', label: 'Share', align: 'right', format: (v) => `${v}%` },
            { key: 'progress', label: 'Completed', align: 'right', format: (v) => `${v}%` },
          ],
          rows,
        }}
        empty={chartEmpty(q, q.isSuccess && rows.every((r) => !r.hours), { icon: BookOpen, title: 'No study time logged yet' })}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 4 }} barCategoryGap={10}>
            <CartesianGrid {...gridProps} horizontal={false} vertical />
            <XAxis type="number" {...axisProps} unit="h" />
            <YAxis type="category" dataKey="name" {...axisProps} width={130} axisLine={false} />
            <RTooltip cursor={barCursor} content={<ChartTooltip formatter={(v) => `${v} h`} />} />
            <Bar dataKey="hours" name="Hours" radius={[0, 4, 4, 0]} maxBarSize={26}>
              {rows.map((r) => (
                <Cell key={r.id} fill={r.fill} />
              ))}
              <LabelList dataKey="hours" position="right" formatter={(v) => `${v} h`} style={{ fill: 'var(--chart-ink-2)', fontSize: 12 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {q.isSuccess && rows.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((s) => (
            <Card key={s.id} className="p-5">
              <div className="flex items-center gap-3">
                <ProgressRing value={s.progress} size={56} stroke={5} color={s.fill} label={`${s.name} completion`} />
                <div className="min-w-0">
                  <Link to={`/subjects/${s.id}`} className="hover:text-primary block truncate font-semibold">
                    {s.name}
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    {s.completedTopics}/{s.totalTopics} topics · mastery {s.averageMastery}%
                  </p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="bg-muted/50 rounded-lg p-2">
                  <dt className="text-muted-foreground text-[11px]">Studied</dt>
                  <dd className="tabular text-sm font-semibold">{formatMinutes(s.studiedMinutes, { short: true })}</dd>
                </div>
                <div className="bg-muted/50 rounded-lg p-2">
                  <dt className="text-muted-foreground text-[11px]">Quiz avg</dt>
                  <dd className="tabular text-sm font-semibold">{s.averageQuizScore != null ? `${s.averageQuizScore}%` : '—'}</dd>
                </div>
                <div className="bg-muted/50 rounded-lg p-2">
                  <dt className="text-muted-foreground text-[11px]">Sessions</dt>
                  <dd className="tabular text-sm font-semibold">
                    {s.completedSessions}
                    {s.missedSessions > 0 && <span className="text-destructive-foreground text-xs font-normal"> / {s.missedSessions} missed</span>}
                  </dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function PerformanceTab() {
  const q = useQuery({ queryKey: ['analytics', 'performance'], queryFn: analyticsApi.performance });
  const history = (q.data?.quizHistory ?? []).map((a, i) => ({ ...a, n: i + 1, label: format(new Date(a.date), 'd MMM'), percentage: Math.round(a.percentage) }));
  const avg = history.length ? Math.round(history.reduce((s, a) => s + a.percentage, 0) / history.length) : null;
  const topics = q.data?.topicPerformance ?? [];
  return (
    <div className="space-y-5">
      {q.data && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Quiz attempts" value={history.length} icon={ClipboardCheck} />
          <StatCard label="Average score" value={avg != null ? `${avg}%` : '—'} icon={Trophy} accent="success" />
          <StatCard label="Revision reviews (30 d)" value={q.data.revision.reviewsLast30Days} icon={Activity} accent="violet" hint={`${q.data.revision.overdueCards} cards due`} />
          <StatCard label="Goal achievement" value={q.data.goals.achievementRate != null ? `${q.data.goals.achievementRate}%` : '—'} icon={Target} accent="cyan" hint={`${q.data.goals.completed} completed · ${q.data.goals.active} active`} />
        </div>
      )}
      <ChartCard
        title="Quiz scores over time"
        description={avg != null ? `Dashed line: your average (${avg}%)` : 'Every submitted quiz attempt'}
        height={280}
        table={{
          columns: [
            { key: 'label', label: 'Date' },
            { key: 'title', label: 'Quiz' },
            { key: 'subject', label: 'Subject', format: (v) => v ?? '—' },
            { key: 'percentage', label: 'Score', align: 'right', format: (v) => `${v}%` },
          ],
          rows: [...history].reverse(),
        }}
        empty={chartEmpty(q, q.isSuccess && history.length === 0, { icon: ClipboardCheck, title: 'No quiz attempts yet', description: 'Take a quiz to start tracking your performance.' })}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={history} margin={{ top: 12, right: 16, left: -18, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="n" {...axisProps} tickFormatter={(n) => history[n - 1]?.label ?? ''} interval="preserveStartEnd" minTickGap={20} />
            <YAxis {...axisProps} axisLine={false} domain={[0, 100]} unit="%" width={48} />
            {avg != null && <ReferenceLine y={avg} stroke="var(--chart-axis)" strokeDasharray="4 4" />}
            <RTooltip cursor={lineCursor} content={<ChartTooltip labelFormatter={(n) => `${history[n - 1]?.title} · ${history[n - 1]?.label}`} formatter={(v) => `${v}%`} />} />
            <Line type="monotone" dataKey="percentage" name="Score" stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)', fill: 'var(--series-1)' }} activeDot={activeDot} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>
      <Card>
        <CardHeaderRow icon={Target} title="Accuracy by topic" description="Across all submitted quiz answers, weakest first" />
        <CardContent>
          {q.isPending ? (
            <ListSkeleton count={3} />
          ) : topics.length === 0 ? (
            <EmptyState compact icon={Target} title="No topic data yet" />
          ) : (
            <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
              {topics.slice(0, 20).map((t) => (
                <li key={`${t.topic}-${t.subject}`}>
                  <div className="mb-1 flex justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">
                      {t.topic} {t.subject && <span className="text-muted-foreground text-xs">· {t.subject}</span>}
                    </span>
                    <span className="tabular shrink-0 font-semibold">
                      {t.percentage}% <span className="text-muted-foreground text-xs font-normal">({t.total} q)</span>
                    </span>
                  </div>
                  <Progress value={t.percentage} className="h-1.5" label={`${t.topic} accuracy`} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function WeakTab() {
  const q = useQuery({ queryKey: ['analytics', 'weak-topics', 20], queryFn: () => analyticsApi.weakTopics(20) });
  const colorOf = useSubjectColor();
  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeaderRow icon={TrendingDown} title="Weak topics" description="Scored from quiz accuracy, mastery, revision flags, forgotten flashcards and time since you last studied" />
        <CardContent>
          {q.isPending ? (
            <ListSkeleton count={5} />
          ) : q.isError ? (
            <ErrorState compact error={q.error} onRetry={q.refetch} />
          ) : q.data.topics.length === 0 ? (
            <EmptyState compact icon={Trophy} title="No weak topics detected" description="Topics are only scored once there is real evidence — study sessions, quizzes or revision." />
          ) : (
            <ul className="space-y-2">
              {q.data.topics.map((t) => (
                <li key={t.topicId} className="rounded-xl border p-3.5">
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="mt-1 h-9 w-1 shrink-0 rounded-full" style={{ background: colorOf(t.subject.color) }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/subjects/${t.subject.id}?topic=${t.topicId}`} className="hover:text-primary font-semibold">
                          {t.title}
                        </Link>
                        <ProgressBadge status={t.status} />
                      </div>
                      <p className="text-muted-foreground text-xs">
                        {t.subject.name} · {t.chapter}
                      </p>
                      <ul className="text-muted-foreground mt-1.5 list-disc pl-4 text-xs">
                        {t.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="w-28 text-right">
                      <p className="text-muted-foreground text-[11px]">Weakness</p>
                      <p className="tabular text-lg font-bold">{t.weakness}</p>
                      <Progress value={t.weakness} className="mt-1 h-1.5" indicatorClassName="bg-destructive" label="Weakness score" />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 pl-4">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/assistant?topic=${encodeURIComponent(t.title)}&subjectId=${t.subject.id}&topicId=${t.topicId}`}>
                        <Bot /> Explain it
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/quizzes?new=1&subjectId=${t.subject.id}&topicId=${t.topicId}`}>
                        <ClipboardCheck /> Practice quiz
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <div className="space-y-5">
        <Card>
          <CardHeaderRow icon={BookOpen} title="By subject" />
          <CardContent>
            {q.data?.subjects?.length ? (
              <ul className="space-y-3">
                {q.data.subjects.map((s) => (
                  <li key={s.id}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="flex items-center gap-2">
                        <span className="size-2.5 rounded-full" style={{ background: colorOf(s.color) }} /> {s.name}
                      </span>
                      <span className="text-muted-foreground tabular text-xs">
                        {s.weakTopics} topic{s.weakTopics > 1 ? 's' : ''} · avg {s.averageWeakness}
                      </span>
                    </div>
                    <Progress value={s.averageWeakness} className="h-1.5" indicatorClassName="bg-destructive" label={`${s.name} average weakness`} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">No data yet.</p>
            )}
          </CardContent>
        </Card>
        <Recommendations compact />
      </div>
    </div>
  );
}

const LEVEL_META = {
  'Well prepared': { tone: 'success', icon: CheckCircle2 },
  'On track': { tone: 'info', icon: CircleDot },
  'Needs work': { tone: 'warning', icon: AlertTriangle },
  'At risk': { tone: 'danger', icon: XCircle },
};
const TONE_CLASS = { success: 'text-success-foreground bg-success/12', info: 'text-info-foreground bg-info/12', warning: 'text-warning-foreground bg-warning/15', danger: 'text-destructive-foreground bg-destructive/10' };

function ReadinessCard({ title, subtitle, data, color }) {
  const meta = LEVEL_META[data.level] ?? LEVEL_META['Needs work'];
  return (
    <Card className="p-5">
      <div className="flex items-start gap-4">
        <ProgressRing value={data.score ?? 0} size={72} stroke={7} color={color} label="Readiness estimate" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{title}</p>
          <p className="text-muted-foreground text-xs">{subtitle}</p>
          {data.level && (
            <span className={cn('mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', TONE_CLASS[meta.tone])}>
              <meta.icon className="size-3" /> {data.level}
            </span>
          )}
        </div>
      </div>
      <ul className="mt-4 space-y-2">
        {data.components
          .filter((c) => c.available)
          .map((c) => (
            <li key={c.key}>
              <div className="mb-0.5 flex justify-between text-xs">
                <span className="text-muted-foreground">
                  {c.label} <span className="opacity-70">({c.weight}%)</span>
                </span>
                <span className="tabular font-semibold">{c.value}%</span>
              </div>
              <Progress value={c.value} className="h-1.5" label={c.label} />
            </li>
          ))}
      </ul>
      {data.components.some((c) => !c.available) && <p className="text-caption mt-2">Not enough data yet for: {data.components.filter((c) => !c.available).map((c) => c.label.toLowerCase()).join(', ')} — weights re-balanced.</p>}
    </Card>
  );
}

function ReadinessTab() {
  const q = useQuery({ queryKey: ['analytics', 'readiness'], queryFn: analyticsApi.readiness });
  const colorOf = useSubjectColor();
  if (q.isPending) return <ListSkeleton count={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { exams, subjects, disclaimer } = q.data;
  return (
    <div className="space-y-5">
      <Notice tone="info" icon={Info} title="This is an estimate, not a prediction">
        {disclaimer} It combines syllabus completion (35%), topic mastery (25%), quiz and mock-test scores (25%) and revision coverage (15%).
      </Notice>
      <section>
        <h3 className="text-section-title mb-3">Upcoming exams</h3>
        {exams.length === 0 ? (
          <Card>
            <EmptyState compact icon={GraduationCap} title="No upcoming exams" action={<Button asChild size="sm" variant="outline"><Link to="/syllabus?tab=exams">Add an exam</Link></Button>} />
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {exams.map((e) =>
              e.score == null ? (
                <Card key={e.exam.id} className="p-5">
                  <p className="font-semibold">{e.exam.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {formatDate(e.exam.examDate, 'EEE d MMM')} · in {e.daysRemaining} days
                  </p>
                  <p className="text-muted-foreground mt-3 text-sm">Link this exam to a subject to get a readiness estimate.</p>
                </Card>
              ) : (
                <ReadinessCard key={e.exam.id} title={e.exam.title} subtitle={`${e.subject?.name ?? 'General'} · ${formatDate(e.exam.examDate, 'EEE d MMM')} · in ${e.daysRemaining} day${e.daysRemaining === 1 ? '' : 's'}`} data={e} color={colorOf(e.subject?.color)} />
              )
            )}
          </div>
        )}
      </section>
      <section>
        <h3 className="text-section-title mb-3">By subject</h3>
        {subjects.length === 0 ? (
          <Card>
            <EmptyState compact icon={BookOpen} title="No subjects yet" />
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {subjects.map((s) => (
              <ReadinessCard key={s.subject.id} title={s.subject.name} subtitle={`Based on ${s.basedOn.topics} topics and ${s.basedOn.quizAttempts} recent quiz attempt${s.basedOn.quizAttempts === 1 ? '' : 's'}`} data={s} color={colorOf(s.subject.color)} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function Analytics() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const overview = useQuery({ queryKey: ['analytics', 'overview'], queryFn: analyticsApi.overview });
  const o = overview.data;
  return (
    <div>
      <PageHeader icon={BarChart3} title="Analytics" description="How you study, how you perform, and where to focus next — all from your own recorded activity." />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="overview">
            <Activity /> Overview
          </TabsTrigger>
          <TabsTrigger value="subjects">
            <BookOpen /> Subjects
          </TabsTrigger>
          <TabsTrigger value="performance">
            <Trophy /> Performance
          </TabsTrigger>
          <TabsTrigger value="weak">
            <TrendingDown /> Weak topics
          </TabsTrigger>
          <TabsTrigger value="readiness">
            <GaugeCircle /> Exam readiness
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="space-y-5">
          {overview.isError ? (
            <ErrorState error={overview.error} onRetry={overview.refetch} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {!o ? (
                [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
              ) : (
                <>
                  <StatCard label="Total study time" value={toHours(o.totalStudyMinutes)} unit="h" icon={Clock} hint={`${toHours(o.weekStudyMinutes)} h this week`} />
                  <StatCard label="Sessions completed" value={o.completedSessions} icon={CalendarCheck2} accent="success" hint={`${o.missedSessions} missed or incomplete`} />
                  <StatCard label="Current streak" value={o.streak.current} unit="days" icon={Flame} accent="warning" hint={`Longest ${o.streak.longest} days`} />
                  <StatCard label="Syllabus completed" value={`${o.overallCompletion}%`} icon={Target} accent="violet" hint={`${o.completedTopics}/${o.totalTopics} topics`} />
                </>
              )}
            </div>
          )}
          <StudyHours />
          <Consistency />
        </TabsContent>
        <TabsContent value="subjects">
          <SubjectsTab />
        </TabsContent>
        <TabsContent value="performance">
          <PerformanceTab />
        </TabsContent>
        <TabsContent value="weak">
          <WeakTab />
        </TabsContent>
        <TabsContent value="readiness">
          <ReadinessTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
