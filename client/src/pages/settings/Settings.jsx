import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertCircle, AlertTriangle, Bell, CalendarClock, Check, Globe, KeyRound, LogOut, Mail, Monitor, Moon, Palette, Settings as SettingsIcon, ShieldCheck, Sun, Timer, Trash2, UserRound, Target,
} from 'lucide-react';
import { userApi, systemApi } from '@/services';
import { applyServerErrors, getErrorMessage } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useApiMutation, useThemePreference } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea, FormField } from '@/components/ui/input';
import { Avatar, Select, Slider, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader, Notice } from '@/components/common/states';
import { PasswordInput, PasswordStrength } from '@/components/common/PasswordInput';
import { EDUCATION_LEVELS, NOTIFICATION_TYPES, STUDY_TIMES, STUDY_WINDOWS, WEEKDAYS } from '@/utils/constants';
import { formatDate, formatMinutes, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const TABS = [
  { value: 'profile', label: 'Profile', icon: UserRound },
  { value: 'study', label: 'Study preferences', icon: CalendarClock },
  { value: 'notifications', label: 'Notifications', icon: Bell },
  { value: 'appearance', label: 'Appearance', icon: Palette },
  { value: 'security', label: 'Security', icon: ShieldCheck },
  { value: 'account', label: 'Account', icon: AlertTriangle },
];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t) => {
  const [h, m] = (t || '0:0').split(':').map(Number);
  return h * 60 + m;
};

/** Footer shared by the settings forms: Save stays disabled until something changes. */
function FormActions({ dirty, pending, onReset, label = 'Save changes' }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
      {dirty && <span className="text-caption mr-auto">You have unsaved changes</span>}
      <Button variant="ghost" type="button" onClick={onReset} disabled={!dirty || pending}>
        Discard
      </Button>
      <Button type="submit" loading={pending} disabled={!dirty}>
        {label}
      </Button>
    </div>
  );
}

function FormError({ message }) {
  if (!message) return null;
  return (
    <Notice tone="danger" icon={AlertCircle}>
      {message}
    </Notice>
  );
}

// ───────────────────────── profile ─────────────────────────
const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  educationLevel: z.string().min(1, 'Choose your education level'),
  institution: z.string().max(191).optional(),
  academicYear: z.string().max(50).optional(),
  course: z.string().max(120).optional(),
});

function ProfileTab({ user, setUser }) {
  const [formError, setFormError] = useState('');
  const defaults = useMemo(
    () => ({ fullName: user.fullName ?? '', educationLevel: user.educationLevel ?? '', institution: user.institution ?? '', academicYear: user.academicYear ?? '', course: user.course ?? '' }),
    [user]
  );
  const { register, control, handleSubmit, reset, setError, formState } = useForm({ resolver: zodResolver(profileSchema), defaultValues: defaults });
  useEffect(() => reset(defaults), [defaults, reset]);
  const save = useApiMutation(userApi.updateProfile, {
    success: 'Profile updated',
    error: false,
    onSuccess: ({ user: u }) => setUser(u),
    onError: (err) => {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    },
  });
  const e = formState.errors;

  return (
    <Card>
      <CardHeaderRow title="Profile" description="How StudyMate addresses you and tailors explanations to your level." icon={UserRound} />
      <CardContent>
        <form
          noValidate
          className="space-y-5"
          onSubmit={handleSubmit((v) => {
            setFormError('');
            save.mutate({ fullName: v.fullName, educationLevel: v.educationLevel, institution: v.institution || null, academicYear: v.academicYear || null, course: v.course || null });
          })}
        >
          <FormError message={formError} />
          <div className="bg-muted/40 flex items-center gap-4 rounded-xl border p-4">
            <Avatar name={user.fullName} className="size-14 text-lg" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.fullName}</p>
              <p className="text-muted-foreground truncate text-sm">{user.email}</p>
              <p className="text-caption">Member since {formatDate(user.createdAt, 'MMMM yyyy')}</p>
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField label="Full name" htmlFor="p-name" error={e.fullName?.message} required>
              <Input id="p-name" autoComplete="name" {...register('fullName')} />
            </FormField>
            <FormField label="Email" htmlFor="p-email" hint="Your sign-in email cannot be changed here.">
              <Input id="p-email" value={user.email} readOnly disabled />
            </FormField>
            <FormField label="Education level" htmlFor="p-level" error={e.educationLevel?.message} required hint="The AI tutor adapts its explanations to this.">
              <Controller name="educationLevel" control={control} render={({ field }) => <Select id="p-level" value={field.value} onValueChange={field.onChange} options={EDUCATION_LEVELS} placeholder="Choose…" />} />
            </FormField>
            <FormField label="Institution" htmlFor="p-inst" error={e.institution?.message}>
              <Input id="p-inst" placeholder="School, college or university" autoComplete="organization" {...register('institution')} />
            </FormField>
            <FormField label="Course / programme" htmlFor="p-course" error={e.course?.message}>
              <Input id="p-course" placeholder="e.g. B.Sc. Computer Science" {...register('course')} />
            </FormField>
            <FormField label="Academic year" htmlFor="p-year" error={e.academicYear?.message}>
              <Input id="p-year" placeholder="e.g. 2nd year" {...register('academicYear')} />
            </FormField>
          </div>
          <FormActions dirty={formState.isDirty} pending={save.isPending} onReset={() => reset(defaults)} />
        </form>
      </CardContent>
    </Card>
  );
}

