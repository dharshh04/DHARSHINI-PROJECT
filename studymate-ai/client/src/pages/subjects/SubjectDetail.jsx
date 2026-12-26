import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Bot, BookOpen, CheckCircle2, ChevronDown, Clock, ExternalLink, GraduationCap, Layers, Link2, MoreVertical, Pencil, Plus, Trash2, ClipboardCheck, Circle, Target, FileText } from 'lucide-react';
import { subjectsApi, topicsApi, chaptersApi, examsApi } from '@/services';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from '@/components/ui/menu';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/states';
import { LevelBadge, ProgressBadge, StatCard, useSubjectColor, ProgressRing } from '@/components/common/display';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { ChapterFormDialog, ExamFormDialog, SubjectFormDialog, TopicFormDialog } from '@/components/syllabus/forms';
import { useCrumbLabel } from '@/components/layout/crumbs';
import { useApiMutation } from '@/hooks';
import { countdown, formatDate, formatMinutes } from '@/utils/format';
import { cn } from '@/utils/cn';

const KEYS = ['subjects', 'analytics', 'planner', 'topics', 'chapters', 'exams'];

function TopicRow({ topic: t, highlighted, onEdit, onDelete, subjectId }) {
  const toggle = useApiMutation((status) => topicsApi.update(t.id, { status }), { invalidate: KEYS, success: (d) => (d.status === 'COMPLETED' ? `“${t.title}” completed` : undefined) });
  const setStatus = useApiMutation((status) => topicsApi.update(t.id, { status }), { invalidate: KEYS });
  const done = t.status === 'COMPLETED';
  const resources = Array.isArray(t.resources) ? t.resources : [];
  return (
    <li id={`topic-${t.id}`} className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors', highlighted ? 'bg-primary/8 ring-primary/30 ring-2' : 'hover:bg-muted/60')}>
      <Tooltip content={done ? 'Mark as not completed' : 'Mark as completed'}>
        <button type="button" onClick={() => toggle.mutate(done ? 'IN_PROGRESS' : 'COMPLETED')} disabled={toggle.isPending} className="text-muted-foreground hover:text-success cursor-pointer disabled:opacity-50" aria-label={done ? `Mark ${t.title} as not completed` : `Mark ${t.title} as completed`} aria-pressed={done}>
          {done ? <CheckCircle2 className="text-success size-5" /> : <Circle className="size-5" />}
        </button>
      </Tooltip>
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 cursor-pointer text-left">
        <p className={cn('truncate text-sm font-medium', done && 'text-muted-foreground line-through decoration-1')}>{t.title}</p>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          <span>Mastery {t.mastery}%</span>
          {t.estimatedMinutes && <span>{formatMinutes(t.estimatedMinutes, { short: true })}</span>}
          {resources.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <Link2 className="size-3" /> {resources.length}
            </span>
          )}
          {t.lastStudiedAt && <span>Studied {formatDate(t.lastStudiedAt, 'd MMM')}</span>}
        </div>
      </button>
      <div className="hidden w-24 sm:block">
        <Progress value={t.mastery} className="h-1.5" label={`${t.title} mastery`} />
      </div>
      <LevelBadge value={t.difficulty} className="hidden md:inline-flex" />
      <ProgressBadge status={t.status} className="hidden lg:inline-flex" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${t.title}`}>
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-52">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil /> Edit topic
          </DropdownMenuItem>
          {['NOT_STARTED', 'IN_PROGRESS', 'NEEDS_REVISION']
            .filter((s) => s !== t.status)
            .map((s) => (
              <DropdownMenuItem key={s} onSelect={() => setStatus.mutate(s)}>
                <Target /> Mark {s === 'NOT_STARTED' ? 'not started' : s === 'IN_PROGRESS' ? 'in progress' : 'needs revision'}
              </DropdownMenuItem>
            ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to={`/assistant?topic=${encodeURIComponent(t.title)}&subjectId=${subjectId}&topicId=${t.id}`}>
              <Bot /> Ask the AI tutor
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to={`/quizzes?new=1&subjectId=${subjectId}&topicId=${t.id}`}>
              <ClipboardCheck /> Quiz me on this
            </Link>
          </DropdownMenuItem>
          {resources.map((r, i) => (
            <DropdownMenuItem key={i} asChild>
              <a href={r.url} target="_blank" rel="noreferrer noopener">
                <ExternalLink /> {r.title}
              </a>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={onDelete}>
            <Trash2 /> Delete topic
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function ChapterCard({ chapter: c, color, open, onToggle, highlightTopic, onEditChapter, onDeleteChapter, onAddTopic, onEditTopic, onDeleteTopic, subjectId }) {
  const done = c.topics.filter((t) => t.status === 'COMPLETED').length;
  const progress = c.topics.length ? Math.round((done / c.topics.length) * 100) : c.status === 'COMPLETED' ? 100 : 0;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 p-4">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left" aria-expanded={open}>
          <ChevronDown className={cn('text-muted-foreground size-4 shrink-0 transition-transform', !open && '-rotate-90')} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{c.title}</p>
            <p className="text-muted-foreground text-xs">
              {c.topics.length ? `${done}/${c.topics.length} topics` : 'No topics yet'} · ~{c.estimatedHours} h
            </p>
          </div>
        </button>
        <div className="hidden w-32 sm:block">
          <Progress value={progress} indicatorStyle={{ background: color }} label={`${c.title} progress`} />
        </div>
        <ProgressBadge status={c.status} className="hidden md:inline-flex" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.title}`}>
              <MoreVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={onAddTopic}>
              <Plus /> Add topic
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onEditChapter}>
              <Pencil /> Edit chapter
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={onDeleteChapter}>
              <Trash2 /> Delete chapter
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {open && (
        <div className="border-t px-2 py-2">
          {c.topics.length === 0 ? (
            <div className="text-muted-foreground flex items-center justify-between gap-3 px-3 py-3 text-sm">
              Break this chapter into topics so the planner can schedule them one by one.
              <Button size="sm" variant="outline" onClick={onAddTopic}>
                <Plus /> Add topic
              </Button>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {c.topics.map((t) => (
                <TopicRow key={t.id} topic={t} subjectId={subjectId} highlighted={highlightTopic === t.id} onEdit={() => onEditTopic(t)} onDelete={() => onDeleteTopic(t)} />
              ))}
              <li>
                <button type="button" onClick={onAddTopic} className="text-muted-foreground hover:text-primary flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm">
                  <Plus className="size-4" /> Add topic
                </button>
              </li>
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

export default function SubjectDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const highlightTopic = Number(params.get('topic')) || null;
  const q = useQuery({ queryKey: ['subjects', Number(id)], queryFn: () => subjectsApi.get(id) });
  const color = useSubjectColor()(q.data?.color);
  useCrumbLabel(q.data?.name);
  const [openIds, setOpenIds] = useState(() => new Set());
  const [dialog, setDialog] = useState(null); // { type, item?, chapterId? }
  const confirm = useConfirm();

  const removeSubject = useApiMutation(() => subjectsApi.remove(id), { success: 'Subject deleted', invalidate: [...KEYS, 'sessions'], onSuccess: () => navigate('/subjects') });
  const removeChapter = useApiMutation((cid) => chaptersApi.remove(cid), { success: 'Chapter deleted', invalidate: KEYS });
  const removeTopic = useApiMutation((tid) => topicsApi.remove(tid), { success: 'Topic deleted', invalidate: KEYS });
  const removeExam = useApiMutation((eid) => examsApi.remove(eid), { success: 'Exam deleted', invalidate: KEYS });

  // Open the chapter holding ?topic= and scroll to it; otherwise open the first unfinished chapter.
  useEffect(() => {
    if (!q.data) return;
    const target = highlightTopic && q.data.chapters.find((c) => c.topics.some((t) => t.id === highlightTopic));
    if (target) {
      setOpenIds((s) => new Set(s).add(target.id));
      setTimeout(() => document.getElementById(`topic-${highlightTopic}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    } else if (openIds.size === 0) {
      const first = q.data.chapters.find((c) => c.status !== 'COMPLETED') ?? q.data.chapters[0];
      if (first) setOpenIds(new Set([first.id]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, highlightTopic]);

  const resources = useMemo(() => (q.data?.chapters ?? []).flatMap((c) => c.topics.flatMap((t) => (Array.isArray(t.resources) ? t.resources.map((r) => ({ ...r, topic: t.title })) : []))), [q.data]);

  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} title="Could not load this subject" />;
  const s = q.data;
  const toggle = (cid) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      next.has(cid) ? next.delete(cid) : next.add(cid);
      return next;
    });
  const upcomingExams = s.exams.filter((e) => new Date(e.examDate) >= new Date());

  return (
    <div className="space-y-6">
      <div>
        <Link to="/subjects" className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1.5 text-sm">
          <ArrowLeft className="size-4" /> All subjects
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <span className="mt-1 flex size-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm" style={{ background: color }}>
              <BookOpen className="size-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-page-title truncate">{s.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <LevelBadge value={s.difficulty} />
                <LevelBadge value={s.priority} prefix="Priority" />
                {s.targetDate && <span className="text-muted-foreground text-xs">Target: {formatDate(s.targetDate)}</span>}
              </div>
              {s.description && <p className="text-muted-foreground mt-2 max-w-2xl text-sm">{s.description}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to={`/assistant?subjectId=${s.id}`}>
                <Bot /> Ask tutor
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/quizzes?new=1&subjectId=${s.id}`}>
                <ClipboardCheck /> Quiz
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Subject actions">
                  <MoreVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setDialog({ type: 'subject' })}>
                  <Pencil /> Edit subject
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to={`/notes?subjectId=${s.id}`}>
                    <FileText /> Upload notes
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  onSelect={() =>
                    confirm.ask({
                      title: `Delete ${s.name}?`,
                      description: 'Its chapters, topics and planned sessions are deleted. Exams, quizzes, flashcards and documents are kept but unlinked.',
                      confirmLabel: 'Delete subject',
                      onConfirm: () => removeSubject.mutateAsync(),
                    })
                  }
                >
                  <Trash2 /> Delete subject
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-4 p-5">
          <ProgressRing value={s.progress} size={68} color={color} label="Completion" />
          <div>
            <p className="text-muted-foreground text-sm font-medium">Completion</p>
            <p className="tabular text-sm">
              <span className="font-semibold">{s.completedTopics}</span>/{s.totalTopics} topics
            </p>
          </div>
        </Card>
        <StatCard label="Average mastery" value={`${s.averageMastery}%`} icon={Target} accent="violet" hint={s.revisionTopics ? `${s.revisionTopics} topic(s) need revision` : 'Based on quizzes and revision'} />
        <StatCard label="Time studied" value={formatMinutes(s.studiedMinutes, { short: true })} icon={Clock} accent="cyan" hint="All logged sessions and focus timers" />
        <StatCard label="Chapters" value={`${s.completedChapters}/${s.totalChapters}`} icon={Layers} accent="success" hint="Completed / total" />
      </div>

      <Tabs defaultValue="chapters">
        <TabsList>
          <TabsTrigger value="chapters">
            <Layers /> Chapters & topics
          </TabsTrigger>
          <TabsTrigger value="exams">
            <GraduationCap /> Exams ({upcomingExams.length})
          </TabsTrigger>
          <TabsTrigger value="resources">
            <Link2 /> Resources ({resources.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="chapters" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground text-sm">Tick topics off as you finish them — the planner and analytics update automatically.</p>
            <div className="flex gap-2">
              {s.chapters.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setOpenIds(openIds.size === s.chapters.length ? new Set() : new Set(s.chapters.map((c) => c.id)))}>
                  {openIds.size === s.chapters.length ? 'Collapse all' : 'Expand all'}
                </Button>
              )}
              <Button size="sm" onClick={() => setDialog({ type: 'chapter' })}>
                <Plus /> Add chapter
              </Button>
            </div>
          </div>
          {s.chapters.length === 0 ? (
            <Card>
              <EmptyState
                icon={Layers}
                title="No chapters yet"
                description="Add chapters and topics, or import them from a syllabus file with AI."
                action={
                  <>
                    <Button onClick={() => setDialog({ type: 'chapter' })}>
                      <Plus /> Add chapter
                    </Button>
                    <Button variant="outline" asChild>
                      <Link to="/syllabus?tab=analyzer">Import syllabus</Link>
                    </Button>
                  </>
                }
              />
            </Card>
          ) : (
            s.chapters.map((c) => (
              <ChapterCard
                key={c.id}
                chapter={c}
                color={color}
                subjectId={s.id}
                open={openIds.has(c.id)}
                onToggle={() => toggle(c.id)}
                highlightTopic={highlightTopic}
                onAddTopic={() => setDialog({ type: 'topic', chapterId: c.id })}
                onEditChapter={() => setDialog({ type: 'chapter', item: c })}
                onDeleteChapter={() =>
                  confirm.ask({
                    title: `Delete “${c.title}”?`,
                    description: `This deletes the chapter and its ${c.topics.length} topic(s). Planned sessions for them stay but lose the link.`,
                    confirmLabel: 'Delete chapter',
                    onConfirm: () => removeChapter.mutateAsync(c.id),
                  })
                }
                onEditTopic={(t) => setDialog({ type: 'topic', item: t, chapterId: c.id })}
                onDeleteTopic={(t) =>
                  confirm.ask({
                    title: `Delete “${t.title}”?`,
                    description: 'The topic is removed from this chapter. Your quiz attempts and logged study time are kept.',
                    confirmLabel: 'Delete topic',
                    onConfirm: () => removeTopic.mutateAsync(t.id),
                  })
                }
              />
            ))
          )}
        </TabsContent>

        <TabsContent value="exams">
          <Card>
            <CardHeaderRow
              title="Exams for this subject"
              actions={
                <Button size="sm" onClick={() => setDialog({ type: 'exam' })}>
                  <Plus /> Add exam
                </Button>
              }
            />
            <CardContent>
              {s.exams.length === 0 ? (
                <EmptyState compact icon={GraduationCap} title="No exams yet" description="Adding exam dates lets the planner reserve revision and mock-test time." />
              ) : (
                <ul className="divide-y">
                  {s.exams.map((e) => {
                    const past = new Date(e.examDate) < new Date();
                    return (
                      <li key={e.id} className={cn('flex items-center gap-3 py-3', past && 'opacity-60')}>
                        <GraduationCap className="text-violet size-5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{e.title}</p>
                          <p className="text-muted-foreground text-xs">
                            {formatDate(e.examDate, 'EEE d MMM yyyy, HH:mm')}
                            {e.location ? ` · ${e.location}` : ''}
                            {e.targetScore != null ? ` · target ${e.targetScore}%` : ''}
                          </p>
                        </div>
                        <span className="text-sm font-semibold whitespace-nowrap">{past ? 'Done' : countdown(e.examDate)}</span>
                        <Button variant="ghost" size="icon-sm" onClick={() => setDialog({ type: 'exam', item: e })} aria-label={`Edit ${e.title}`}>
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${e.title}`}
                          onClick={() => confirm.ask({ title: `Delete “${e.title}”?`, description: 'The exam is removed. Your next study plan will no longer prioritise it.', confirmLabel: 'Delete exam', onConfirm: () => removeExam.mutateAsync(e.id) })}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="resources">
          <Card>
            <CardContent className="pt-5 sm:pt-6">
              {resources.length === 0 ? (
                <EmptyState compact icon={Link2} title="No resources yet" description="Add links (videos, articles, past papers) to any topic and they’ll be collected here." />
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {resources.map((r, i) => (
                    <li key={i}>
                      <a href={r.url} target="_blank" rel="noreferrer noopener" className="hover:border-primary/40 flex items-center gap-3 rounded-xl border p-3 transition-colors">
                        <ExternalLink className="text-primary size-4 shrink-0" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{r.title}</span>
                          <span className="text-muted-foreground block truncate text-xs">{r.topic}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <SubjectFormDialog open={dialog?.type === 'subject'} onOpenChange={(o) => !o && setDialog(null)} subject={s} />
      <ChapterFormDialog open={dialog?.type === 'chapter'} onOpenChange={(o) => !o && setDialog(null)} chapter={dialog?.item} subjectId={s.id} />
      <TopicFormDialog open={dialog?.type === 'topic'} onOpenChange={(o) => !o && setDialog(null)} topic={dialog?.item} chapterId={dialog?.chapterId} />
      <ExamFormDialog open={dialog?.type === 'exam'} onOpenChange={(o) => !o && setDialog(null)} exam={dialog?.item} defaultSubjectId={s.id} />
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}
