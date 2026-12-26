import { startTransition, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm, useFieldArray, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, BookOpen, CalendarClock, Check, GraduationCap, Plus, Sparkles, Target, Trash2, UserRound, LogOut, AlertCircle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { userApi } from '@/services';
import { getErrorMessage, getErrorDetails } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea, FormField, NativeSelect } from '@/components/ui/input';
import { Select, Slider } from '@/components/ui/controls';
import { Logo } from '@/components/layout/Logo';
import { ThemeToggle } from '@/components/layout/Topbar';
import { Notice } from '@/components/common/states';
import { EDUCATION_LEVELS, STUDY_TIMES, STUDY_WINDOWS, WEEKDAYS, DIFFICULTIES, PRIORITIES } from '@/utils/constants';
import { SUBJECT_PALETTE } from '@/utils/colors';
import { useDocumentTitle } from '@/hooks';
import { cn } from '@/utils/cn';

const WINDOWS = STUDY_WINDOWS;
const toMin = (t) => {
  const [h, m] = (t || '0:0').split(':').map(Number);
  return h * 60 + m;
};
const SUGGESTED = ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'English', 'History', 'Economics'];

const schema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your name'),
    educationLevel: z.string().min(1, 'Choose your education level'),
    institution: z.string().max(191).optional(),
    course: z.string().max(120).optional(),
    academicYear: z.string().max(50).optional(),
    preferredStudyTime: z.string().min(1, 'Pick when you study best'),
    studyWindowStart: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm'),
    studyWindowEnd: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm'),
    dailyStudyHours: z.number().min(0.5).max(16),
    studyDays: z.array(z.number()).min(1, 'Pick at least one study day'),
    sessionDuration: z.coerce.number().int().min(15, 'At least 15 minutes').max(180, 'At most 180 minutes'),
    breakDuration: z.coerce.number().int().min(0).max(60, 'At most 60 minutes'),
    subjects: z
      .array(
        z.object({
          name: z.string().trim().min(1, 'Name the subject').max(120),
          difficulty: z.string(),
          priority: z.string(),
          chapters: z.string().max(8000).optional(),
        })
      )
      .max(30),
    exams: z.array(z.object({ title: z.string().trim().min(1, 'Name the exam').max(191), subjectName: z.string().optional(), examDate: z.string().min(1, 'Pick a date') })).max(30),
    dailyGoalMinutes: z.coerce.number().int().min(10).max(960),
    weeklyGoalHours: z.coerce.number().min(1).max(112),
    examGoals: z.string().max(2000).optional(),
  })
  .refine((d) => toMin(d.studyWindowEnd) - toMin(d.studyWindowStart) >= 30, { path: ['studyWindowEnd'], message: 'The window must end at least 30 minutes after it starts' })
  .superRefine((d, ctx) => {
    const seen = new Set();
    d.subjects.forEach((s, i) => {
      const k = s.name.trim().toLowerCase();
      if (k && seen.has(k)) ctx.addIssue({ code: 'custom', path: ['subjects', i, 'name'], message: 'You already added this subject' });
      seen.add(k);
    });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    d.exams.forEach((e, i) => {
      if (e.examDate && new Date(`${e.examDate}T00:00`) < today) ctx.addIssue({ code: 'custom', path: ['exams', i, 'examDate'], message: 'Exam date is in the past' });
    });
  });

const STEPS = [
  { key: 'profile', title: 'About you', icon: UserRound, fields: ['fullName', 'educationLevel', 'institution', 'course', 'academicYear'] },
  { key: 'study', title: 'Study habits', icon: CalendarClock, fields: ['preferredStudyTime', 'studyWindowStart', 'studyWindowEnd', 'dailyStudyHours', 'studyDays', 'sessionDuration', 'breakDuration'] },
  { key: 'subjects', title: 'Subjects', icon: BookOpen, fields: ['subjects'] },
  { key: 'exams', title: 'Exams', icon: GraduationCap, fields: ['exams'] },
  { key: 'goals', title: 'Goals', icon: Target, fields: ['dailyGoalMinutes', 'weeklyGoalHours', 'examGoals'] },
];

