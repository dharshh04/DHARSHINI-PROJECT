import { useEffect, useState } from 'react';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Plus, Trash2, Check } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Textarea, FormField } from '@/components/ui/input';
import { Select, Slider } from '@/components/ui/controls';
import { Notice } from '@/components/common/states';
import { subjectsApi, chaptersApi, topicsApi, examsApi } from '@/services';
import { applyServerErrors, getErrorMessage } from '@/services/api';
import { useApiMutation, useSubjects } from '@/hooks';
import { useTheme } from '@/context/ThemeContext';
import { SUBJECT_PALETTE } from '@/utils/colors';
import { DIFFICULTIES, PRIORITIES, PROGRESS_STATUSES } from '@/utils/constants';
import { toLocalInput } from '@/utils/format';
import { cn } from '@/utils/cn';

const SYLLABUS_KEYS = ['subjects', 'chapters', 'topics', 'exams', 'analytics', 'planner'];

/** Shared dialog shell: form + server-error banner + footer. */
function FormDialog({ open, onOpenChange, title, description, formId, submitLabel, pending, error, children, size }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size={size}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {error && (
          <Notice tone="danger" icon={AlertCircle}>
            {error}
          </Notice>
        )}
        {children}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function useDialogMutation({ fn, success, onDone, setError, setFormError }) {
  return useApiMutation(fn, {
    success,
    error: false,
    invalidate: SYLLABUS_KEYS,
    onSuccess: onDone,
    onError: (err) => {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    },
  });
}

export function ColorPicker({ value, onChange }) {
  const { isDark } = useTheme();
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Subject colour">
      {SUBJECT_PALETTE.map((p) => {
        const active = value?.toLowerCase() === p.light.toLowerCase();
        return (
          <button
            key={p.light}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={p.name}
            title={p.name}
            onClick={() => onChange(p.light)}
            className={cn('ring-offset-card flex size-8 cursor-pointer items-center justify-center rounded-full ring-offset-2 transition-transform hover:scale-110', active && 'ring-foreground/60 ring-2')}
            style={{ background: isDark ? p.dark : p.light }}
          >
            {active && <Check className="size-4 text-white" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}

const subjectSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(120),
  description: z.string().max(2000).optional(),
  color: z.string(),
  difficulty: z.string(),
  priority: z.string(),
  targetDate: z.string().optional(),
});

export function SubjectFormDialog({ open, onOpenChange, subject, onSaved, nextColorIndex = 0 }) {
  const isEdit = Boolean(subject?.id);
  const [formError, setFormError] = useState('');
  const { register, control, handleSubmit, reset, setError, formState } = useForm({ resolver: zodResolver(subjectSchema) });
  useEffect(() => {
    if (!open) return;
    setFormError('');
    reset({
      name: subject?.name ?? '',
      description: subject?.description ?? '',
      color: subject?.color ?? SUBJECT_PALETTE[nextColorIndex % SUBJECT_PALETTE.length].light,
      difficulty: subject?.difficulty ?? 'MEDIUM',
      priority: subject?.priority ?? 'MEDIUM',
      targetDate: subject?.targetDate ? subject.targetDate.slice(0, 10) : '',
    });
  }, [open, subject, reset, nextColorIndex]);
  const mutation = useDialogMutation({
    fn: (body) => (isEdit ? subjectsApi.update(subject.id, body) : subjectsApi.create(body)),
    success: isEdit ? 'Subject updated' : 'Subject added',
    onDone: (data) => {
      onOpenChange(false);
      onSaved?.(data);
    },
    setError,
    setFormError,
  });
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={isEdit ? 'Edit subject' : 'Add a subject'} formId="subject-form" submitLabel={isEdit ? 'Save changes' : 'Add subject'} pending={mutation.isPending} error={formError}>
      <form
        id="subject-form"
        noValidate
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={handleSubmit((v) => {
          setFormError('');
          mutation.mutate({ ...v, description: v.description || null, targetDate: v.targetDate ? new Date(`${v.targetDate}T09:00`).toISOString() : null });
        })}
      >
        <FormField label="Name" htmlFor="sn" error={formState.errors.name?.message} className="sm:col-span-2">
          <Input id="sn" placeholder="e.g. Organic Chemistry" {...register('name')} />
        </FormField>
        <FormField label="Difficulty" htmlFor="sdif">
          <Controller name="difficulty" control={control} render={({ field }) => <Select id="sdif" value={field.value} onValueChange={field.onChange} options={DIFFICULTIES} />} />
        </FormField>
        <FormField label="Priority" htmlFor="spri">
          <Controller name="priority" control={control} render={({ field }) => <Select id="spri" value={field.value} onValueChange={field.onChange} options={PRIORITIES} />} />
        </FormField>
        <FormField label="Colour" className="sm:col-span-2">
          <Controller name="color" control={control} render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
        </FormField>
        <FormField label="Target completion date (optional)" htmlFor="std">
          <Input id="std" type="date" {...register('targetDate')} />
        </FormField>
        <FormField label="Description (optional)" htmlFor="sdesc" className="sm:col-span-2">
          <Textarea id="sdesc" rows={2} className="min-h-16" {...register('description')} />
        </FormField>
      </form>
    </FormDialog>
  );
}

const chapterSchema = z.object({
  title: z.string().trim().min(1, 'Chapter title is required').max(191),
  description: z.string().max(2000).optional(),
  estimatedHours: z.coerce.number().min(0.25, 'At least 0.25 h').max(500),
  difficulty: z.string(),
  status: z.string(),
});

export function ChapterFormDialog({ open, onOpenChange, chapter, subjectId }) {
  const isEdit = Boolean(chapter?.id);
  const [formError, setFormError] = useState('');
  const { register, control, handleSubmit, reset, setError, formState } = useForm({ resolver: zodResolver(chapterSchema) });
  useEffect(() => {
    if (!open) return;
    setFormError('');
    reset({ title: chapter?.title ?? '', description: chapter?.description ?? '', estimatedHours: chapter?.estimatedHours ?? 2, difficulty: chapter?.difficulty ?? 'MEDIUM', status: chapter?.status ?? 'NOT_STARTED' });
  }, [open, chapter, reset]);
  const mutation = useDialogMutation({
    fn: (body) => (isEdit ? chaptersApi.update(chapter.id, body) : chaptersApi.create({ ...body, subjectId })),
    success: isEdit ? 'Chapter updated' : 'Chapter added',
    onDone: () => onOpenChange(false),
    setError,
    setFormError,
  });
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={isEdit ? 'Edit chapter' : 'Add a chapter'} formId="chapter-form" submitLabel={isEdit ? 'Save changes' : 'Add chapter'} pending={mutation.isPending} error={formError}>
      <form id="chapter-form" noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => (setFormError(''), mutation.mutate({ ...v, description: v.description || null })))}>
        <FormField label="Title" htmlFor="ct" error={formState.errors.title?.message} className="sm:col-span-2">
          <Input id="ct" placeholder="e.g. Unit 3 — Thermodynamics" {...register('title')} />
        </FormField>
        <FormField label="Estimated study hours" htmlFor="ceh" error={formState.errors.estimatedHours?.message} hint="Used by the planner when the chapter has no topics">
          <Input id="ceh" type="number" step="0.25" min="0.25" {...register('estimatedHours')} />
        </FormField>
        <FormField label="Difficulty" htmlFor="cdif">
          <Controller name="difficulty" control={control} render={({ field }) => <Select id="cdif" value={field.value} onValueChange={field.onChange} options={DIFFICULTIES} />} />
        </FormField>
        {isEdit && (
          <FormField label="Status" htmlFor="cst" hint="Updates automatically from its topics">
            <Controller name="status" control={control} render={({ field }) => <Select id="cst" value={field.value} onValueChange={field.onChange} options={PROGRESS_STATUSES} />} />
          </FormField>
        )}
        <FormField label="Description (optional)" htmlFor="cdesc" className="sm:col-span-2">
          <Textarea id="cdesc" rows={2} className="min-h-16" {...register('description')} />
        </FormField>
      </form>
    </FormDialog>
  );
}

