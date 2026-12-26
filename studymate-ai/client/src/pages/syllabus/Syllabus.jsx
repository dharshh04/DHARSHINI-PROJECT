import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueries } from '@tanstack/react-query';
import { ChevronRight, FileUp, GraduationCap, ListTree, Pencil, Plus, Sparkles, Trash2, UploadCloud, Wand2, AlertCircle, Info, CheckCircle2, Lightbulb, X, FileText } from 'lucide-react';
import { syllabusApi, subjectsApi, examsApi } from '@/services';
import { getErrorMessage, getErrorCode } from '@/services/api';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Checkbox, Progress, Select, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { PageHeader, EmptyState, ErrorState, ListSkeleton, Notice } from '@/components/common/states';
import { ProgressBadge, useSubjectColor } from '@/components/common/display';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { ExamFormDialog } from '@/components/syllabus/forms';
import { useApiMutation, useSubjects } from '@/hooks';
import { DIFFICULTIES, PRIORITIES } from '@/utils/constants';
import { countdown, formatDate, formatBytes } from '@/utils/format';
import { cn } from '@/utils/cn';

function SyllabusTree() {
  const subjects = useSubjects();
  const details = useQueries({ queries: (subjects.data ?? []).map((s) => ({ queryKey: ['subjects', s.id], queryFn: () => subjectsApi.get(s.id) })) });
  const colorOf = useSubjectColor();
  const [open, setOpen] = useState(() => new Set());
  if (subjects.isPending) return <ListSkeleton count={4} />;
  if (subjects.isError) return <ErrorState error={subjects.error} onRetry={subjects.refetch} />;
  if (!subjects.data.length)
    return (
      <Card>
        <EmptyState
          icon={ListTree}
          title="Your syllabus is empty"
          description="Add subjects manually or upload a syllabus document for AI to structure."
          action={
            <Button asChild>
              <Link to="/subjects">Add subjects</Link>
            </Button>
          }
        />
      </Card>
    );
  return (
    <div className="space-y-3">
      {subjects.data.map((s, i) => {
        const d = details[i]?.data;
        const isOpen = open.has(s.id);
        return (
          <Card key={s.id} className="overflow-hidden">
            <button
              type="button"
              onClick={() => setOpen((p) => (p.has(s.id) ? new Set([...p].filter((x) => x !== s.id)) : new Set(p).add(s.id)))}
              className="hover:bg-muted/40 flex w-full cursor-pointer items-center gap-3 p-4 text-left"
              aria-expanded={isOpen}
            >
              <ChevronRight className={cn('text-muted-foreground size-4 transition-transform', isOpen && 'rotate-90')} />
              <span className="size-3 rounded-full" style={{ background: colorOf(s.color) }} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{s.name}</span>
                <span className="text-muted-foreground text-xs">
                  {s.totalChapters} chapters · {s.totalTopics} topics · {s.progress}% complete
                </span>
              </span>
              <div className="hidden w-40 sm:block">
                <Progress value={s.progress} indicatorStyle={{ background: colorOf(s.color) }} label={`${s.name} progress`} />
              </div>
            </button>
            {isOpen && (
              <div className="border-t px-4 py-3">
                {!d ? (
                  details[i]?.isError ? <p className="text-destructive-foreground text-sm">Could not load chapters.</p> : <ListSkeleton count={2} />
                ) : d.chapters.length === 0 ? (
                  <p className="text-muted-foreground py-2 text-sm">
                    No chapters yet.{' '}
                    <Link to={`/subjects/${s.id}`} className="text-primary font-medium hover:underline">
                      Add some
                    </Link>
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {d.chapters.map((c, ci) => (
                      <li key={c.id}>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground tabular w-6 text-xs">{ci + 1}.</span>
                          <Link to={`/subjects/${s.id}`} className="hover:text-primary min-w-0 flex-1 truncate text-sm font-semibold">
                            {c.title}
                          </Link>
                          <ProgressBadge status={c.status} />
                        </div>
                        {c.topics.length > 0 && (
                          <ul className="mt-1.5 ml-8 flex flex-wrap gap-1.5">
                            {c.topics.map((t) => (
                              <li key={t.id}>
                                <Link
                                  to={`/subjects/${s.id}?topic=${t.id}`}
                                  className={cn('hover:border-primary/50 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition-colors', t.status === 'COMPLETED' && 'bg-success/8 border-success/30', t.status === 'NEEDS_REVISION' && 'bg-warning/10 border-warning/30')}
                                >
                                  {t.status === 'COMPLETED' && <CheckCircle2 className="text-success-foreground size-3" />}
                                  {t.title}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function ExamsTab() {
  const q = useQuery({ queryKey: ['exams', 'all'], queryFn: () => examsApi.list() });
  const [editing, setEditing] = useState(null);
  const confirm = useConfirm();
  const remove = useApiMutation((id) => examsApi.remove(id), { success: 'Exam deleted', invalidate: ['exams', 'analytics', 'subjects'] });
  const colorOf = useSubjectColor();
  const now = new Date();
  const upcoming = (q.data ?? []).filter((e) => new Date(e.examDate) >= now);
  const past = (q.data ?? []).filter((e) => new Date(e.examDate) < now).reverse();

  const Row = ({ e }) => (
    <li className="flex flex-wrap items-center gap-3 py-3 sm:flex-nowrap">
      <div className={cn('flex w-16 shrink-0 flex-col items-center rounded-xl py-2', e.daysRemaining < 0 ? 'bg-muted text-muted-foreground' : e.daysRemaining <= 3 ? 'bg-destructive/10 text-destructive-foreground' : 'bg-primary/10 text-primary')}>
        <span className="text-[10px] font-semibold uppercase">{formatDate(e.examDate, 'MMM')}</span>
        <span className="tabular text-xl leading-none font-bold">{formatDate(e.examDate, 'd')}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{e.title}</p>
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          {e.subject && <span className="size-2 rounded-full" style={{ background: colorOf(e.subject.color) }} />}
          {e.subject?.name ?? 'General'} · {formatDate(e.examDate, 'EEE, HH:mm')}
          {e.location ? ` · ${e.location}` : ''}
        </p>
      </div>
      {e.preparation != null && e.daysRemaining >= 0 && (
        <div className="w-36">
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-muted-foreground">Syllabus done</span>
            <span className="tabular font-semibold">{e.preparation}%</span>
          </div>
          <Progress value={e.preparation} className="h-1.5" label="Syllabus completion" />
        </div>
      )}
      <Badge tone={e.daysRemaining < 0 ? 'neutral' : e.daysRemaining <= 3 ? 'danger' : e.daysRemaining <= 7 ? 'warning' : 'primary'}>{e.daysRemaining < 0 ? 'Finished' : countdown(e.examDate)}</Badge>
      <div className="flex">
        <Button variant="ghost" size="icon-sm" onClick={() => setEditing(e)} aria-label={`Edit ${e.title}`}>
          <Pencil />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${e.title}`} onClick={() => confirm.ask({ title: `Delete “${e.title}”?`, description: 'Future plans will no longer prioritise this exam.', confirmLabel: 'Delete exam', onConfirm: () => remove.mutateAsync(e.id) })}>
          <Trash2 />
        </Button>
      </div>
    </li>
  );

  return (
    <Card>
      <CardHeaderRow
        icon={GraduationCap}
        title="Exam timetable"
        description="Exams drive planner priorities, final-revision blocks and readiness estimates."
        actions={
          <Button size="sm" onClick={() => setEditing({})}>
            <Plus /> Add exam
          </Button>
        }
      />
      <CardContent>
        {q.isPending ? (
          <ListSkeleton count={3} />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : q.data.length === 0 ? (
          <EmptyState compact icon={GraduationCap} title="No exams yet" description="Add your exam dates to get a focused countdown plan." action={<Button size="sm" onClick={() => setEditing({})}><Plus /> Add exam</Button>} />
        ) : (
          <>
            {upcoming.length > 0 ? <ul className="divide-y">{upcoming.map((e) => <Row key={e.id} e={e} />)}</ul> : <p className="text-muted-foreground py-4 text-sm">No upcoming exams.</p>}
            {past.length > 0 && (
              <details className="mt-4">
                <summary className="text-muted-foreground cursor-pointer text-sm font-medium">Past exams ({past.length})</summary>
                <ul className="divide-y opacity-80">{past.map((e) => <Row key={e.id} e={e} />)}</ul>
              </details>
            )}
          </>
        )}
      </CardContent>
      <ExamFormDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} exam={editing?.id ? editing : null} />
      <ConfirmDialog {...confirm.props} />
    </Card>
  );
}

/** Upload → AI extraction → student reviews and picks → merge import (existing data never modified). */
function Analyzer() {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useState(null); // editable copy with `selected` flags
  const [importResult, setImportResult] = useState(null);
  const { data: existingSubjects = [] } = useSubjects();

  const analyze = useApiMutation((f) => syllabusApi.analyze(f), {
    error: false,
    onSuccess: (data) => {
      setResult(data);
      setImportResult(null);
      setDraft(
        data.subjects.map((s) => ({
          ...s,
          selected: true,
          chapters: s.chapters.map((c) => ({ ...c, selected: true, topics: c.topics.map((t) => ({ ...t, selected: !t.exists })) })),
        }))
      );
    },
  });
  const doImport = useApiMutation((body) => syllabusApi.import(body), {
    invalidate: ['subjects', 'chapters', 'topics', 'analytics', 'planner'],
    success: (res) => res.message,
    onSuccess: (res) => {
      setImportResult(res);
      setResult(null);
      setDraft(null);
      setFile(null);
    },
  });

  const pick = (f) => {
    if (!f) return;
    const ok = /\.(pdf|docx|txt)$/i.test(f.name);
    if (!ok) return setFile({ error: 'Choose a PDF, DOCX or TXT file.' });
    if (f.size > 10 * 1024 * 1024) return setFile({ error: 'Files can be at most 10 MB.' });
    setFile(f);
    setResult(null);
    setDraft(null);
  };

  const update = (si, ci, ti, patch) =>
    setDraft((d) =>
      d.map((s, i) => {
        if (i !== si) return s;
        if (ci == null) return { ...s, ...patch };
        return {
          ...s,
          chapters: s.chapters.map((c, j) => {
            if (j !== ci) return c;
            if (ti == null) return { ...c, ...patch };
            return { ...c, topics: c.topics.map((t, k) => (k === ti ? { ...t, ...patch } : t)) };
          }),
        };
      })
    );

  const existingNames = useMemo(() => new Set(existingSubjects.map((s) => s.name.trim().toLowerCase())), [existingSubjects]);
  const payload = useMemo(() => {
    if (!draft) return null;
    return {
      subjects: draft
        .filter((s) => s.selected && s.name.trim())
        .map((s) => ({
          name: s.name.trim(),
          priority: s.priority,
          difficulty: s.difficulty,
          chapters: s.chapters
            .filter((c) => c.selected)
            .map((c) => ({ title: c.title, estimatedHours: c.estimatedHours, difficulty: c.difficulty, topics: c.topics.filter((t) => t.selected).map((t) => ({ title: t.title, difficulty: t.difficulty, subtopics: t.subtopics?.slice(0, 30) })) })),
        })),
    };
  }, [draft]);
  const counts = payload ? { subjects: payload.subjects.length, chapters: payload.subjects.reduce((n, s) => n + s.chapters.length, 0), topics: payload.subjects.reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.topics.length, 0), 0) } : null;
  const errCode = getErrorCode(analyze.error);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeaderRow icon={Wand2} title="AI syllabus analyzer" description="Upload your syllabus. AI extracts subjects, chapters, topics and subtopics — you review everything before anything is saved." />
        <CardContent className="space-y-4">
          <div
            onDragOver={(e) => (e.preventDefault(), setDrag(true))}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={cn('flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors', drag ? 'border-primary bg-primary/5' : 'border-border')}
          >
            <span className="bg-accent text-accent-foreground flex size-12 items-center justify-center rounded-2xl">
              <UploadCloud className="size-6" />
            </span>
            <div>
              <p className="font-semibold">Drop a syllabus file here</p>
              <p className="text-muted-foreground text-sm">PDF, DOCX or TXT · up to 10 MB · text-based PDFs only (no scans)</p>
            </div>
            <input ref={inputRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            <Button variant="outline" onClick={() => inputRef.current?.click()}>
              <FileUp /> Choose file
            </Button>
          </div>
          {file?.error && (
            <Notice tone="danger" icon={AlertCircle}>
              {file.error}
            </Notice>
          )}
          {file && !file.error && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
              <FileText className="text-primary size-5" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-muted-foreground text-xs">{formatBytes(file.size)}</p>
              </div>
              <Button variant="ghost" size="icon-sm" onClick={() => setFile(null)} aria-label="Remove file" disabled={analyze.isPending}>
                <X />
              </Button>
              <Button variant="gradient" onClick={() => analyze.mutate(file)} loading={analyze.isPending}>
                {!analyze.isPending && <Sparkles />} {analyze.isPending ? 'Analysing…' : 'Analyse syllabus'}
              </Button>
            </div>
          )}
          {analyze.isPending && (
            <Notice tone="info" icon={Info}>
              Reading the document and extracting its structure. A short syllabus takes 10–40 seconds; a long one is read in parts and can take up to two minutes.
            </Notice>
          )}
          {analyze.isError && (
            <Notice tone="danger" icon={AlertCircle} title={errCode === 'AI_NOT_CONFIGURED' ? 'AI is not configured' : 'Analysis failed'}>
              {getErrorMessage(analyze.error)}
            </Notice>
          )}
          {importResult && (
            <Notice tone="success" icon={CheckCircle2} title="Import complete" action={<Button size="sm" asChild><Link to="/subjects">View subjects</Link></Button>}>
              {importResult.message}
            </Notice>
          )}
        </CardContent>
      </Card>

      {draft && (
        <Card>
          <CardHeaderRow
            title={`Review: ${result.sourceName}`}
            description="Untick anything you don’t want. Items marked “exists” are already in your syllabus and will not be changed."
            actions={
              <Button onClick={() => doImport.mutate(payload)} loading={doImport.isPending} disabled={!counts.subjects}>
                Import {counts.chapters} chapters · {counts.topics} topics
              </Button>
            }
          />
          <CardContent className="space-y-4">
            {result.truncated && (
              <Notice tone="warning" icon={AlertCircle}>
                {result.coverageNote || 'Only part of this document could be read. Check for missing chapters and add them manually.'}
              </Notice>
            )}
            {result.removedItems > 0 && (
              <Notice tone="info" icon={Info}>
                {result.removedItems === 1 ? '1 topic the AI suggested was' : `${result.removedItems} topics the AI suggested were`} left out because{' '}
                {result.removedItems === 1 ? 'it does' : 'they do'} not appear in your syllabus. Units the syllabus only names, without a topic list, are shown with no
                topics: add them yourself if you need them.
              </Notice>
            )}
            {result.suggestions?.length > 0 && (
              <div className="bg-primary/5 rounded-xl p-4">
                <p className="text-primary flex items-center gap-1.5 text-sm font-semibold">
                  <Lightbulb className="size-4" /> AI study suggestions
                </p>
                <ul className="text-muted-foreground mt-2 list-disc space-y-1 pl-5 text-sm">
                  {result.suggestions.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
            {draft.length === 0 && <EmptyState compact icon={ListTree} title="No structure found" description="The AI could not find subjects or chapters in this file. Try a clearer syllabus document." />}
            {draft.map((s, si) => {
              const exists = existingNames.has(s.name.trim().toLowerCase());
              return (
                <div key={si} className={cn('rounded-xl border', !s.selected && 'opacity-60')}>
                  <div className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-t-xl border-b p-3">
                    <Checkbox checked={s.selected} onCheckedChange={(v) => update(si, null, null, { selected: v === true })} aria-label={`Include ${s.name}`} />
                    <Input value={s.name} onChange={(e) => update(si, null, null, { name: e.target.value })} className="h-9 max-w-xs font-semibold" aria-label="Subject name" />
                    <Badge tone={exists ? 'neutral' : 'success'}>{exists ? 'Exists — new items are merged in' : 'New subject'}</Badge>
                    <div className="ml-auto flex gap-2">
                      <div className="w-32">
                        <Select value={s.priority} onValueChange={(v) => update(si, null, null, { priority: v })} options={PRIORITIES} aria-label="Priority" className="h-9" />
                      </div>
                      <div className="w-32">
                        <Select value={s.difficulty} onValueChange={(v) => update(si, null, null, { difficulty: v })} options={DIFFICULTIES} aria-label="Difficulty" className="h-9" />
                      </div>
                    </div>
                  </div>
                  <ul className="divide-y">
                    {s.chapters.map((c, ci) => (
                      <li key={ci} className="p-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <Checkbox checked={c.selected} disabled={!s.selected} onCheckedChange={(v) => update(si, ci, null, { selected: v === true })} aria-label={`Include ${c.title}`} />
                          <span className="min-w-0 flex-1 text-sm font-semibold">{c.title}</span>
                          {c.exists && <Badge>exists</Badge>}
                          <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
                            Hours
                            <Input type="number" min={0.25} max={500} step={0.5} value={c.estimatedHours ?? ''} onChange={(e) => update(si, ci, null, { estimatedHours: e.target.value === '' ? undefined : Number(e.target.value) })} className="h-8 w-20" />
                          </label>
                        </div>
                        {c.topics.length > 0 && (
                          <ul className="mt-2 ml-7 grid gap-1 sm:grid-cols-2">
                            {c.topics.map((t, ti) => (
                              <li key={ti} className="flex items-start gap-2 text-sm">
                                <Checkbox className="mt-0.5" checked={t.selected} disabled={!s.selected || !c.selected || t.exists} onCheckedChange={(v) => update(si, ci, ti, { selected: v === true })} aria-label={`Include ${t.title}`} />
                                <span className={cn('min-w-0', t.exists && 'text-muted-foreground')}>
                                  {t.title}
                                  {t.exists && <span className="ml-1 text-xs">(exists)</span>}
                                  {t.subtopics?.length > 0 && <span className="text-muted-foreground block text-xs">{t.subtopics.join(' · ')}</span>}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function Syllabus() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'tree';
  return (
    <div>
      <PageHeader icon={ListTree} title="Syllabus" description="Your full syllabus structure, exam timetable and the AI syllabus importer." />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="tree">
            <ListTree /> Structure
          </TabsTrigger>
          <TabsTrigger value="exams">
            <GraduationCap /> Exams
          </TabsTrigger>
          <TabsTrigger value="analyzer">
            <Wand2 /> AI analyzer
          </TabsTrigger>
        </TabsList>
        <TabsContent value="tree">
          <SyllabusTree />
        </TabsContent>
        <TabsContent value="exams">
          <ExamsTab />
        </TabsContent>
        <TabsContent value="analyzer">
          <Analyzer />
        </TabsContent>
      </Tabs>
    </div>
  );
}
