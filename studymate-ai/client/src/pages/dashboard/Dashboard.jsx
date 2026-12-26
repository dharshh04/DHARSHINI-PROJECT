import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { BookOpenCheck, CalendarClock, CalendarPlus, Clock, Flame, GraduationCap, Layers, RefreshCw, RotateCcw, Sparkles, Target, Timer, TrendingDown, Trophy, ArrowRight, Bot, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { analyticsApi, aiApi, sessionsApi, examsApi } from '@/services';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress, Skeleton } from '@/components/ui/controls';
import { StatCard, ProgressRing, useSubjectColor } from '@/components/common/display';
import { EmptyState, ErrorState, ListSkeleton, Notice } from '@/components/common/states';
import { ChartCard, ChartTooltip, axisProps, barCursor, gridProps } from '@/components/common/charts';
import { SessionRow } from '@/components/sessions/SessionRow';
import { formatDate, formatMinutes, greeting, toHours } from '@/utils/format';
import { cn } from '@/utils/cn';

function TodaySchedule() {
  const q = useQuery({ queryKey: ['sessions', 'today'], queryFn: sessionsApi.today, refetchInterval: 120_000 });
  const study = (q.data ?? []).filter((s) => s.type !== 'BREAK');
  const done = study.filter((s) => s.status === 'COMPLETED').length;
  return (
    <Card className="flex flex-col">
      <CardHeaderRow
        icon={CalendarClock}
        title="Today’s schedule"
        description={q.isSuccess && study.length ? `${done} of ${study.length} sessions completed` : formatDate(new Date(), 'EEEE, d MMMM')}
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/calendar">
              Calendar <ArrowRight />
            </Link>
          </Button>
        }
      />
      <CardContent className="flex-1">
        {q.isPending ? (
          <ListSkeleton count={4} />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} title="Could not load today’s sessions" />
        ) : q.data.length === 0 ? (
          <EmptyState
            compact
            icon={CalendarPlus}
            title="Nothing scheduled today"
            description="Generate a study plan or add a session to your calendar."
            action={
              <>
                <Button asChild size="sm">
                  <Link to="/planner">Open planner</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link to="/focus">Quick focus session</Link>
                </Button>
              </>
            }
          />
        ) : (
          <div className="space-y-2">
            {q.data.map((s) => (
              <SessionRow key={s.id} session={s} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function UpcomingExams() {
  const exams = useQuery({ queryKey: ['exams', 'upcoming'], queryFn: () => examsApi.list({ upcoming: 'true' }) });
  const readiness = useQuery({ queryKey: ['analytics', 'readiness'], queryFn: analyticsApi.readiness });
  const colorOf = useSubjectColor();
  const scoreFor = (id) => readiness.data?.exams.find((e) => e.exam.id === id);
  return (
    <Card className="flex flex-col">
      <CardHeaderRow
        icon={GraduationCap}
        title="Upcoming exams"
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/syllabus?tab=exams">Manage</Link>
          </Button>
        }
      />
      <CardContent className="flex-1">
        {exams.isPending ? (
          <ListSkeleton count={3} />
        ) : exams.isError ? (
          <ErrorState compact error={exams.error} onRetry={exams.refetch} />
        ) : exams.data.length === 0 ? (
          <EmptyState compact icon={GraduationCap} title="No upcoming exams" description="Add exam dates so your planner can prioritise." action={<Button asChild size="sm" variant="outline"><Link to="/syllabus?tab=exams">Add an exam</Link></Button>} />
        ) : (
          <ul className="space-y-2.5">
            {exams.data.slice(0, 4).map((e) => {
              const r = scoreFor(e.id);
              return (
                <li key={e.id} className="flex items-center gap-3 rounded-xl border p-3">
                  <div className={cn('flex w-14 shrink-0 flex-col items-center rounded-lg py-1.5', e.daysRemaining <= 3 ? 'bg-destructive/10 text-destructive-foreground' : e.daysRemaining <= 7 ? 'bg-warning/15 text-warning-foreground' : 'bg-primary/10 text-primary')}>
                    <span className="tabular text-lg leading-none font-bold">{Math.max(0, e.daysRemaining)}</span>
                    <span className="text-[10px] font-semibold uppercase">{e.daysRemaining === 1 ? 'day' : 'days'}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{e.title}</p>
                    <p className="text-muted-foreground flex items-center gap-1.5 truncate text-xs">
                      {e.subject && <span className="size-2 rounded-full" style={{ background: colorOf(e.subject.color) }} />}
                      {e.subject?.name ?? 'General'} · {formatDate(e.examDate, 'EEE d MMM')}
                    </p>
                  </div>
                  {r?.score != null && (
                    <div className="text-right">
                      <p className="tabular text-sm font-bold">{r.score}%</p>
                      <p className="text-muted-foreground text-[10px]">readiness est.</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {readiness.isSuccess && exams.data?.length > 0 && <p className="text-caption mt-3">Readiness is an estimate from your recorded progress — not a prediction of your result.</p>}
      </CardContent>
    </Card>
  );
}

function StudyHoursChart() {
  const q = useQuery({ queryKey: ['analytics', 'study-hours', '7d'], queryFn: () => analyticsApi.studyHours('7d') });
  const rows = (q.data?.series ?? []).map((b) => ({ ...b, actual: toHours(b.actualMinutes), planned: toHours(b.plannedMinutes) }));
  const isEmpty = q.isSuccess && rows.every((r) => !r.actual && !r.planned);
  return (
    <ChartCard
      title="Study hours this week"
      description={q.data ? `${toHours(q.data.totalActualMinutes)} h studied of ${toHours(q.data.totalPlannedMinutes)} h planned` : 'Planned vs actual'}
      legend={[
        { label: 'Studied', color: 'var(--series-1)' },
        { label: 'Planned', color: 'var(--chart-planned)' },
      ]}
      table={{
        columns: [
          { key: 'label', label: 'Day' },
          { key: 'actual', label: 'Studied (h)', align: 'right' },
          { key: 'planned', label: 'Planned (h)', align: 'right' },
        ],
        rows,
      }}
      empty={q.isPending ? <Skeleton className="h-[260px]" /> : q.isError ? <ErrorState compact error={q.error} onRetry={q.refetch} /> : isEmpty ? <EmptyState compact icon={Clock} title="No study time yet this week" description="Complete a session or a focus timer to see it here." /> : null}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} axisLine={false} allowDecimals={false} unit="h" width={48} />
          <RTooltip cursor={barCursor} content={<ChartTooltip formatter={(v) => `${v} h`} />} />
          <Bar dataKey="actual" name="Studied" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="planned" name="Planned" fill="var(--chart-planned)" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function SubjectProgress() {
  const q = useQuery({ queryKey: ['analytics', 'subjects'], queryFn: analyticsApi.subjects });
  const colorOf = useSubjectColor();
  return (
    <Card>
      <CardHeaderRow
        icon={Layers}
        title="Subject progress"
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/subjects">All subjects</Link>
          </Button>
        }
      />
      <CardContent>
        {q.isPending ? (
          <ListSkeleton count={3} />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : q.data.length === 0 ? (
          <EmptyState compact icon={BookOpenCheck} title="No subjects yet" action={<Button asChild size="sm"><Link to="/subjects">Add a subject</Link></Button>} />
        ) : (
          <ul className="space-y-4">
            {q.data.slice(0, 6).map((s) => (
              <li key={s.id}>
                <Link to={`/subjects/${s.id}`} className="group block">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(s.color) }} />
                      <span className="group-hover:text-primary truncate">{s.name}</span>
                    </span>
                    <span className="text-muted-foreground tabular shrink-0 text-xs">
                      {s.completedTopics}/{s.totalTopics} topics · <span className="text-foreground font-semibold">{s.progress}%</span>
                    </span>
                  </div>
                  <Progress value={s.progress} indicatorStyle={{ background: colorOf(s.color) }} label={`${s.name} progress`} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const PRIORITY_TONE = { high: 'danger', medium: 'warning', low: 'neutral' };

export function Recommendations({ compact = false }) {
  const q = useQuery({ queryKey: ['ai', 'recommendations'], queryFn: () => aiApi.recommend(false), staleTime: 10 * 60_000 });
  const refresh = useQuery({ queryKey: ['ai', 'recommendations', 'refresh'], queryFn: () => aiApi.recommend(true), enabled: false });
  const data = refresh.data ?? q.data;
  const loading = q.isPending || refresh.isFetching;
  return (
    <Card className="from-primary/[0.04] to-violet/[0.06] bg-gradient-to-br">
      <CardHeaderRow
        icon={Sparkles}
        title="Recommendations for you"
        description={data ? (data.source === 'ai' ? 'Generated by AI from your study data' : 'Based on your study data') : 'Personalised suggestions'}
        actions={
          <Button variant="ghost" size="sm" onClick={() => refresh.refetch()} loading={refresh.isFetching} aria-label="Refresh recommendations">
            {!refresh.isFetching && <RefreshCw />} Refresh
          </Button>
        }
      />
      <CardContent>
        {loading && !data ? (
          <div className="grid gap-3 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        ) : q.isError && !data ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : !data.recommendations.length ? (
          <EmptyState compact icon={Sparkles} title="No recommendations yet" description="Add subjects and study for a few days — suggestions are based only on your real activity." />
        ) : (
          <>
            {refresh.isError && (
              <Notice tone="warning" icon={AlertTriangle} className="mb-3">
                Couldn’t refresh right now. Showing your previous recommendations.
              </Notice>
            )}
            <ul className={cn('grid gap-3', !compact && 'md:grid-cols-2')}>
              {data.recommendations.map((r, i) => (
                <li key={i} className="bg-card flex flex-col rounded-xl border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold">{r.title}</p>
                    {r.priority && (
                      <Badge tone={PRIORITY_TONE[r.priority]} className="shrink-0 capitalize">
                        {r.priority}
                      </Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-1 flex-1 text-sm">{r.detail}</p>
                  {r.link && (
                    <Link to={r.link} className="text-primary mt-2 inline-flex items-center gap-1 text-xs font-semibold hover:underline">
                      {r.label} <ArrowRight className="size-3" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            {data.source !== 'ai' && data.aiError && <p className="text-caption mt-3">AI suggestions are unavailable right now, so these are rule-based.</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function WeakTopics() {
  const q = useQuery({ queryKey: ['analytics', 'weak-topics', 5], queryFn: () => analyticsApi.weakTopics(5) });
  const colorOf = useSubjectColor();
  return (
    <Card>
      <CardHeaderRow
        icon={TrendingDown}
        title="Topics to strengthen"
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/analytics?tab=weak">Details</Link>
          </Button>
        }
      />
      <CardContent>
        {q.isPending ? (
          <ListSkeleton count={3} />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : q.data.topics.length === 0 ? (
          <EmptyState compact icon={Trophy} title="No weak spots detected" description="Weak topics appear once you study and take quizzes." />
        ) : (
          <ul className="space-y-2">
            {q.data.topics.map((t) => (
              <li key={t.topicId} className="flex items-center gap-3 rounded-xl border p-3">
                <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: colorOf(t.subject.color) }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{t.title}</p>
                  <p className="text-muted-foreground truncate text-xs">{t.reasons[0]}</p>
                </div>
                <Button asChild size="icon-sm" variant="ghost" aria-label={`Ask the tutor about ${t.title}`}>
                  <Link to={`/assistant?topic=${encodeURIComponent(t.title)}&subjectId=${t.subject.id}`}>
                    <Bot />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const overview = useQuery({ queryKey: ['analytics', 'overview'], queryFn: analyticsApi.overview, refetchInterval: 120_000 });
  const o = overview.data;
  const firstName = user?.fullName?.split(' ')[0] ?? 'there';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-muted-foreground text-sm">{formatDate(new Date(), 'EEEE, d MMMM yyyy')}</p>
          <h1 className="text-page-title mt-1">
            {greeting()}, {firstName} 👋
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {o ? (o.pendingToday ? `You have ${o.pendingToday} session${o.pendingToday > 1 ? 's' : ''} left today.` : o.todayStudyMinutes ? 'You’re done for today — great work!' : 'Ready when you are.') : 'Here’s your study overview.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/focus">
              <Timer /> Focus timer
            </Link>
          </Button>
          <Button asChild variant="gradient">
            <Link to="/planner">
              <Sparkles /> Plan my week
            </Link>
          </Button>
        </div>
      </div>

      {overview.isError ? (
        <Card>
          <ErrorState error={overview.error} onRetry={overview.refetch} title="Could not load your overview" />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {overview.isPending ? (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[136px] rounded-2xl" />)
          ) : (
            <>
              <StatCard label="Studied today" value={formatMinutes(o.todayStudyMinutes, { short: true })} icon={Clock} hint={`Goal: ${formatMinutes(o.dailyGoalMinutes, { short: true })}`}>
                <Progress value={(o.todayStudyMinutes / Math.max(1, o.dailyGoalMinutes)) * 100} label="Daily goal progress" />
              </StatCard>
              <StatCard label="This week" value={toHours(o.weekStudyMinutes)} unit="h" icon={Target} accent="violet" hint={`Goal: ${toHours(o.weeklyGoalMinutes)} h`}>
                <Progress value={(o.weekStudyMinutes / Math.max(1, o.weeklyGoalMinutes)) * 100} indicatorClassName="bg-violet" label="Weekly goal progress" />
              </StatCard>
              <StatCard label="Study streak" value={o.streak.current} unit={o.streak.current === 1 ? 'day' : 'days'} icon={Flame} accent="warning" hint={o.streak.studiedToday ? `Longest: ${o.streak.longest} days` : o.streak.current ? 'Study today to keep it going' : `Longest: ${o.streak.longest} days`} />
              <Card className="flex items-center gap-4 p-5">
                <ProgressRing value={o.overallCompletion} size={76} stroke={7} label="Syllabus completed" />
                <div className="min-w-0">
                  <p className="text-muted-foreground text-sm font-medium">Syllabus completed</p>
                  <p className="tabular mt-1 text-sm">
                    <span className="font-semibold">{o.completedTopics}</span> of {o.totalTopics} topics
                  </p>
                  <p className="text-caption mt-1">{o.subjectCount} subjects</p>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {o && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { label: 'Sessions completed', value: o.completedSessions, icon: BookOpenCheck, to: '/analytics' },
            { label: 'Pending / overdue', value: `${o.pendingToday} / ${o.overdueSessions}`, icon: CalendarClock, to: o.overdueSessions ? '/planner?tab=reschedule' : '/calendar' },
            { label: 'Average quiz score', value: o.averageQuizScore != null ? `${o.averageQuizScore}%` : '—', icon: Trophy, to: '/quizzes' },
            { label: 'Flashcards due', value: o.dueRevisionCards, icon: RotateCcw, to: '/revision' },
          ].map((m) => (
            <Link key={m.label} to={m.to} className="bg-card hover:border-primary/40 flex items-center gap-3 rounded-xl border p-3 transition-colors">
              <m.icon className="text-muted-foreground size-4 shrink-0" />
              <span className="min-w-0">
                <span className="tabular block text-base font-bold">{m.value}</span>
                <span className="text-muted-foreground block truncate text-xs">{m.label}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <TodaySchedule />
        </div>
        <UpcomingExams />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <StudyHoursChart />
        </div>
        <SubjectProgress />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Recommendations />
        </div>
        <WeakTopics />
      </div>
    </div>
  );
}