// ───────────────────────── study preferences ─────────────────────────
const num = (min, max, msg) => z.coerce.number({ error: 'Enter a number' }).min(min, msg ?? `At least ${min}`).max(max, `At most ${max}`);
const studySchema = z
  .object({
    preferredStudyTime: z.enum(STUDY_TIMES.map((t) => t.value)),
    studyWindowStart: z.string().regex(HHMM, 'Use HH:mm'),
    studyWindowEnd: z.string().regex(HHMM, 'Use HH:mm'),
    dailyStudyHours: num(0.5, 16),
    studyDays: z.array(z.number()).min(1, 'Pick at least one study day'),
    sessionDuration: num(15, 180).int('Whole minutes only'),
    breakDuration: num(0, 60).int('Whole minutes only'),
    dailyGoalMinutes: num(10, 960).int('Whole minutes only'),
    weeklyGoalHours: num(1, 112),
    examGoals: z.string().max(2000).optional(),
    focusDuration: num(5, 120).int('Whole minutes only'),
    shortBreakDuration: num(1, 30).int('Whole minutes only'),
    longBreakDuration: num(5, 60).int('Whole minutes only'),
    dailyFocusGoal: num(1, 20).int('Whole numbers only'),
    timeZone: z.string().min(1, 'Choose a time zone'),
  })
  .refine((d) => toMin(d.studyWindowEnd) - toMin(d.studyWindowStart) >= 30, { message: 'The window must be at least 30 minutes and end after it starts', path: ['studyWindowEnd'] });

function studyDefaults(p) {
  return {
    preferredStudyTime: p.preferredStudyTime,
    studyWindowStart: p.studyWindowStart,
    studyWindowEnd: p.studyWindowEnd,
    dailyStudyHours: p.dailyStudyHours,
    studyDays: Array.isArray(p.studyDays) ? p.studyDays : [1, 2, 3, 4, 5],
    sessionDuration: p.sessionDuration,
    breakDuration: p.breakDuration,
    dailyGoalMinutes: p.dailyGoalMinutes,
    weeklyGoalHours: p.weeklyGoalHours,
    examGoals: p.examGoals ?? '',
    focusDuration: p.focusDuration,
    shortBreakDuration: p.shortBreakDuration,
    longBreakDuration: p.longBreakDuration,
    dailyFocusGoal: p.dailyFocusGoal,
    timeZone: p.timeZone || 'UTC',
  };
}

const deviceZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
};
const allZones = () => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', deviceZone()];
  }
};

