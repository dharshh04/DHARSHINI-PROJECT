import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, BookOpen, FileText, Sparkles, Info } from 'lucide-react';
import { quizzesApi, subjectsApi, documentsApi } from '@/services';
import { getErrorMessage, getErrorDetails } from '@/services/api';
import { useApiMutation, useSubjects } from '@/hooks';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, FormField } from '@/components/ui/input';
import { Checkbox, Segmented, Select, Slider } from '@/components/ui/controls';
import { Notice } from '@/components/common/states';
import { QUESTION_TYPES } from '@/utils/constants';

export function QuizGenerator({ open, onOpenChange, initial }) {
  const navigate = useNavigate();
  const { data: subjects = [] } = useSubjects({ enabled: open });
  const docs = useQuery({ queryKey: ['documents', 'list', null], queryFn: () => documentsApi.list(), enabled: open });
  const [f, setF] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setF({
      source: initial?.documentId ? 'document' : 'subject',
      subjectId: initial?.subjectId ?? null,
      chapterId: initial?.chapterId ?? null,
      topicId: initial?.topicId ?? null,
      documentId: initial?.documentId ?? null,
      difficulty: 'MEDIUM',
      count: 10,
      durationMinutes: 15,
      types: ['MCQ', 'TRUE_FALSE'],
    });
  }, [open, initial]);

  const subject = useQuery({ queryKey: ['subjects', f?.subjectId], queryFn: () => subjectsApi.get(f.subjectId), enabled: open && Boolean(f?.subjectId) });
  const chapters = useMemo(() => subject.data?.chapters ?? [], [subject.data]);
  const topics = useMemo(() => (f?.chapterId ? chapters.find((c) => c.id === f.chapterId)?.topics ?? [] : chapters.flatMap((c) => c.topics)), [chapters, f?.chapterId]);
  const readyDocs = (docs.data ?? []).filter((d) => d.status === 'READY');

  const generate = useApiMutation((body) => quizzesApi.generate(body), {
    error: false,
    invalidate: ['quizzes'],
    success: (q) => `Quiz ready with ${q.questionCount} questions`,
    onSuccess: (quiz) => {
      onOpenChange(false);
      navigate(`/quizzes/${quiz.id}`);
    },
    onError: (err) => {
      const d = getErrorDetails(err);
      setError(Array.isArray(d) && d.length ? d.map((x) => x.message).join(' · ') : getErrorMessage(err));
    },
  });

  if (!f) return null;
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const valid = f.types.length > 0 && (f.source === 'subject' ? f.subjectId : f.documentId);

  const submit = () => {
    setError('');
    const body = {
      difficulty: f.difficulty,
      count: f.count,
      durationMinutes: Number(f.durationMinutes),
      types: f.types,
      ...(f.source === 'subject' ? { subjectId: f.subjectId, chapterId: f.chapterId ?? undefined, topicId: f.topicId ?? undefined } : { documentId: f.documentId, subjectId: readyDocs.find((d) => d.id === f.documentId)?.subjectId ?? undefined }),
    };
    generate.mutate(body);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !generate.isPending && onOpenChange(o)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Generate a quiz</DialogTitle>
          <DialogDescription>AI writes questions from your syllabus or an uploaded document. Answers stay hidden until you submit.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <Segmented
            aria-label="Quiz source"
            value={f.source}
            onChange={(v) => set({ source: v })}
            options={[
              { value: 'subject', label: 'From a subject' },
              { value: 'document', label: 'From a document' },
            ]}
          />
          {f.source === 'subject' ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Subject" htmlFor="qs">
                <Select id="qs" value={f.subjectId ? String(f.subjectId) : null} onValueChange={(v) => set({ subjectId: Number(v), chapterId: null, topicId: null })} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} placeholder="Choose a subject" />
              </FormField>
              <FormField label="Chapter (optional)" htmlFor="qc">
                <Select id="qc" allowNone noneLabel="All chapters" disabled={!f.subjectId} value={f.chapterId ? String(f.chapterId) : null} onValueChange={(v) => set({ chapterId: v ? Number(v) : null, topicId: null })} options={chapters.map((c) => ({ value: String(c.id), label: c.title }))} />
              </FormField>
              <FormField label="Topic (optional)" htmlFor="qt">
                <Select id="qt" allowNone noneLabel="All topics" disabled={!f.subjectId || !topics.length} value={f.topicId ? String(f.topicId) : null} onValueChange={(v) => set({ topicId: v ? Number(v) : null })} options={topics.map((t) => ({ value: String(t.id), label: t.title }))} />
              </FormField>
              {!subjects.length && (
                <Notice tone="info" icon={BookOpen} className="sm:col-span-3">
                  Add a subject first, or switch to “From a document”.
                </Notice>
              )}
            </div>
          ) : (
            <FormField label="Document" htmlFor="qd" hint={!readyDocs.length && docs.isSuccess ? 'Upload a document in the Notes Generator first.' : 'Questions are written only from this document’s text.'}>
              <Select id="qd" value={f.documentId ? String(f.documentId) : null} onValueChange={(v) => set({ documentId: Number(v) })} options={readyDocs.map((d) => ({ value: String(d.id), label: d.originalName }))} placeholder={docs.isPending ? 'Loading…' : 'Choose a document'} disabled={!readyDocs.length} />
            </FormField>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <FormField label="Difficulty">
              <Segmented
                size="sm"
                aria-label="Difficulty"
                value={f.difficulty}
                onChange={(v) => set({ difficulty: v })}
                options={[
                  { value: 'EASY', label: 'Easy' },
                  { value: 'MEDIUM', label: 'Medium' },
                  { value: 'HARD', label: 'Hard' },
                  { value: 'MIXED', label: 'Mixed' },
                ]}
              />
            </FormField>
            <FormField label="Time limit (minutes)" htmlFor="qdur">
              <Input id="qdur" type="number" min={1} max={180} value={f.durationMinutes} onChange={(e) => set({ durationMinutes: e.target.value })} />
            </FormField>
            <FormField label={`Number of questions: ${f.count}`} className="sm:col-span-2">
              <Slider min={3} max={30} step={1} value={[f.count]} onValueChange={([v]) => set({ count: v })} aria-label="Number of questions" />
            </FormField>
          </div>

          <div>
            <p className="text-label mb-2">Question types</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {QUESTION_TYPES.map((t) => {
                const on = f.types.includes(t.value);
                return (
                  <label key={t.value} className="hover:bg-muted/50 flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm">
                    <Checkbox checked={on} onCheckedChange={(v) => set({ types: v ? [...f.types, t.value] : f.types.filter((x) => x !== t.value) })} />
                    {t.label}
                  </label>
                );
              })}
            </div>
            {!f.types.length && <p className="text-destructive-foreground mt-1.5 text-xs">Pick at least one question type.</p>}
          </div>

          {error && (
            <Notice tone="danger" icon={AlertCircle}>
              {error}
            </Notice>
          )}
          {generate.isPending && (
            <Notice tone="info" icon={Info}>
              Writing and checking {f.count} questions — this can take up to a minute.
            </Notice>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={generate.isPending}>
            Cancel
          </Button>
          <Button variant="gradient" onClick={submit} disabled={!valid} loading={generate.isPending}>
            {!generate.isPending && (f.source === 'document' ? <FileText /> : <Sparkles />)} Generate quiz
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

