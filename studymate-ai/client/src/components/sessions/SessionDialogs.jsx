import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarClock, CheckCircle2, Clock, Pencil, Play, Timer, Trash2, XCircle, BookOpen, AlertCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input, Textarea, FormField, Label } from '@/components/ui/input';
import { Checkbox, Select, Separator } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DetailRow, SessionStatusBadge, SessionTypeBadge, SubjectTag } from '@/components/common/display';
import { Notice, CardSkeleton } from '@/components/common/states';
import { sessionsApi, subjectsApi } from '@/services';
import { applyServerErrors, getErrorMessage } from '@/services/api';
import { useApiMutation, useSubjects } from '@/hooks';
import { formatDate, formatMinutes, formatTimeRange, toLocalInput } from '@/utils/format';

/** Query keys that change whenever a session changes. */
export const SESSION_KEYS = ['sessions', 'planner', 'analytics', 'subjects', 'notifications', 'goals'];

export function CompleteSessionDialog({ session, open, onOpenChange }) {
  const [minutes, setMinutes] = useState('');
  const [markDone, setMarkDone] = useState(false);
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (open && session) {
      const elapsed = session.startedAt ? Math.round((Date.now() - new Date(session.startedAt)) / 60000) : null;
      setMinutes(String(elapsed && elapsed > 0 ? Math.min(elapsed, session.durationMinutes * 2) : session.durationMinutes));
      setMarkDone(false);
      setNotes('');
    }
  }, [open, session]);
  const mutation = useApiMutation((body) => sessionsApi.complete(session.id, body), {
    success: 'Session completed — nice work!',
    invalidate: SESSION_KEYS,
    onSuccess: () => onOpenChange(false),
  });
  const n = Number(minutes);
  const invalid = !Number.isInteger(n) || n < 1 || n > 600;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Complete session</DialogTitle>
          <DialogDescription>{session?.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Minutes actually studied" htmlFor="cm" error={minutes && invalid ? 'Enter 1–600 minutes' : undefined} hint="Time already logged with the focus timer is not counted twice.">
            <Input id="cm" type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </FormField>
          {session?.topic && session.topic.status !== 'COMPLETED' && (
            <div className="flex items-center gap-2">
              <Checkbox id="md" checked={markDone} onCheckedChange={(v) => setMarkDone(v === true)} />
              <Label htmlFor="md" className="font-normal">
                I’ve finished the topic “{session.topic.title}”
              </Label>
            </div>
          )}
          <FormField label="Notes (optional)" htmlFor="cn">
            <Textarea id="cn" rows={2} className="min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did you cover? Anything to revisit?" />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="success" disabled={invalid} loading={mutation.isPending} onClick={() => mutation.mutate({ actualMinutes: n, markTopicCompleted: markDone, notes: notes || undefined })}>
            <CheckCircle2 /> Mark complete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function IncompleteSessionDialog({ session, open, onOpenChange }) {
  const [minutes, setMinutes] = useState('0');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (open) {
      setMinutes('0');
      setNotes('');
    }
  }, [open]);
  const mutation = useApiMutation((body) => sessionsApi.incomplete(session.id, body), {
    success: (_d) => 'Marked as incomplete. You can reschedule it from the planner.',
    invalidate: SESSION_KEYS,
    onSuccess: () => onOpenChange(false),
  });
  const n = Number(minutes);
  const invalid = !Number.isInteger(n) || n < 0 || n > 600;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Mark as incomplete</DialogTitle>
          <DialogDescription>{session?.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Minutes studied (if any)" htmlFor="im" error={invalid ? 'Enter 0–600 minutes' : undefined}>
            <Input id="im" type="number" min={0} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </FormField>
          <FormField label="What got in the way? (optional)" htmlFor="in">
            <Textarea id="in" rows={2} className="min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={invalid} loading={mutation.isPending} onClick={() => mutation.mutate({ actualMinutes: n, notes: notes || undefined })}>
            <XCircle /> Mark incomplete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const sessionSchema = z
  .object({
    title: z.string().trim().min(1, 'Give the session a title').max(191),
    type: z.enum(['LEARNING', 'REVISION', 'PRACTICE', 'BREAK']),
    subjectId: z.string().nullable().optional(),
    topicId: z.string().nullable().optional(),
    startTime: z.string().min(1, 'Pick a start time'),
    endTime: z.string().min(1, 'Pick an end time'),
    notes: z.string().max(2000).optional(),
  })
  .refine((d) => new Date(d.endTime) > new Date(d.startTime), { path: ['endTime'], message: 'End time must be after start time' })
  .refine((d) => (new Date(d.endTime) - new Date(d.startTime)) / 60000 <= 480, { path: ['endTime'], message: 'A session can be at most 8 hours' });

/**
 * Create or edit a study session. Moving a session is only saved after the student
 * presses Save — and the server rejects overlaps with a clear conflict message.
 */
export function SessionFormDialog({ open, onOpenChange, session, defaults, onSaved }) {
  const isEdit = Boolean(session?.id);
  const { data: subjects = [] } = useSubjects({ enabled: open });
  const [formError, setFormError] = useState('');
  const form = useForm({ resolver: zodResolver(sessionSchema) });
  const { register, control, handleSubmit, reset, watch, setError, formState } = form;
  const subjectId = watch('subjectId');

  useEffect(() => {
    if (!open) return;
    setFormError('');
    const start = session?.startTime ?? defaults?.startTime ?? new Date(Math.ceil(Date.now() / 900_000) * 900_000);
    const end = session?.endTime ?? defaults?.endTime ?? new Date(new Date(start).getTime() + 50 * 60000);
    reset({
      title: session?.title ?? '',
      type: session?.type ?? 'LEARNING',
      subjectId: session?.subjectId ? String(session.subjectId) : null,
      topicId: session?.topicId ? String(session.topicId) : null,
      startTime: toLocalInput(start),
      endTime: toLocalInput(end),
      notes: session?.notes ?? '',
    });
  }, [open, session, defaults, reset]);

  const subjectDetail = useQuery({ queryKey: ['subjects', Number(subjectId)], queryFn: () => subjectsApi.get(subjectId), enabled: open && Boolean(subjectId) });
  const topicOptions = useMemo(
    () => (subjectDetail.data?.chapters ?? []).flatMap((c) => c.topics.map((t) => ({ value: String(t.id), label: `${c.title} · ${t.title}`, chapterId: c.id }))),
    [subjectDetail.data]
  );

  const mutation = useApiMutation((body) => (isEdit ? sessionsApi.update(session.id, body) : sessionsApi.create(body)), {
    success: isEdit ? 'Session updated' : 'Session added to your timetable',
    error: false,
    invalidate: SESSION_KEYS,
    onSuccess: (data) => {
      onOpenChange(false);
      onSaved?.(data);
    },
    onError: (err) => {
      if (!applyServerErrors(err, setError)) setFormError(getErrorMessage(err));
    },
  });

  const onSubmit = (v) => {
    setFormError('');
    const topic = topicOptions.find((t) => t.value === v.topicId);
    mutation.mutate({
      title: v.title,
      type: v.type,
      subjectId: v.subjectId ? Number(v.subjectId) : null,
      topicId: v.topicId ? Number(v.topicId) : null,
      chapterId: topic ? topic.chapterId : null,
      startTime: new Date(v.startTime).toISOString(),
      endTime: new Date(v.endTime).toISOString(),
      notes: v.notes || null,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit session' : 'Add a study session'}</DialogTitle>
          <DialogDescription>{isEdit ? 'Changes are saved only when you press Save.' : 'Manual sessions are added straight to your timetable.'}</DialogDescription>
        </DialogHeader>
        <form id="session-form" onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
          {formError && (
            <Notice tone="danger" icon={AlertCircle} className="sm:col-span-2">
              {formError}
            </Notice>
          )}
          <FormField label="Title" htmlFor="st" error={formState.errors.title?.message} className="sm:col-span-2">
            <Input id="st" placeholder="e.g. Integration practice" {...register('title')} />
          </FormField>
          <FormField label="Type" htmlFor="sty">
            <Controller
              name="type"
              control={control}
              render={({ field }) => (
                <Select
                  id="sty"
                  value={field.value}
                  onValueChange={field.onChange}
                  options={[
                    { value: 'LEARNING', label: 'Learning' },
                    { value: 'REVISION', label: 'Revision' },
                    { value: 'PRACTICE', label: 'Practice' },
                    { value: 'BREAK', label: 'Break' },
                  ]}
                />
              )}
            />
          </FormField>
          <FormField label="Subject" htmlFor="ss">
            <Controller
              name="subjectId"
              control={control}
              render={({ field }) => (
                <Select
                  id="ss"
                  allowNone
                  noneLabel="No subject"
                  value={field.value}
                  onValueChange={(v) => {
                    field.onChange(v);
                    form.setValue('topicId', null);
                  }}
                  options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))}
                />
              )}
            />
          </FormField>
          <FormField label="Topic (optional)" htmlFor="stp" className="sm:col-span-2" hint={subjectId && !topicOptions.length && subjectDetail.isSuccess ? 'This subject has no topics yet.' : undefined}>
            <Controller
              name="topicId"
              control={control}
              render={({ field }) => <Select id="stp" allowNone noneLabel="No specific topic" value={field.value} onValueChange={field.onChange} options={topicOptions} disabled={!subjectId} placeholder={subjectId ? 'Choose a topic' : 'Choose a subject first'} />}
            />
          </FormField>
          <FormField label="Starts" htmlFor="sst" error={formState.errors.startTime?.message}>
            <Input id="sst" type="datetime-local" {...register('startTime')} />
          </FormField>
          <FormField label="Ends" htmlFor="set" error={formState.errors.endTime?.message}>
            <Input id="set" type="datetime-local" {...register('endTime')} />
          </FormField>
          <FormField label="Notes" htmlFor="sn" className="sm:col-span-2">
            <Textarea id="sn" rows={2} className="min-h-16" {...register('notes')} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="session-form" loading={mutation.isPending}>
            {isEdit ? 'Save changes' : 'Add session'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Side panel with full session details and every action. */
export function SessionDetailSheet({ sessionId, open, onOpenChange }) {
  const query = useQuery({ queryKey: ['sessions', 'detail', sessionId], queryFn: () => sessionsApi.get(sessionId), enabled: open && Boolean(sessionId) });
  const [dialog, setDialog] = useState(null);
  const s = query.data;
  const remove = useApiMutation(() => sessionsApi.remove(sessionId), { success: 'Session deleted', invalidate: SESSION_KEYS, onSuccess: () => onOpenChange(false) });
  const start = useApiMutation(() => sessionsApi.start(sessionId), { success: 'Session started — good luck!', invalidate: SESSION_KEYS });
  const isDraft = s?.plan && s.plan.status !== 'APPROVED';
  const actionable = s && s.type !== 'BREAK' && s.status !== 'COMPLETED' && !isDraft;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent title="Session details" description={s ? formatDate(s.startTime, 'EEEE, d MMMM yyyy') : undefined}>
          {query.isPending ? (
            <div className="p-5">
              <CardSkeleton rows={5} />
            </div>
          ) : query.isError ? (
            <div className="p-5">
              <Notice tone="danger" icon={AlertCircle}>
                {getErrorMessage(query.error)}
              </Notice>
            </div>
          ) : (
            <div className="space-y-5 p-5">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <SessionTypeBadge type={s.type} />
                  <SessionStatusBadge status={s.status} />
                </div>
                <h3 className="font-display text-lg font-semibold">{s.title}</h3>
                {s.subject && <SubjectTag subject={s.subject} className="mt-1" />}
              </div>
              {isDraft && (
                <Notice tone="warning" icon={AlertCircle}>
                  This session is part of a draft plan. Approve the plan to start tracking it.
                </Notice>
              )}
              <div className="divide-y rounded-xl border px-4">
                <DetailRow label="Time">{formatTimeRange(s.startTime, s.endTime)}</DetailRow>
                <DetailRow label="Planned">{formatMinutes(s.durationMinutes)}</DetailRow>
                {s.actualMinutes != null && <DetailRow label="Studied">{formatMinutes(s.actualMinutes)}</DetailRow>}
                {s.chapter && <DetailRow label="Chapter">{s.chapter.title}</DetailRow>}
                {s.topic && <DetailRow label="Topic">{s.topic.title}</DetailRow>}
                {s.plan && <DetailRow label="Plan">{s.plan.title}</DetailRow>}
                {s.rescheduledFrom && <DetailRow label="Rescheduled from">{formatDate(s.rescheduledFrom.startTime, 'd MMM, HH:mm')}</DetailRow>}
                {s.rescheduledTo?.length > 0 && <DetailRow label="Moved to">{s.rescheduledTo.map((r) => formatDate(r.startTime, 'd MMM, HH:mm')).join(', ')}</DetailRow>}
                {s.focusSessions?.length > 0 && <DetailRow label="Focus timers">{formatMinutes(s.focusSessions.reduce((m, f) => m + (f.actualMinutes || 0), 0))}</DetailRow>}
              </div>
              {s.notes && (
                <div>
                  <p className="text-label mb-1">Notes</p>
                  <p className="text-muted-foreground text-sm whitespace-pre-wrap">{s.notes}</p>
                </div>
              )}
              <Separator />
              <div className="grid grid-cols-2 gap-2">
                {actionable && s.status !== 'IN_PROGRESS' && s.status === 'SCHEDULED' && (
                  <Button onClick={() => start.mutate()} loading={start.isPending}>
                    <Play /> Start
                  </Button>
                )}
                {actionable && (
                  <Button variant="success" onClick={() => setDialog('complete')}>
                    <CheckCircle2 /> Complete
                  </Button>
                )}
                {actionable && (
                  <Button variant="outline" onClick={() => setDialog('incomplete')}>
                    <XCircle /> Incomplete
                  </Button>
                )}
                {actionable && (
                  <Button variant="outline" asChild>
                    <Link to={`/focus?session=${s.id}`}>
                      <Timer /> Focus timer
                    </Link>
                  </Button>
                )}
                {(s.status === 'MISSED' || s.status === 'INCOMPLETE') && (
                  <Button variant="soft" asChild className="col-span-2">
                    <Link to="/planner?tab=reschedule">
                      <CalendarClock /> Reschedule
                    </Link>
                  </Button>
                )}
                {s.topicId && (
                  <Button variant="outline" asChild>
                    <Link to={`/subjects/${s.subjectId}?topic=${s.topicId}`}>
                      <BookOpen /> Topic
                    </Link>
                  </Button>
                )}
                {s.status !== 'COMPLETED' && (
                  <Button variant="outline" onClick={() => setDialog('edit')}>
                    <Pencil /> Edit
                  </Button>
                )}
                <Button variant="ghost" className="text-destructive-foreground" onClick={() => setDialog('delete')}>
                  <Trash2 /> Delete
                </Button>
              </div>
              <p className="text-caption flex items-center gap-1.5">
                <Clock className="size-3.5" /> Times shown in your device’s time zone.
              </p>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {s && (
        <>
          <CompleteSessionDialog session={s} open={dialog === 'complete'} onOpenChange={(o) => !o && setDialog(null)} />
          <IncompleteSessionDialog session={s} open={dialog === 'incomplete'} onOpenChange={(o) => !o && setDialog(null)} />
          <SessionFormDialog session={s} open={dialog === 'edit'} onOpenChange={(o) => !o && setDialog(null)} />
          <ConfirmDialog
            open={dialog === 'delete'}
            onOpenChange={(o) => !o && setDialog(null)}
            title="Delete this session?"
            description={`“${s.title}” will be removed from your timetable. Logged study time is kept.`}
            confirmLabel="Delete session"
            onConfirm={() => remove.mutateAsync()}
          />
        </>
      )}
    </>
  );
}