function StudyTab({ user, setUser }) {
  const prefs = user.preferences;
  const [formError, setFormError] = useState('');
  const defaults = useMemo(() => studyDefaults(prefs), [prefs]);
  const { register, control, handleSubmit, reset, setValue, setError, formState } = useForm({ resolver: zodResolver(studySchema), defaultValues: defaults });
  useEffect(() => reset(defaults), [defaults, reset]);
  const w = useWatch({ control });
  const zones = useMemo(() => {
    const list = allZones();
    return list.includes(defaults.timeZone) ? list : [defaults.timeZone, ...list];
  }, [defaults.timeZone]);
  const here = deviceZone();

  const save = useApiMutation(userApi.updatePreferences, {
    success: 'Study preferences saved',
    error: false,
    onSuccess: ({ user: u }) => setUser(u),
    onError: (err) => {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    },
  });
  const e = formState.errors;
  const windowMin = toMin(w.studyWindowEnd) - toMin(w.studyWindowStart);
  const daily = Number(w.dailyStudyHours) || 0;

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={handleSubmit((v) => {
        setFormError('');
        save.mutate({ ...v, examGoals: v.examGoals || null });
      })}
    >
      <FormError message={formError} />
      <Notice tone="info" icon={CalendarClock}>
        These settings shape plans you generate from now on. Your approved timetable is never changed automatically — regenerate or reschedule it from the Planner if you want it to follow new hours.
      </Notice>

      <Card>
        <CardHeaderRow title="Study schedule" description="When the planner may place study sessions." icon={CalendarClock} />
        <CardContent className="space-y-6">
          <FormField label="When do you study best?">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Preferred study time">
              {STUDY_TIMES.map((t) => {
                const active = w.preferredStudyTime === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setValue('preferredStudyTime', t.value, { shouldDirty: true });
                      setValue('studyWindowStart', STUDY_WINDOWS[t.value][0], { shouldDirty: true, shouldValidate: true });
                      setValue('studyWindowEnd', STUDY_WINDOWS[t.value][1], { shouldDirty: true, shouldValidate: true });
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
            <FormField label="Study window starts" htmlFor="s-ws" error={e.studyWindowStart?.message}>
              <Input id="s-ws" type="time" {...register('studyWindowStart')} />
            </FormField>
            <FormField label="Study window ends" htmlFor="s-we" error={e.studyWindowEnd?.message} hint={windowMin >= 30 ? `${formatMinutes(windowMin)} available each study day` : undefined}>
              <Input id="s-we" type="time" {...register('studyWindowEnd')} />
            </FormField>
          </div>
          <FormField label={`Daily study time: ${daily} h`} error={e.dailyStudyHours?.message} hint={windowMin > 0 && daily * 60 > windowMin ? 'This is longer than your study window — the planner will only fill the window.' : 'The planner never schedules more than this per day.'}>
            <Controller name="dailyStudyHours" control={control} render={({ field }) => <Slider min={0.5} max={12} step={0.5} value={[Number(field.value) || 0.5]} onValueChange={([v]) => field.onChange(v)} aria-label="Daily study hours" />} />
          </FormField>
          <FormField label="Study days" error={e.studyDays?.message}>
            <Controller
              name="studyDays"
              control={control}
              render={({ field }) => (
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((d) => {
                    const on = field.value?.includes(d.value);
                    return (
                      <button
                        key={d.value}
                        type="button"
                        aria-pressed={on}
                        aria-label={d.label}
                        onClick={() => field.onChange(on ? field.value.filter((x) => x !== d.value) : [...(field.value ?? []), d.value].sort())}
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
            <FormField label="Session length (minutes)" htmlFor="s-sd" error={e.sessionDuration?.message} hint="15–180 · typical 25–60">
              <Input id="s-sd" type="number" min={15} max={180} {...register('sessionDuration')} />
            </FormField>
            <FormField label="Break between sessions (minutes)" htmlFor="s-bd" error={e.breakDuration?.message} hint="0–60">
              <Input id="s-bd" type="number" min={0} max={60} {...register('breakDuration')} />
            </FormField>
          </div>
          <FormField label="Time zone" htmlFor="s-tz" error={e.timeZone?.message} hint="Reminders, “today” and your timetable use this time zone.">
            <div className="flex flex-col gap-2 sm:flex-row">
              <NativeSelect id="s-tz" {...register('timeZone')} className="flex-1">
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll('_', ' ')}
                  </option>
                ))}
              </NativeSelect>
              {w.timeZone !== here && (
                <Button type="button" variant="outline" onClick={() => setValue('timeZone', here, { shouldDirty: true })}>
                  <Globe /> Use this device ({here.replaceAll('_', ' ')})
                </Button>
              )}
            </div>
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeaderRow title="Targets" description="Used for streaks, the dashboard and goal suggestions." icon={Target} />
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <FormField label="Daily study goal (minutes)" htmlFor="s-dg" error={e.dailyGoalMinutes?.message} hint="A day counts toward your streak when you reach this.">
            <Input id="s-dg" type="number" min={10} max={960} {...register('dailyGoalMinutes')} />
          </FormField>
          <FormField label="Weekly study goal (hours)" htmlFor="s-wg" error={e.weeklyGoalHours?.message}>
            <Input id="s-wg" type="number" min={1} max={112} step="0.5" {...register('weeklyGoalHours')} />
          </FormField>
          <FormField label="Exam goals" htmlFor="s-eg" error={e.examGoals?.message} className="sm:col-span-2" hint="Optional — e.g. “Score 85% in finals”. The AI planner reads this when weighing subjects.">
            <Textarea id="s-eg" rows={2} className="min-h-16" {...register('examGoals')} />
          </FormField>
        </CardContent>
      </Card>

      <Card id="focus">
        <CardHeaderRow title="Focus timer" description="Pomodoro durations for Focus mode." icon={Timer} />
        <CardContent className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Focus (min)" htmlFor="s-fd" error={e.focusDuration?.message}>
            <Input id="s-fd" type="number" min={5} max={120} {...register('focusDuration')} />
          </FormField>
          <FormField label="Short break (min)" htmlFor="s-sb" error={e.shortBreakDuration?.message}>
            <Input id="s-sb" type="number" min={1} max={30} {...register('shortBreakDuration')} />
          </FormField>
          <FormField label="Long break (min)" htmlFor="s-lb" error={e.longBreakDuration?.message}>
            <Input id="s-lb" type="number" min={5} max={60} {...register('longBreakDuration')} />
          </FormField>
          <FormField label="Daily focus sessions" htmlFor="s-fg" error={e.dailyFocusGoal?.message}>
            <Input id="s-fg" type="number" min={1} max={20} {...register('dailyFocusGoal')} />
          </FormField>
        </CardContent>
      </Card>

      <div className="bg-background/95 sticky bottom-16 z-10 -mx-1 px-1 pb-3 backdrop-blur lg:bottom-0">
        <FormActions dirty={formState.isDirty} pending={save.isPending} onReset={() => reset(defaults)} label="Save preferences" />
      </div>
    </form>
  );
}

// ───────────────────────── notifications ─────────────────────────
function NotificationsTab({ user, setUser }) {
  const prefs = user.preferences;
  const health = useQuery({ queryKey: ['system', 'health'], queryFn: systemApi.health, staleTime: 5 * 60_000, retry: false });
  const [pendingKey, setPendingKey] = useState(null);
  const save = useApiMutation(userApi.updatePreferences, {
    error: 'Could not save your notification settings',
    onSuccess: ({ user: u }) => {
      setUser(u);
      toast.success('Notification settings saved');
    },
  });
  const toggle = (key, body) => {
    setPendingKey(key);
    save.mutate(body, { onSettled: () => setPendingKey(null) });
  };
  const np = prefs.notificationPrefs ?? {};
  const pendingValue = (key, current) => (pendingKey === key && save.variables ? (key === 'email' ? save.variables.emailNotifications : save.variables.notificationPrefs?.[key]) ?? current : current);
  const emailReady = health.data?.email === 'configured';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeaderRow title="In-app reminders" description="Choose which reminders StudyMate creates for you. Each toggle saves straight away." icon={Bell} />
        <CardContent className="pt-0">
          <ul className="divide-y">
            {NOTIFICATION_TYPES.map((t) => {
              const current = np[t.value] !== false;
              const value = pendingValue(t.value, current);
              return (
                <li key={t.value} className="flex items-center justify-between gap-4 py-3.5">
                  <label htmlFor={`n-${t.value}`} className="min-w-0 cursor-pointer">
                    <span className="block text-sm font-medium">{t.label}</span>
                    <span className="text-caption block">{t.description}</span>
                  </label>
                  <Switch id={`n-${t.value}`} checked={value} disabled={pendingKey !== null} onCheckedChange={(v) => toggle(t.value, { notificationPrefs: { [t.value]: v } })} />
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeaderRow title="Email" description={`Also send reminders to ${user.email}.`} icon={Mail} />
        <CardContent className="space-y-4 pt-0">
          <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
            <label htmlFor="n-email" className="min-w-0 cursor-pointer">
              <span className="block text-sm font-medium">Email reminders</span>
              <span className="text-caption block">Upcoming exams, missed sessions and goal deadlines — for the reminder types switched on above.</span>
            </label>
            <Switch id="n-email" checked={pendingValue('email', !!prefs.emailNotifications)} disabled={pendingKey !== null} onCheckedChange={(v) => toggle('email', { emailNotifications: v })} />
          </div>
          {health.isSuccess && !emailReady && (
            <Notice tone="warning" icon={AlertTriangle} title="Email delivery is not set up on this server">
              The server has no SMTP settings yet, so reminders appear in the app only. Your choice is saved and takes effect once email is configured.
            </Notice>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ───────────────────────── appearance ─────────────────────────
function ThemePreview({ dark }) {
  return (
    <div className={cn('flex h-20 overflow-hidden rounded-lg border', dark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-slate-50')} aria-hidden>
      <div className={cn('w-1/4 space-y-1.5 p-2', dark ? 'bg-slate-800' : 'bg-white')}>
        <div className="h-1.5 w-3/4 rounded-full bg-indigo-500" />
        <div className={cn('h-1.5 rounded-full', dark ? 'bg-slate-600' : 'bg-slate-200')} />
        <div className={cn('h-1.5 rounded-full', dark ? 'bg-slate-600' : 'bg-slate-200')} />
      </div>
      <div className="flex-1 space-y-2 p-2">
        <div className={cn('h-2 w-1/2 rounded-full', dark ? 'bg-slate-500' : 'bg-slate-300')} />
        <div className={cn('h-8 rounded-md', dark ? 'bg-slate-800' : 'bg-white')} />
      </div>
    </div>
  );
}

function AppearanceTab() {
  const { resolved } = useTheme();
  const { theme, setTheme } = useThemePreference();
  const [saving, setSaving] = useState(null);
  const options = [
    { value: 'LIGHT', label: 'Light', icon: Sun },
    { value: 'DARK', label: 'Dark', icon: Moon },
    { value: 'SYSTEM', label: 'System', icon: Monitor, hint: `Follows your device (currently ${resolved === 'DARK' ? 'dark' : 'light'})` },
  ];
  const choose = async (v) => {
    setSaving(v);
    const ok = await setTheme(v);
    setSaving(null);
    if (ok) toast.success('Theme saved');
  };
  return (
    <Card>
      <CardHeaderRow title="Theme" description="Applied immediately and saved to your account, so it follows you to other devices." icon={Palette} />
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Theme">
          {options.map((o) => {
            const active = theme === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={saving !== null}
                onClick={() => !active && choose(o.value)}
                className={cn('cursor-pointer space-y-3 rounded-xl border p-3 text-left transition-all disabled:cursor-wait', active ? 'border-primary ring-primary/20 ring-2' : 'hover:border-primary/40')}
              >
                {o.value === 'SYSTEM' ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <ThemePreview />
                    <ThemePreview dark />
                  </div>
                ) : (
                  <ThemePreview dark={o.value === 'DARK'} />
                )}
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <o.icon className="size-4" /> {o.label}
                  </span>
                  {active && <Check className="text-primary size-4" aria-hidden />}
                </span>
                {o.hint && <span className="text-caption block">{o.hint}</span>}
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// ───────────────────────── security ─────────────────────────
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .min(8, 'At least 8 characters')
      .max(128, 'Password is too long')
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/\d/, 'Include at least one number'),
    confirmPassword: z.string().min(1, 'Confirm the new password'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })
  .refine((d) => d.newPassword !== d.currentPassword, { message: 'Choose a password you have not used here', path: ['newPassword'] });

function SecurityTab({ user, logout }) {
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, reset, setError, formState, control } = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } });
  const newPassword = useWatch({ control, name: 'newPassword' });
  const change = useApiMutation(userApi.changePassword, {
    success: (res) => res?.message || 'Password changed',
    error: false,
    onSuccess: () => reset(),
    onError: (err) => {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    },
  });
  const e = formState.errors;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeaderRow title="Change password" description="Changing it signs you out on every other device." icon={KeyRound} />
        <CardContent>
          <form
            noValidate
            className="max-w-md space-y-4"
            onSubmit={handleSubmit((v) => {
              setFormError('');
              change.mutate(v);
            })}
          >
            <FormError message={formError} />
            <input type="text" name="username" autoComplete="username" value={user.email} readOnly hidden />
            <FormField label="Current password" htmlFor="pw-current" error={e.currentPassword?.message}>
              <PasswordInput id="pw-current" autoComplete="current-password" {...register('currentPassword')} />
            </FormField>
            <FormField label="New password" htmlFor="pw-new" error={e.newPassword?.message} hint="At least 8 characters with a letter and a number.">
              <PasswordInput id="pw-new" autoComplete="new-password" {...register('newPassword')} />
            </FormField>
            <PasswordStrength value={newPassword} />
            <FormField label="Confirm new password" htmlFor="pw-confirm" error={e.confirmPassword?.message}>
              <PasswordInput id="pw-confirm" autoComplete="new-password" {...register('confirmPassword')} />
            </FormField>
            <Button type="submit" loading={change.isPending}>
              <KeyRound /> Change password
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeaderRow title="Session" icon={ShieldCheck} />
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-0">
          <div className="text-sm">
            <p>
              Signed in as <span className="font-semibold">{user.email}</span>
            </p>
            {user.lastLoginAt && <p className="text-caption">Last sign-in {timeAgo(user.lastLoginAt)} · {formatDate(user.lastLoginAt, 'd MMM yyyy, HH:mm')}</p>}
          </div>
          <Button variant="outline" onClick={logout}>
            <LogOut /> Sign out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ───────────────────────── account (danger zone) ─────────────────────────
const deleteSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm'),
  confirmation: z.literal('DELETE', { error: 'Type DELETE in capital letters' }),
});

function DeleteAccountDialog({ open, onOpenChange, onDeleted }) {
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, reset, setError, formState } = useForm({ resolver: zodResolver(deleteSchema), defaultValues: { password: '', confirmation: '' } });
  useEffect(() => {
    if (open) {
      reset();
      setFormError('');
    }
  }, [open, reset]);
  const del = useApiMutation(userApi.deleteAccount, {
    error: false,
    onSuccess: (res) => onDeleted(res?.message),
    onError: (err) => {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    },
  });
  const e = formState.errors;
  return (
    <Dialog open={open} onOpenChange={(v) => !del.isPending && onOpenChange(v)}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>This permanently deletes your profile, subjects, plans, sessions, notes, uploaded documents, quizzes, flashcards, goals and history. It cannot be undone.</DialogDescription>
        </DialogHeader>
        <form id="delete-account" noValidate className="space-y-4" onSubmit={handleSubmit((v) => del.mutate(v))}>
          <FormError message={formError} />
          <FormField label="Password" htmlFor="del-pw" error={e.password?.message}>
            <PasswordInput id="del-pw" autoComplete="current-password" {...register('password')} />
          </FormField>
          <FormField label={<>Type <span className="font-mono font-bold">DELETE</span> to confirm</>} htmlFor="del-confirm" error={e.confirmation?.message}>
            <Input id="del-confirm" autoComplete="off" spellCheck={false} {...register('confirmation')} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={del.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="delete-account" variant="destructive" loading={del.isPending}>
            <Trash2 /> Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AccountTab({ logout }) {
  const [open, setOpen] = useState(false);
  const onDeleted = async (message) => {
    setOpen(false);
    toast.success(message || 'Your account has been deleted.');
    await logout();
  };
  return (
    <Card className="border-destructive/30">
      <CardHeaderRow title="Delete account" description="Remove your account and every piece of data stored with it." icon={Trash2} />
      <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-0">
        <p className="text-muted-foreground max-w-xl text-sm">Deletion is immediate and permanent. Uploaded files are removed from the server as well. Consider exporting your study plan as a PDF from the Planner first.</p>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          <Trash2 /> Delete account
        </Button>
      </CardContent>
      <DeleteAccountDialog open={open} onOpenChange={setOpen} onDeleted={onDeleted} />
    </Card>
  );
}

// ───────────────────────── page ─────────────────────────
export default function Settings() {
  const { user, setUser, logout } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'profile';
  const setTab = (v) => setParams(v === 'profile' ? {} : { tab: v }, { replace: true });

  if (!user) return null;
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your profile, study preferences, notifications and account." icon={SettingsIcon} />
      <Tabs value={tab} onValueChange={setTab} orientation="vertical" className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <TabsList className="h-auto w-full justify-start lg:sticky lg:top-20 lg:flex-col lg:items-stretch lg:self-start lg:bg-transparent lg:p-0">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value} className={cn('h-9 lg:justify-start lg:px-3 lg:data-[state=active]:bg-card', t.value === 'account' && 'data-[state=active]:text-destructive-foreground')}>
              <t.icon /> {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="min-w-0">
          <TabsContent value="profile" className="mt-0">
            <ProfileTab user={user} setUser={setUser} />
          </TabsContent>
          <TabsContent value="study" className="mt-0">
            <StudyTab user={user} setUser={setUser} />
          </TabsContent>
          <TabsContent value="notifications" className="mt-0">
            <NotificationsTab user={user} setUser={setUser} />
          </TabsContent>
          <TabsContent value="appearance" className="mt-0">
            <AppearanceTab />
          </TabsContent>
          <TabsContent value="security" className="mt-0">
            <SecurityTab user={user} logout={logout} />
          </TabsContent>
          <TabsContent value="account" className="mt-0">
            <AccountTab logout={logout} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