export default function Onboarding() {
  useDocumentTitle('Set up your account');
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [submitError, setSubmitError] = useState('');
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', []);

  const form = useForm({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      fullName: user?.fullName ?? '',
      educationLevel: user?.educationLevel ?? '',
      institution: user?.institution ?? '',
      course: user?.course ?? '',
      academicYear: user?.academicYear ?? '',
      preferredStudyTime: 'EVENING',
      studyWindowStart: '17:00',
      studyWindowEnd: '21:00',
      dailyStudyHours: 3,
      studyDays: [1, 2, 3, 4, 5, 6],
      sessionDuration: 50,
      breakDuration: 10,
      subjects: [],
      exams: [],
      dailyGoalMinutes: 180,
      weeklyGoalHours: 18,
      examGoals: '',
    },
  });
  const { register, control, handleSubmit, trigger, setValue, formState } = form;
  const { errors, isSubmitting } = formState;
  const subjects = useFieldArray({ control, name: 'subjects' });
  const exams = useFieldArray({ control, name: 'exams' });
  const watched = useWatch({ control });

  const next = async () => {
    const valid = await trigger(STEPS[step].fields, { shouldFocus: true });
    if (valid) setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const onSubmit = async (v) => {
    setSubmitError('');
    const payload = {
      profile: { fullName: v.fullName, educationLevel: v.educationLevel, institution: v.institution, course: v.course, academicYear: v.academicYear },
      preferences: {
        preferredStudyTime: v.preferredStudyTime,
        studyWindowStart: v.studyWindowStart,
        studyWindowEnd: v.studyWindowEnd,
        dailyStudyHours: v.dailyStudyHours,
        studyDays: v.studyDays,
        sessionDuration: v.sessionDuration,
        breakDuration: v.breakDuration,
        dailyGoalMinutes: v.dailyGoalMinutes,
        weeklyGoalHours: v.weeklyGoalHours,
        examGoals: v.examGoals,
        timeZone,
      },
      subjects: v.subjects.map((s, i) => ({
        name: s.name.trim(),
        difficulty: s.difficulty,
        priority: s.priority,
        color: SUBJECT_PALETTE[i % SUBJECT_PALETTE.length].light,
        chapters: (s.chapters || '')
          .split(/\n|,/)
          .map((c) => c.trim())
          .filter(Boolean)
          .slice(0, 100)
          .map((title) => ({ title: title.slice(0, 191) })),
      })),
      // Exams are stored as an instant: 09:00 local time on the chosen day.
      exams: v.exams.map((e) => ({ title: e.title.trim(), subjectName: e.subjectName || null, examDate: new Date(`${e.examDate}T09:00`).toISOString() })),
    };
    try {
      const { user: updated } = await userApi.completeOnboarding(payload);
      toast.success('You’re all set! Generate your first study plan next.');
      // One transition for both updates: otherwise the router (which navigates in a transition)
      // renders after the user update and the onboarding guard redirects to /dashboard first.
      startTransition(() => {
        setUser(updated);
        navigate(payload.subjects.length ? '/planner' : '/dashboard', { replace: true });
      });
    } catch (err) {
      const details = getErrorDetails(err);
      setSubmitError(details?.length ? `${getErrorMessage(err)}` : getErrorMessage(err));
    }
  };

  // If final validation fails, jump back to the first step that has an error.
  const onInvalid = (errs) => {
    const idx = STEPS.findIndex((st) => st.fields.some((k) => errs[k]));
    if (idx >= 0) setStep(idx);
  };

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <div className="bg-background min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Logo />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button variant="ghost" size="sm" onClick={() => logout().then(() => navigate('/login'))}>
            <LogOut /> Sign out
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-5 pb-16">
        <div className="mb-8 text-center">
          <p className="text-primary inline-flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="size-4" /> Step {step + 1} of {STEPS.length}
          </p>
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight">{['Let’s get to know you', 'How do you like to study?', 'What are you studying?', 'Any exams coming up?', 'Set your targets'][step]}</h1>
          <p className="text-muted-foreground mx-auto mt-2 max-w-lg text-sm">
            {
              [
                'This personalises explanations and your dashboard.',
                'Your planner only schedules sessions inside these hours and days.',
                'Add subjects and optional chapters — you can import a full syllabus with AI later.',
                'Exams let the planner prioritise and reserve final revision time.',
                'Goals keep you on track. You can change everything later in Settings.',
              ][step]
            }
          </p>
        </div>

        <ol className="mb-8 flex items-center gap-2" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => i < step && setStep(i)}
                disabled={i > step}
                aria-current={i === step ? 'step' : undefined}
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold transition-colors',
                  i < step && 'border-primary bg-primary cursor-pointer text-white',
                  i === step && 'border-primary text-primary bg-primary/10',
                  i > step && 'text-muted-foreground border-border'
                )}
                aria-label={`${s.title}${i < step ? ' (done)' : ''}`}
              >
                {i < step ? <Check className="size-4" /> : <s.icon className="size-4" />}
              </button>
              <span className={cn('hidden text-xs font-medium sm:block', i === step ? 'text-foreground' : 'text-muted-foreground')}>{s.title}</span>
              {i < STEPS.length - 1 && <span className={cn('h-0.5 flex-1 rounded-full', i < step ? 'bg-primary' : 'bg-border')} />}
            </li>
          ))}
        </ol>

        <form onSubmit={isLast ? handleSubmit(onSubmit, onInvalid) : (e) => { e.preventDefault(); next(); }} noValidate>
          <Card className="p-6 sm:p-8">
            {current.key === 'profile' && (
              <div className="grid gap-5 sm:grid-cols-2">
                <FormField label="Full name" htmlFor="fullName" error={errors.fullName?.message} required className="sm:col-span-2">
                  <Input id="fullName" {...register('fullName')} aria-invalid={!!errors.fullName} />
                </FormField>
                <FormField label="Education level" htmlFor="educationLevel" error={errors.educationLevel?.message} required>
                  <Controller name="educationLevel" control={control} render={({ field }) => <Select id="educationLevel" value={field.value} onValueChange={field.onChange} options={EDUCATION_LEVELS} />} />
                </FormField>
                <FormField label="Academic year" htmlFor="academicYear" hint="e.g. 2nd year, Grade 12">
                  <Input id="academicYear" {...register('academicYear')} />
                </FormField>
                <FormField label="Institution" htmlFor="institution">
                  <Input id="institution" placeholder="School, college or university" {...register('institution')} />
                </FormField>
                <FormField label="Course / programme" htmlFor="course">
                  <Input id="course" placeholder="e.g. B.Tech Computer Science" {...register('course')} />
                </FormField>
              </div>
            )}

            {current.key === 'study' && (
              <div className="space-y-6">
                <FormField label="When do you study best?" error={errors.preferredStudyTime?.message}>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup">
                    {STUDY_TIMES.map((t) => {
                      const active = watched.preferredStudyTime === t.value;
                      return (
                        <button
                          key={t.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            setValue('preferredStudyTime', t.value, { shouldValidate: true });
                            setValue('studyWindowStart', WINDOWS[t.value][0], { shouldValidate: true });
                            setValue('studyWindowEnd', WINDOWS[t.value][1], { shouldValidate: true });
                          }}
                          className={cn('cursor-pointer rounded-xl border p-3 text-left transition-all', active ? 'border-primary bg-primary/6 ring-primary/20 ring-2' : 'hover:border-primary/40')}
                        >
                          <span className="block text-sm font-semibold">{t.label}</span>
                          <span className="text-muted-foreground text-xs">{t.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </FormField>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField label="Study window starts" htmlFor="ws" error={errors.studyWindowStart?.message}>
                    <Input id="ws" type="time" {...register('studyWindowStart')} />
                  </FormField>
                  <FormField label="Study window ends" htmlFor="we" error={errors.studyWindowEnd?.message}>
                    <Input id="we" type="time" {...register('studyWindowEnd')} />
                  </FormField>
                </div>
                <FormField label={`Daily study time: ${watched.dailyStudyHours} h`} hint="The planner never schedules more than this per day.">
                  <Controller name="dailyStudyHours" control={control} render={({ field }) => <Slider min={0.5} max={10} step={0.5} value={[field.value]} onValueChange={([v]) => field.onChange(v)} aria-label="Daily study hours" />} />
                </FormField>
                <FormField label="Study days" error={errors.studyDays?.message}>
                  <Controller
                    name="studyDays"
                    control={control}
                    render={({ field }) => (
                      <div className="flex flex-wrap gap-2">
                        {WEEKDAYS.map((d) => {
                          const on = field.value.includes(d.value);
                          return (
                            <button
                              key={d.value}
                              type="button"
                              aria-pressed={on}
                              onClick={() => field.onChange(on ? field.value.filter((x) => x !== d.value) : [...field.value, d.value].sort())}
                              className={cn('h-10 w-14 cursor-pointer rounded-xl border text-sm font-medium transition-colors', on ? 'bg-primary border-primary text-white' : 'hover:bg-muted')}
                            >
                              {d.short}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  />
                </FormField>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField label="Session length (minutes)" htmlFor="sd" error={errors.sessionDuration?.message} hint="Typical: 25–60">
                    <Input id="sd" type="number" min={15} max={180} {...register('sessionDuration')} />
                  </FormField>
                  <FormField label="Break between sessions (minutes)" htmlFor="bd" error={errors.breakDuration?.message}>
                    <Input id="bd" type="number" min={0} max={60} {...register('breakDuration')} />
                  </FormField>
                </div>
              </div>
            )}

            {current.key === 'subjects' && (
              <div className="space-y-4">
                {subjects.fields.length === 0 && <p className="text-muted-foreground text-sm">Quick add a subject below, or add your own. You can skip this and add subjects later.</p>}
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED.filter((n) => !watched.subjects?.some((s) => s.name?.toLowerCase() === n.toLowerCase())).map((n) => (
                    <button key={n} type="button" onClick={() => subjects.append({ name: n, difficulty: 'MEDIUM', priority: 'MEDIUM', chapters: '' })} className="hover:border-primary hover:text-primary inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors">
                      <Plus className="size-3.5" /> {n}
                    </button>
                  ))}
                </div>
                {subjects.fields.map((f, i) => (
                  <div key={f.id} className="bg-muted/30 rounded-xl border p-4">
                    <div className="flex items-start gap-3">
                      <span className="mt-3 size-3 shrink-0 rounded-full" style={{ background: SUBJECT_PALETTE[i % SUBJECT_PALETTE.length].light }} aria-hidden />
                      <div className="grid flex-1 gap-3 sm:grid-cols-[1fr_140px_140px]">
                        <FormField label="Subject" htmlFor={`s-${i}`} error={errors.subjects?.[i]?.name?.message}>
                          <Input id={`s-${i}`} {...register(`subjects.${i}.name`)} aria-invalid={!!errors.subjects?.[i]?.name} />
                        </FormField>
                        <FormField label="Difficulty" htmlFor={`sd-${i}`}>
                          <NativeSelect id={`sd-${i}`} {...register(`subjects.${i}.difficulty`)}>
                            {DIFFICULTIES.map((d) => (
                              <option key={d.value} value={d.value}>
                                {d.label}
                              </option>
                            ))}
                          </NativeSelect>
                        </FormField>
                        <FormField label="Priority" htmlFor={`sp-${i}`}>
                          <NativeSelect id={`sp-${i}`} {...register(`subjects.${i}.priority`)}>
                            {PRIORITIES.map((d) => (
                              <option key={d.value} value={d.value}>
                                {d.label}
                              </option>
                            ))}
                          </NativeSelect>
                        </FormField>
                        <FormField label="Chapters (optional)" htmlFor={`sc-${i}`} hint="One per line or comma-separated" className="sm:col-span-3">
                          <Textarea id={`sc-${i}`} rows={2} className="min-h-16" placeholder="e.g. Algebra, Calculus, Probability" {...register(`subjects.${i}.chapters`)} />
                        </FormField>
                      </div>
                      <Button type="button" variant="ghost" size="icon-sm" className="mt-6" onClick={() => subjects.remove(i)} aria-label={`Remove subject ${i + 1}`}>
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))}
                <Button type="button" variant="outline" onClick={() => subjects.append({ name: '', difficulty: 'MEDIUM', priority: 'MEDIUM', chapters: '' })} disabled={subjects.fields.length >= 30}>
                  <Plus /> Add a subject
                </Button>
              </div>
            )}

            {current.key === 'exams' && (
              <div className="space-y-4">
                {exams.fields.length === 0 && <p className="text-muted-foreground text-sm">No exams yet? That’s fine — skip this step and add them any time from the Syllabus page.</p>}
                {exams.fields.map((f, i) => (
                  <div key={f.id} className="bg-muted/30 grid items-start gap-3 rounded-xl border p-4 sm:grid-cols-[1fr_180px_160px_auto]">
                    <FormField label="Exam" htmlFor={`e-${i}`} error={errors.exams?.[i]?.title?.message}>
                      <Input id={`e-${i}`} placeholder="e.g. Midterm" {...register(`exams.${i}.title`)} />
                    </FormField>
                    <FormField label="Subject" htmlFor={`es-${i}`}>
                      <NativeSelect id={`es-${i}`} {...register(`exams.${i}.subjectName`)}>
                        <option value="">General</option>
                        {(watched.subjects ?? [])
                          .filter((s) => s.name?.trim())
                          .map((s) => (
                            <option key={s.name} value={s.name.trim()}>
                              {s.name}
                            </option>
                          ))}
                      </NativeSelect>
                    </FormField>
                    <FormField label="Date" htmlFor={`ed-${i}`} error={errors.exams?.[i]?.examDate?.message}>
                      <Input id={`ed-${i}`} type="date" {...register(`exams.${i}.examDate`)} />
                    </FormField>
                    <Button type="button" variant="ghost" size="icon-sm" className="mt-7" onClick={() => exams.remove(i)} aria-label={`Remove exam ${i + 1}`}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" onClick={() => exams.append({ title: '', subjectName: '', examDate: '' })} disabled={exams.fields.length >= 30}>
                  <Plus /> Add an exam
                </Button>
              </div>
            )}

            {current.key === 'goals' && (
              <div className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField label="Daily goal (minutes)" htmlFor="dg" error={errors.dailyGoalMinutes?.message}>
                    <Input id="dg" type="number" min={10} max={960} {...register('dailyGoalMinutes')} />
                  </FormField>
                  <FormField label="Weekly goal (hours)" htmlFor="wg" error={errors.weeklyGoalHours?.message}>
                    <Input id="wg" type="number" min={1} max={112} step={0.5} {...register('weeklyGoalHours')} />
                  </FormField>
                </div>
                <FormField label="What are you working towards?" htmlFor="eg" hint="Optional — e.g. “Score 90%+ in finals” or “Clear JEE Main”. The AI uses this for advice.">
                  <Textarea id="eg" {...register('examGoals')} />
                </FormField>
                <div className="bg-muted/40 rounded-xl border p-4 text-sm">
                  <p className="font-semibold">Summary</p>
                  <ul className="text-muted-foreground mt-2 grid gap-1 sm:grid-cols-2">
                    <li>
                      Study window: {watched.studyWindowStart}–{watched.studyWindowEnd}
                    </li>
                    <li>Up to {watched.dailyStudyHours} h per day</li>
                    <li>
                      {watched.studyDays?.length} study day{watched.studyDays?.length === 1 ? '' : 's'} a week
                    </li>
                    <li>
                      {watched.subjects?.length || 0} subject(s), {watched.exams?.length || 0} exam(s)
                    </li>
                    <li className="sm:col-span-2">Time zone: {timeZone}</li>
                  </ul>
                </div>
                {submitError && (
                  <Notice tone="danger" icon={AlertCircle}>
                    {submitError}
                  </Notice>
                )}
              </div>
            )}
          </Card>

          <div className="mt-6 flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0 || isSubmitting}>
              <ArrowLeft /> Back
            </Button>
            {isLast ? (
              // Distinct keys: React must not reuse the Continue button's DOM node as the submit button,
              // or the click that advances to this step would also submit the form.
              <Button key="finish" type="submit" variant="gradient" size="lg" loading={isSubmitting}>
                {!isSubmitting && <Check />} Finish setup
              </Button>
            ) : (
              <Button key="next" type="button" size="lg" onClick={next}>
                {(current.key === 'subjects' && subjects.fields.length === 0) || (current.key === 'exams' && exams.fields.length === 0) ? 'Skip for now' : 'Continue'} <ArrowRight />
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