const topicSchema = z.object({
  title: z.string().trim().min(1, 'Topic title is required').max(191),
  notes: z.string().max(5000).optional(),
  difficulty: z.string(),
  status: z.string(),
  mastery: z.number().min(0).max(100),
  estimatedMinutes: z.union([z.literal(''), z.coerce.number().int().min(5, 'At least 5 minutes').max(6000)]).optional(),
  resources: z.array(z.object({ title: z.string().trim().min(1, 'Add a title').max(120), url: z.url('Enter a valid URL (https://…)').max(500) })).max(20),
});

export function TopicFormDialog({ open, onOpenChange, topic, chapterId }) {
  const isEdit = Boolean(topic?.id);
  const [formError, setFormError] = useState('');
  const { register, control, handleSubmit, reset, setError, watch, formState } = useForm({ resolver: zodResolver(topicSchema) });
  const resources = useFieldArray({ control, name: 'resources' });
  useEffect(() => {
    if (!open) return;
    setFormError('');
    reset({
      title: topic?.title ?? '',
      notes: topic?.notes ?? '',
      difficulty: topic?.difficulty ?? 'MEDIUM',
      status: topic?.status ?? 'NOT_STARTED',
      mastery: topic?.mastery ?? 0,
      estimatedMinutes: topic?.estimatedMinutes ?? '',
      resources: Array.isArray(topic?.resources) ? topic.resources : [],
    });
  }, [open, topic, reset]);
  const mutation = useDialogMutation({
    fn: (body) => (isEdit ? topicsApi.update(topic.id, body) : topicsApi.create({ ...body, chapterId })),
    success: isEdit ? 'Topic updated' : 'Topic added',
    onDone: () => onOpenChange(false),
    setError,
    setFormError,
  });
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} size="lg" title={isEdit ? 'Edit topic' : 'Add a topic'} formId="topic-form" submitLabel={isEdit ? 'Save changes' : 'Add topic'} pending={mutation.isPending} error={formError}>
      <form
        id="topic-form"
        noValidate
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={handleSubmit((v) => {
          setFormError('');
          mutation.mutate({ ...v, notes: v.notes || null, estimatedMinutes: v.estimatedMinutes === '' || v.estimatedMinutes == null ? null : v.estimatedMinutes });
        })}
      >
        <FormField label="Title" htmlFor="tt" error={formState.errors.title?.message} className="sm:col-span-2">
          <Input id="tt" {...register('title')} />
        </FormField>
        <FormField label="Status" htmlFor="tst">
          <Controller name="status" control={control} render={({ field }) => <Select id="tst" value={field.value} onValueChange={field.onChange} options={PROGRESS_STATUSES} />} />
        </FormField>
        <FormField label="Difficulty" htmlFor="tdif">
          <Controller name="difficulty" control={control} render={({ field }) => <Select id="tdif" value={field.value} onValueChange={field.onChange} options={DIFFICULTIES} />} />
        </FormField>
        <FormField label={`Mastery: ${watch('mastery') ?? 0}%`} hint="Your own estimate — quizzes and revision update it too">
          <Controller name="mastery" control={control} render={({ field }) => <Slider min={0} max={100} step={5} value={[field.value ?? 0]} onValueChange={([v]) => field.onChange(v)} aria-label="Mastery" />} />
        </FormField>
        <FormField label="Estimated minutes (optional)" htmlFor="tem" error={formState.errors.estimatedMinutes?.message} hint="Leave empty to estimate from difficulty">
          <Input id="tem" type="number" min={5} {...register('estimatedMinutes')} />
        </FormField>
        <FormField label="Notes" htmlFor="tn" className="sm:col-span-2">
          <Textarea id="tn" rows={3} {...register('notes')} placeholder="Key ideas, formulas, subtopics…" />
        </FormField>
        <div className="space-y-2 sm:col-span-2">
          <p className="text-label">Learning resources</p>
          {resources.fields.map((f, i) => (
            <div key={f.id} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
              <FormField error={formState.errors.resources?.[i]?.title?.message}>
                <Input placeholder="Title" aria-label={`Resource ${i + 1} title`} {...register(`resources.${i}.title`)} />
              </FormField>
              <FormField error={formState.errors.resources?.[i]?.url?.message}>
                <Input placeholder="https://…" aria-label={`Resource ${i + 1} URL`} {...register(`resources.${i}.url`)} />
              </FormField>
              <Button type="button" variant="ghost" size="icon" onClick={() => resources.remove(i)} aria-label={`Remove resource ${i + 1}`}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => resources.append({ title: '', url: '' })} disabled={resources.fields.length >= 20}>
            <Plus /> Add a link
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}

const examSchema = z.object({
  title: z.string().trim().min(1, 'Exam name is required').max(191),
  subjectId: z.string().nullable().optional(),
  examDate: z.string().min(1, 'Pick the exam date and time'),
  location: z.string().max(191).optional(),
  notes: z.string().max(2000).optional(),
  targetScore: z.union([z.literal(''), z.coerce.number().min(0).max(100, 'At most 100')]).optional(),
});

export function ExamFormDialog({ open, onOpenChange, exam, defaultSubjectId }) {
  const isEdit = Boolean(exam?.id);
  const { data: subjects = [] } = useSubjects({ enabled: open });
  const [formError, setFormError] = useState('');
  const { register, control, handleSubmit, reset, setError, formState } = useForm({ resolver: zodResolver(examSchema) });
  useEffect(() => {
    if (!open) return;
    setFormError('');
    const d = new Date();
    d.setDate(d.getDate() + 14);
    d.setHours(9, 0, 0, 0);
    reset({
      title: exam?.title ?? '',
      subjectId: exam?.subjectId ? String(exam.subjectId) : defaultSubjectId ? String(defaultSubjectId) : null,
      examDate: toLocalInput(exam?.examDate ?? d),
      location: exam?.location ?? '',
      notes: exam?.notes ?? '',
      targetScore: exam?.targetScore ?? '',
    });
  }, [open, exam, reset, defaultSubjectId]);
  const mutation = useDialogMutation({
    fn: (body) => (isEdit ? examsApi.update(exam.id, body) : examsApi.create(body)),
    success: isEdit ? 'Exam updated' : 'Exam added',
    onDone: () => onOpenChange(false),
    setError,
    setFormError,
  });
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={isEdit ? 'Edit exam' : 'Add an exam'} description="The planner reserves final-revision time before every exam." formId="exam-form" submitLabel={isEdit ? 'Save changes' : 'Add exam'} pending={mutation.isPending} error={formError}>
      <form
        id="exam-form"
        noValidate
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={handleSubmit((v) => {
          setFormError('');
          mutation.mutate({
            title: v.title,
            subjectId: v.subjectId ? Number(v.subjectId) : null,
            examDate: new Date(v.examDate).toISOString(),
            location: v.location || null,
            notes: v.notes || null,
            targetScore: v.targetScore === '' || v.targetScore == null ? null : Number(v.targetScore),
          });
        })}
      >
        <FormField label="Exam name" htmlFor="et" error={formState.errors.title?.message} className="sm:col-span-2">
          <Input id="et" placeholder="e.g. Semester final" {...register('title')} />
        </FormField>
        <FormField label="Subject" htmlFor="es">
          <Controller name="subjectId" control={control} render={({ field }) => <Select id="es" allowNone noneLabel="General / multiple" value={field.value} onValueChange={field.onChange} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} />} />
        </FormField>
        <FormField label="Date & time" htmlFor="ed" error={formState.errors.examDate?.message}>
          <Input id="ed" type="datetime-local" {...register('examDate')} />
        </FormField>
        <FormField label="Location (optional)" htmlFor="el">
          <Input id="el" {...register('location')} />
        </FormField>
        <FormField label="Target score % (optional)" htmlFor="ets" error={formState.errors.targetScore?.message}>
          <Input id="ets" type="number" min={0} max={100} {...register('targetScore')} />
        </FormField>
        <FormField label="Notes (optional)" htmlFor="en" className="sm:col-span-2">
          <Textarea id="en" rows={2} className="min-h-16" placeholder="Syllabus covered, format, allowed materials…" {...register('notes')} />
        </FormField>
      </form>
    </FormDialog>
  );
}
