import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { AlertCircle, BookOpen, CalendarRange, Info, Settings2, Sparkles, Wand2 } from 'lucide-react';
import { plannerApi, examsApi } from '@/services';
import { getErrorMessage, getErrorDetails } from '@/services/api';
import { useApiMutation, useSubjects } from '@/hooks';
import { useAuth } from '@/context/AuthContext';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, FormField, Label } from '@/components/ui/input';
import { Checkbox, Switch } from '@/components/ui/controls';
import { Notice, EmptyState, ListSkeleton } from '@/components/common/states';
import { LevelBadge, useSubjectColor } from '@/components/common/display';
import { WEEKDAYS } from '@/utils/constants';

const iso = (d) => format(d, 'yyyy-MM-dd');

export function GenerateForm({ hasActive, onGenerated }) {
  const { user } = useAuth();
  const prefs = user?.preferences;
  const subjects = useSubjects();
  const exams = useQuery({ queryKey: ['exams', 'upcoming'], queryFn: () => examsApi.list({ upcoming: 'true' }) });
  const colorOf = useSubjectColor();
  const today = new Date();
  const [form, setForm] = useState({ title: '', startDate: iso(today), endDate: iso(addDays(today, 13)), useAI: true, includeRevision: true, includePractice: true, includeBreaks: true, replaceActivePlan: true });
  const [selected, setSelected] = useState(null); // Set of subject ids; null = all
  const [error, setError] = useState('');
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const lastExam = useMemo(() => {
    const list = exams.data ?? [];
    return list.length ? list[list.length - 1] : null;
  }, [exams.data]);

  useEffect(() => {
    if (subjects.data && selected === null) setSelected(new Set(subjects.data.filter((s) => s.progress < 100).map((s) => s.id)));
  }, [subjects.data, selected]);

  const generate = useApiMutation((body) => plannerApi.generate(body), {
    error: false,
    invalidate: ['planner'],
    success: 'Draft plan generated — review it before approving.',
    onSuccess: ({ data }) => onGenerated(data),
    onError: (err) => {
      const d = getErrorDetails(err);
      setError(d?.length ? d.map((x) => x.message).join(' · ') : getErrorMessage(err));
    },
  });

  const submit = (e) => {
    e.preventDefault();
    setError('');
    if (form.endDate < form.startDate) return setError('End date must be on or after the start date.');
    if (!selected?.size) return setError('Choose at least one subject to plan.');
    generate.mutate({ ...form, title: form.title.trim() || undefined, subjectIds: [...selected] });
  };

  const days = Math.round((new Date(form.endDate) - new Date(form.startDate)) / 86_400_000) + 1;

  if (subjects.isPending) return <ListSkeleton count={4} />;
  if (subjects.isSuccess && subjects.data.length === 0)
    return (
      <Card>
        <EmptyState
          icon={BookOpen}
          title="Add subjects first"
          description="The planner schedules your chapters and topics, so it needs at least one subject."
          action={
            <Button asChild>
              <Link to="/subjects">Add subjects</Link>
            </Button>
          }
        />
      </Card>
    );

  return (
    <form onSubmit={submit} className="grid gap-5 lg:grid-cols-3" noValidate>
      <div className="space-y-5 lg:col-span-2">
        <Card>
          <CardHeaderRow icon={CalendarRange} title="Planning period" description={`${days > 0 ? days : 0} day${days === 1 ? '' : 's'} · plans can cover up to 120 days`} />
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField label="Plan name (optional)" htmlFor="pt" className="sm:col-span-2">
              <Input id="pt" value={form.title} onChange={(e) => set('title')(e.target.value)} placeholder="e.g. Midterm sprint" maxLength={191} />
            </FormField>
            <FormField label="Start date" htmlFor="psd">
              <Input id="psd" type="date" min={iso(today)} value={form.startDate} onChange={(e) => set('startDate')(e.target.value)} />
            </FormField>
            <FormField label="End date" htmlFor="ped">
              <Input id="ped" type="date" min={form.startDate} max={iso(addDays(new Date(form.startDate), 120))} value={form.endDate} onChange={(e) => set('endDate')(e.target.value)} />
            </FormField>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              {[7, 14, 30].map((n) => (
                <Button key={n} type="button" size="sm" variant="outline" onClick={() => setForm((f) => ({ ...f, endDate: iso(addDays(new Date(f.startDate), n - 1)) }))}>
                  {n} days
                </Button>
              ))}
              {lastExam && (
                <Button type="button" size="sm" variant="soft" onClick={() => setForm((f) => ({ ...f, endDate: iso(new Date(lastExam.examDate)) }))}>
                  Until {lastExam.title} ({format(new Date(lastExam.examDate), 'd MMM')})
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeaderRow
            icon={BookOpen}
            title="Subjects to include"
            description="Completed subjects are unticked by default."
            actions={
              <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(selected?.size === subjects.data.length ? new Set() : new Set(subjects.data.map((s) => s.id)))}>
                {selected?.size === subjects.data?.length ? 'Clear all' : 'Select all'}
              </Button>
            }
          />
          <CardContent>
            <ul className="grid gap-2 sm:grid-cols-2">
              {subjects.data.map((s) => {
                const on = selected?.has(s.id) ?? false;
                return (
                  <li key={s.id}>
                    <label className="hover:bg-muted/50 has-[:checked]:border-primary/40 flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors">
                      <Checkbox
                        checked={on}
                        onCheckedChange={(v) =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            v ? next.add(s.id) : next.delete(s.id);
                            return next;
                          })
                        }
                      />
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(s.color) }} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{s.name}</span>
                        <span className="text-muted-foreground text-xs">
                          {s.progress}% done · {s.totalTopics - s.completedTopics} topics left
                        </span>
                      </span>
                      <LevelBadge value={s.priority} />
                    </label>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-5">
        <Card>
          <CardHeaderRow icon={Settings2} title="Options" />
          <CardContent className="space-y-4">
            {[
              ['useAI', 'AI priority analysis', 'AI reviews your progress and exams to weight subjects. Scheduling itself is always rule-based and conflict-free.'],
              ['includeRevision', 'Spaced revision', 'Short reviews 1 and 4 days after learning.'],
              ['includePractice', 'Practice tests', 'A practice session after each chapter, plus mock tests before exams.'],
              ['includeBreaks', 'Breaks between sessions', `Uses your ${prefs?.breakDuration ?? 10}-minute break setting.`],
              ...(hasActive ? [['replaceActivePlan', 'Replace my current plan', 'When approved, unstarted future sessions of the current plan are removed. Completed history is kept.']] : []),
            ].map(([key, label, hint]) => (
              <div key={key} className="flex items-start justify-between gap-3">
                <div>
                  <Label htmlFor={`o-${key}`}>{label}</Label>
                  <p className="text-caption mt-0.5">{hint}</p>
                </div>
                <Switch id={`o-${key}`} checked={form[key]} onCheckedChange={set(key)} />
              </div>
            ))}
          </CardContent>
        </Card>

        {prefs && (
          <Card className="p-5 text-sm">
            <p className="font-semibold">Your availability</p>
            <ul className="text-muted-foreground mt-2 space-y-1">
              <li>
                {prefs.studyWindowStart}–{prefs.studyWindowEnd}, up to {prefs.dailyStudyHours} h/day
              </li>
              <li>{(prefs.studyDays ?? []).map((d) => WEEKDAYS.find((w) => w.value === d)?.short).join(', ')}</li>
              <li>{prefs.sessionDuration}-minute sessions</li>
            </ul>
            <Link to="/settings?tab=study" className="text-primary mt-2 inline-block text-xs font-semibold hover:underline">
              Change study preferences
            </Link>
          </Card>
        )}

        {error && (
          <Notice tone="danger" icon={AlertCircle}>
            {error}
          </Notice>
        )}
        {generate.isPending && (
          <Notice tone="info" icon={Info}>
            {form.useAI ? 'Analysing your progress with AI and building a conflict-free timetable…' : 'Building a conflict-free timetable…'}
          </Notice>
        )}
        <Button type="submit" variant="gradient" size="lg" className="w-full" loading={generate.isPending}>
          {!generate.isPending && (form.useAI ? <Sparkles /> : <Wand2 />)} Generate draft plan
        </Button>
        <p className="text-caption text-center">Nothing changes in your calendar until you approve the draft.</p>
      </div>
    </form>
  );
}
