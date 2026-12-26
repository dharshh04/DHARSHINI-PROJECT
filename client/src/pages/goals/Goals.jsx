import { useEffect, useMemo, useState } from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { addDays, endOfDay, format, startOfDay } from 'date-fns';
import {
  AlertCircle, Archive, ArchiveRestore, CheckCircle2, Clock, Flag, Goal as GoalIcon, MoreHorizontal, Pencil, Plus, RotateCcw, Sparkles, Target, Trash2, Trophy, TrendingUp, Wand2, Check, Minus,
} from 'lucide-react';
import { toast } from 'sonner';
import { goalsApi, examsApi } from '@/services';
import { applyServerErrors, getErrorMessage } from '@/services/api';
import { useApiMutation, useSubjects } from '@/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Textarea, FormField } from '@/components/ui/input';
import { Progress, Segmented, Select } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/menu';
import { PageHeader, EmptyState, ErrorState, GridSkeleton, Notice } from '@/components/common/states';
import { StatCard, SubjectTag } from '@/components/common/display';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { GOAL_METRICS, GOAL_TYPES, labelOf } from '@/utils/constants';
import { formatDate } from '@/utils/format';
import { cn } from '@/utils/cn';

const GOAL_KEYS = ['goals', 'analytics', 'notifications'];
const PERIOD_DAYS = { DAILY: 1, WEEKLY: 7, MONTHLY: 30, SEMESTER: 120, EXAM: 30, LEARNING: 30 };
const SUBJECT_METRICS = ['STUDY_HOURS', 'SESSIONS_COMPLETED', 'TOPICS_COMPLETED', 'QUIZ_SCORE'];

const STATUS = {
  ACTIVE: { label: 'Active', icon: Target, tone: 'primary' },
  COMPLETED: { label: 'Achieved', icon: CheckCircle2, tone: 'success' },
  EXPIRED: { label: 'Missed deadline', icon: Clock, tone: 'danger' },
  ARCHIVED: { label: 'Archived', icon: Archive, tone: 'neutral' },
};

const unitFor = (goal) => goal.unit || GOAL_METRICS.find((m) => m.value === goal.metric)?.unit || '';
const fmtValue = (v) => (Number.isInteger(v) ? v : Math.round(v * 10) / 10);

function dueText(goal) {
  if (goal.status === 'COMPLETED') return goal.completedAt ? `Achieved ${formatDate(goal.completedAt, 'd MMM')}` : 'Achieved';
  if (goal.status === 'ARCHIVED') return `Deadline ${formatDate(goal.deadline, 'd MMM yyyy')}`;
  const d = goal.daysLeft;
  if (d < 0 || goal.status === 'EXPIRED') return `Ended ${formatDate(goal.deadline, 'd MMM')}`;
  if (d <= 1) return 'Due today';
  if (d === 2) return 'Due tomorrow';
  return `${d} days left`;
}

// ───────────────────────── goal form ─────────────────────────
const goalSchema = z
  .object({
    title: z.string().trim().min(1, 'Give the goal a title').max(191),
    description: z.string().max(2000).optional(),
    type: z.enum(GOAL_TYPES.map((t) => t.value)),
    metric: z.enum(GOAL_METRICS.map((m) => m.value)),
    targetValue: z.coerce.number({ error: 'Enter a number' }).positive('Target must be greater than 0').max(100000),
    currentValue: z.union([z.literal(''), z.coerce.number().min(0).max(100000)]).optional(),
    unit: z.string().max(30).optional(),
    startDate: z.string().min(1, 'Pick a start date'),
    deadline: z.string().min(1, 'Pick a deadline'),
    subjectId: z.string().nullable().optional(),
    examId: z.string().nullable().optional(),
  })
  .refine((d) => !d.startDate || !d.deadline || d.deadline >= d.startDate, { message: 'Deadline must be on or after the start date', path: ['deadline'] })
  .refine((d) => d.metric !== 'QUIZ_SCORE' || d.targetValue <= 100, { message: 'Quiz score targets are percentages (max 100)', path: ['targetValue'] });

const dayInput = (d) => format(new Date(d), 'yyyy-MM-dd');
const toStart = (s) => startOfDay(new Date(`${s}T00:00:00`)).toISOString();
const toEnd = (s) => endOfDay(new Date(`${s}T00:00:00`)).toISOString();

function defaultsFor(goal) {
  const today = new Date();
  const type = goal?.type ?? 'WEEKLY';
  return {
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    type,
    metric: goal?.metric ?? 'STUDY_HOURS',
    targetValue: goal?.targetValue ?? '',
    currentValue: goal?.currentValue ?? '',
    unit: goal?.unit ?? '',
    startDate: dayInput(goal?.startDate ?? today),
    deadline: dayInput(goal?.deadline ?? addDays(today, PERIOD_DAYS[type] - 1)),
    subjectId: goal?.subjectId ? String(goal.subjectId) : null,
    examId: goal?.examId ? String(goal.examId) : null,
  };
}

function GoalFormDialog({ open, onOpenChange, goal, preset }) {
  const isEdit = Boolean(goal?.id);
  const { data: subjects = [] } = useSubjects({ enabled: open });
  const exams = useQuery({ queryKey: ['exams', 'upcoming'], queryFn: () => examsApi.list({ upcoming: 'true' }), enabled: open });
  const [formError, setFormError] = useState('');
  const { register, control, handleSubmit, reset, setError, setValue, getValues, formState } = useForm({ resolver: zodResolver(goalSchema) });
  const metric = useWatch({ control, name: 'metric' });
  const type = useWatch({ control, name: 'type' });
  const examId = useWatch({ control, name: 'examId' });
  const isCustom = metric === 'CUSTOM';

  useEffect(() => {
    if (!open) return;
    setFormError('');
    reset(defaultsFor(goal ?? preset));
  }, [open, goal, preset, reset]);

  // Changing the period moves the deadline (new goals only, so edits never shift silently).
  const onTypeChange = (t) => {
    setValue('type', t, { shouldValidate: true });
    if (!isEdit && t !== 'EXAM') {
      const start = getValues('startDate') || dayInput(new Date());
      setValue('deadline', dayInput(addDays(new Date(`${start}T00:00:00`), PERIOD_DAYS[t] - 1)), { shouldValidate: true });
    }
  };
  // Linking an exam sets the deadline to the exam day.
  useEffect(() => {
    if (!open || !examId) return;
    const exam = exams.data?.find((e) => String(e.id) === String(examId));
    if (exam && !isEdit) {
      setValue('deadline', dayInput(exam.examDate), { shouldValidate: true });
      if (exam.subjectId && !getValues('subjectId')) setValue('subjectId', String(exam.subjectId));
    }
  }, [examId, exams.data, open, isEdit, setValue, getValues]);

  const mutation = useApiMutation((body) => (isEdit ? goalsApi.update(goal.id, body) : goalsApi.create(body)), {
    success: isEdit ? 'Goal updated' : 'Goal created',
    error: false,
    invalidate: GOAL_KEYS,
    onSuccess: () => onOpenChange(false),
    onError: (err) => {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    },
  });

  const onSubmit = handleSubmit((v) => {
    setFormError('');
    const custom = v.metric === 'CUSTOM';
    mutation.mutate({
      title: v.title,
      description: v.description || null,
      type: v.type,
      metric: v.metric,
      targetValue: Number(v.targetValue),
      ...(custom ? { currentValue: v.currentValue === '' || v.currentValue == null ? 0 : Number(v.currentValue) } : {}),
      unit: custom ? v.unit || null : GOAL_METRICS.find((m) => m.value === v.metric)?.unit || null,
      startDate: toStart(v.startDate),
      deadline: toEnd(v.deadline),
      subjectId: SUBJECT_METRICS.includes(v.metric) && v.subjectId ? Number(v.subjectId) : null,
      examId: v.examId ? Number(v.examId) : null,
    });
  });

  const metricInfo = GOAL_METRICS.find((m) => m.value === metric);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit goal' : 'New goal'}</DialogTitle>
          <DialogDescription>Measured goals update automatically from your study logs, sessions, topics, quizzes and focus timers.</DialogDescription>
        </DialogHeader>
        {formError && (
          <Notice tone="danger" icon={AlertCircle}>
            {formError}
          </Notice>
        )}
        <form id="goal-form" noValidate onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <FormField label="Goal" htmlFor="g-title" error={formState.errors.title?.message} className="sm:col-span-2" required>
            <Input id="g-title" placeholder="e.g. Study 15 hours this week" {...register('title')} />
          </FormField>
          <FormField label="Period" htmlFor="g-type" error={formState.errors.type?.message}>
            <Controller name="type" control={control} render={({ field }) => <Select id="g-type" value={field.value} onValueChange={onTypeChange} options={GOAL_TYPES} />} />
          </FormField>
          <FormField label="Measure" htmlFor="g-metric" hint={metricInfo?.auto ? 'Tracked automatically' : 'You update progress yourself'}>
            <Controller name="metric" control={control} render={({ field }) => <Select id="g-metric" value={field.value} onValueChange={field.onChange} options={GOAL_METRICS.map((m) => ({ value: m.value, label: m.label }))} />} />
          </FormField>
          <FormField label={`Target${metricInfo?.unit ? ` (${metricInfo.unit})` : ''}`} htmlFor="g-target" error={formState.errors.targetValue?.message} required>
            <Input id="g-target" type="number" inputMode="decimal" min={0} step="any" {...register('targetValue')} />
          </FormField>
          {isCustom ? (
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Progress so far" htmlFor="g-current" error={formState.errors.currentValue?.message}>
                <Input id="g-current" type="number" min={0} step="any" {...register('currentValue')} />
              </FormField>
              <FormField label="Unit" htmlFor="g-unit">
                <Input id="g-unit" placeholder="e.g. chapters" maxLength={30} {...register('unit')} />
              </FormField>
            </div>
          ) : (
            <FormField label="Subject" htmlFor="g-subject" hint={SUBJECT_METRICS.includes(metric) ? 'Optional — count only this subject' : 'Focus sessions are counted across all subjects'}>
              <Controller
                name="subjectId"
                control={control}
                render={({ field }) => (
                  <Select id="g-subject" disabled={!SUBJECT_METRICS.includes(metric)} allowNone noneLabel="All subjects" value={field.value} onValueChange={field.onChange} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} />
                )}
              />
            </FormField>
          )}
          <FormField label="Start" htmlFor="g-start" error={formState.errors.startDate?.message}>
            <Input id="g-start" type="date" {...register('startDate')} />
          </FormField>
          <FormField label="Deadline" htmlFor="g-deadline" error={formState.errors.deadline?.message}>
            <Input id="g-deadline" type="date" {...register('deadline')} />
          </FormField>
          {(type === 'EXAM' || examId) && (
            <FormField label="Exam" htmlFor="g-exam" hint={exams.data?.length ? 'The deadline follows the exam date' : 'No upcoming exams — add one from Syllabus'} className="sm:col-span-2">
              <Controller
                name="examId"
                control={control}
                render={({ field }) => (
                  <Select id="g-exam" allowNone noneLabel="No exam" value={field.value} onValueChange={field.onChange} options={(exams.data ?? []).map((e) => ({ value: String(e.id), label: `${e.title} · ${formatDate(e.examDate, 'd MMM')}` }))} />
                )}
              />
            </FormField>
          )}
          <FormField label="Notes" htmlFor="g-desc" className="sm:col-span-2" hint="Optional — why this goal matters to you">
            <Textarea id="g-desc" rows={2} className="min-h-16" {...register('description')} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="goal-form" loading={mutation.isPending}>
            {isEdit ? 'Save changes' : 'Create goal'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── AI suggestions ─────────────────────────
function SuggestDialog({ open, onOpenChange, onCustomize }) {
  const [added, setAdded] = useState({});
  const suggest = useApiMutation(goalsApi.suggest, { error: 'Could not get suggestions' });
  const create = useApiMutation(({ body }) => goalsApi.create(body), {
    success: 'Goal added',
    invalidate: GOAL_KEYS,
    onSuccess: (_, vars) => setAdded((a) => ({ ...a, [vars.key]: true })),
  });

  useEffect(() => {
    if (open) {
      setAdded({});
      suggest.mutate();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = suggest.data;
  const b = data?.basedOn;
  const add = (s, i) => {
    const { subject, ...rest } = s;
    create.mutate({ key: i, body: { ...rest, description: rest.description || null } });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="text-violet size-5" /> Suggested goals
          </DialogTitle>
          <DialogDescription>Targets are a modest stretch beyond what you actually did in the last four weeks. Nothing is added until you choose.</DialogDescription>
        </DialogHeader>

        {suggest.isPending ? (
          <div className="space-y-3" aria-busy>
            {[0, 1, 2].map((i) => (
              <div key={i} className="bg-muted h-20 animate-pulse rounded-xl" />
            ))}
          </div>
        ) : suggest.isError ? (
          <ErrorState compact error={suggest.error} onRetry={() => suggest.mutate()} title="Could not get suggestions" />
        ) : data ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={data.source === 'ai' ? 'violet' : 'neutral'}>
                {data.source === 'ai' ? <Sparkles className="size-3" /> : <Wand2 className="size-3" />}
                {data.source === 'ai' ? 'AI suggestions' : 'Rule-based suggestions'}
              </Badge>
              {b && (
                <p className="text-caption">
                  Your last 4 weeks: {b.avgWeeklyStudyHours} h/week · {b.weeklyTopicsCompleted} topics/week
                  {b.averageQuizScore !== null ? ` · ${b.averageQuizScore}% avg quiz` : ''} · {b.weeklyFocusSessions} focus sessions/week
                </p>
              )}
            </div>
            {data.source !== 'ai' && (
              <Notice tone="info">The AI service was unavailable, so these were calculated from your recent activity with simple rules.</Notice>
            )}
            <ul className="space-y-2.5">
              {data.suggestions.map((s, i) => (
                <li key={i} className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{s.title}</p>
                    {s.description && <p className="text-muted-foreground mt-0.5 text-sm">{s.description}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge tone="outline">{labelOf(GOAL_TYPES, s.type)}</Badge>
                      <Badge tone="outline">
                        {fmtValue(s.targetValue)} {s.unit} · {labelOf(GOAL_METRICS, s.metric)}
                      </Badge>
                      <Badge tone="outline">Until {formatDate(s.deadline, 'd MMM')}</Badge>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button variant="ghost" size="sm" onClick={() => onCustomize(s)} disabled={added[i]}>
                      <Pencil /> Edit
                    </Button>
                    <Button size="sm" variant={added[i] ? 'soft' : 'default'} disabled={added[i] || (create.isPending && create.variables?.key === i)} loading={create.isPending && create.variables?.key === i} onClick={() => add(s, i)}>
                      {added[i] ? <Check /> : <Plus />} {added[i] ? 'Added' : 'Add'}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="ghost" onClick={() => suggest.mutate()} disabled={suggest.isPending}>
            <RotateCcw /> New suggestions
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── goal card ─────────────────────────
function GoalCard({ goal, onEdit, onDelete }) {
  const st = STATUS[goal.status] ?? STATUS.ACTIVE;
  const unit = unitFor(goal);
  const update = useApiMutation((body) => goalsApi.update(goal.id, body), { invalidate: GOAL_KEYS });
  const setStatus = (status, msg) => update.mutate({ status }, { onSuccess: () => toast.success(msg) });
  const step = goal.targetValue >= 20 ? 5 : 1;
  const bump = (delta) => update.mutate({ currentValue: Math.max(0, Math.round((goal.value + delta) * 10) / 10) });
  const barTone = goal.status === 'COMPLETED' ? 'bg-success' : goal.status === 'EXPIRED' ? 'bg-destructive/70' : goal.status === 'ARCHIVED' ? 'bg-muted-foreground/50' : 'bg-primary';

  return (
    <Card className={cn('flex flex-col gap-4 p-5', goal.status === 'ARCHIVED' && 'opacity-75')}>
      <div className="flex items-start gap-3">
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', goal.status === 'COMPLETED' ? 'bg-success/12 text-success-foreground' : 'bg-primary/10 text-primary')}>
          {goal.status === 'COMPLETED' ? <Trophy className="size-5" /> : <Flag className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="leading-snug font-semibold">{goal.title}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone={st.tone}>
              <st.icon className="size-3" /> {st.label}
            </Badge>
            <Badge tone="outline">{labelOf(GOAL_TYPES, goal.type)}</Badge>
            {goal.subject && <SubjectTag subject={goal.subject} />}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${goal.title}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-48">
            <DropdownMenuItem onSelect={() => onEdit(goal)}>
              <Pencil /> Edit
            </DropdownMenuItem>
            {goal.status === 'ACTIVE' && !goal.autoTracked && (
              <DropdownMenuItem onSelect={() => setStatus('COMPLETED', 'Goal marked as achieved')}>
                <CheckCircle2 /> Mark achieved
              </DropdownMenuItem>
            )}
            {goal.status === 'ARCHIVED' ? (
              <DropdownMenuItem onSelect={() => setStatus('ACTIVE', 'Goal restored')}>
                <ArchiveRestore /> Restore
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => setStatus('ARCHIVED', 'Goal archived')}>
                <Archive /> Archive
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => onDelete(goal)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {goal.description && <p className="text-muted-foreground line-clamp-2 text-sm">{goal.description}</p>}

      <div className="mt-auto space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="tabular text-sm">
            <span className="font-display text-xl font-bold">{fmtValue(goal.value)}</span>
            <span className="text-muted-foreground">
              {' '}
              / {fmtValue(goal.targetValue)} {unit}
            </span>
          </p>
          <span className="tabular text-sm font-semibold">{goal.progress}%</span>
        </div>
        <Progress value={goal.progress} indicatorClassName={barTone} label={`${goal.title} progress`} />
        <div className="flex items-center justify-between gap-2">
          <p className={cn('text-caption flex items-center gap-1', goal.status === 'ACTIVE' && goal.daysLeft <= 2 && 'text-warning-foreground font-medium')}>
            <Clock className="size-3.5" /> {dueText(goal)}
          </p>
          {goal.autoTracked ? (
            <span className="text-caption flex items-center gap-1">
              <TrendingUp className="size-3.5" /> Auto-tracked
            </span>
          ) : (
            goal.status === 'ACTIVE' && (
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon-sm" onClick={() => bump(-step)} disabled={update.isPending || goal.value <= 0} aria-label={`Decrease progress by ${step}`}>
                  <Minus />
                </Button>
                <Button variant="outline" size="icon-sm" onClick={() => bump(step)} disabled={update.isPending} aria-label={`Increase progress by ${step}`}>
                  <Plus />
                </Button>
              </div>
            )
          )}
        </div>
      </div>
    </Card>
  );
}

// ───────────────────────── page ─────────────────────────
const FILTERS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'COMPLETED', label: 'Achieved' },
  { value: 'EXPIRED', label: 'Missed' },
  { value: 'ARCHIVED', label: 'Archived' },
  { value: 'ALL', label: 'All' },
];

export default function Goals() {
  const goals = useQuery({ queryKey: ['goals'], queryFn: () => goalsApi.list() });
  const [filter, setFilter] = useState('ACTIVE');
  const [type, setType] = useState(null);
  const [form, setForm] = useState({ open: false, goal: null, preset: null });
  const [suggestOpen, setSuggestOpen] = useState(false);
  const { ask, props: confirmProps } = useConfirm();
  const remove = useApiMutation((id) => goalsApi.remove(id), { success: 'Goal deleted', invalidate: GOAL_KEYS });

  const all = useMemo(() => goals.data ?? [], [goals.data]);
  const counts = useMemo(() => {
    const c = { ACTIVE: 0, COMPLETED: 0, EXPIRED: 0, ARCHIVED: 0 };
    all.forEach((g) => (c[g.status] = (c[g.status] ?? 0) + 1));
    return c;
  }, [all]);
  const shown = all.filter((g) => (filter === 'ALL' || g.status === filter) && (!type || g.type === type));
  const finished = counts.COMPLETED + counts.EXPIRED;
  const rate = finished ? Math.round((counts.COMPLETED / finished) * 100) : null;
  const dueSoon = all.filter((g) => g.status === 'ACTIVE' && g.daysLeft <= 2).length;

  const onDelete = (goal) =>
    ask({
      title: `Delete “${goal.title}”?`,
      description: 'The goal and its progress history are removed. Your study logs, sessions and quiz results are not affected.',
      confirmLabel: 'Delete goal',
      onConfirm: () => remove.mutateAsync(goal.id),
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goals"
        description="Set measurable targets — progress is calculated from your real activity."
        icon={GoalIcon}
        actions={
          <>
            <Button variant="outline" onClick={() => setSuggestOpen(true)}>
              <Sparkles /> Suggest goals
            </Button>
            <Button onClick={() => setForm({ open: true, goal: null, preset: null })}>
              <Plus /> New goal
            </Button>
          </>
        }
      />

      {goals.isLoading ? (
        <GridSkeleton count={6} itemClassName="h-52" />
      ) : goals.isError ? (
        <ErrorState error={goals.error} onRetry={goals.refetch} title="Could not load your goals" />
      ) : !all.length ? (
        <EmptyState
          icon={Target}
          title="No goals yet"
          description="Goals keep you accountable. Start with a weekly study-hours target, or let StudyMate suggest a few based on your recent activity."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => setSuggestOpen(true)}>
                <Sparkles /> Suggest goals
              </Button>
              <Button onClick={() => setForm({ open: true, goal: null, preset: null })}>
                <Plus /> New goal
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Active goals" value={counts.ACTIVE} hint={dueSoon ? `${dueSoon} due within 2 days` : 'Nothing due in the next 2 days'} icon={Target} accent="primary" />
            <StatCard label="Achieved" value={counts.COMPLETED} icon={Trophy} accent="success" />
            <StatCard label="Missed deadline" value={counts.EXPIRED} icon={Clock} accent="danger" />
            <StatCard label="Achievement rate" value={rate ?? '—'} unit={rate !== null ? '%' : undefined} hint={rate !== null ? `${counts.COMPLETED} of ${finished} finished goals` : 'Shown once a goal finishes'} icon={TrendingUp} accent="violet" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              aria-label="Filter goals by status"
              value={filter}
              onChange={setFilter}
              options={FILTERS.map((f) => ({ value: f.value, label: f.value === 'ALL' ? `All (${all.length})` : `${f.label} (${counts[f.value] ?? 0})` }))}
            />
            <Select aria-label="Filter by period" className="w-44" value={type} onValueChange={setType} allowNone noneLabel="All periods" placeholder="All periods" options={GOAL_TYPES} />
          </div>

          {shown.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((g) => (
                <GoalCard key={g.id} goal={g} onEdit={(goal) => setForm({ open: true, goal, preset: null })} onDelete={onDelete} />
              ))}
            </div>
          ) : (
            <EmptyState compact icon={Target} title="No goals match this filter" description="Try another status or period." />
          )}
        </>
      )}

      <GoalFormDialog open={form.open} onOpenChange={(open) => setForm((f) => ({ ...f, open }))} goal={form.goal} preset={form.preset} />
      <SuggestDialog
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        onCustomize={(s) => {
          setSuggestOpen(false);
          setForm({ open: true, goal: null, preset: { ...s, targetValue: s.targetValue } });
        }}
      />
      <ConfirmDialog {...confirmProps} />
    </div>
  );
}
