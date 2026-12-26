import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, Clock, FileText, ListChecks, MoreVertical, Play, Sparkles, Trash2, Trophy, BarChart3 } from 'lucide-react';
import { quizzesApi } from '@/services';
import { useApiMutation, useSubjects } from '@/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/menu';
import { PageHeader, EmptyState, ErrorState, GridSkeleton } from '@/components/common/states';
import { LevelBadge, SubjectTag, StatCard } from '@/components/common/display';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { QuizGenerator } from './QuizGenerator';
import { timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const scoreTone = (p) => (p >= 80 ? 'text-success-foreground' : p >= 50 ? 'text-warning-foreground' : 'text-destructive-foreground');

export default function Quizzes() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState(null);
  const { data: subjects = [] } = useSubjects();
  const q = useQuery({ queryKey: ['quizzes', 'list', filter], queryFn: () => quizzesApi.list(filter ? { subjectId: filter } : {}) });
  const confirm = useConfirm();
  const remove = useApiMutation((id) => quizzesApi.remove(id), { success: 'Quiz deleted', invalidate: ['quizzes', 'analytics'] });

  const generatorOpen = params.get('new') === '1';
  const paramKey = params.toString();
  const initial = useMemo(
    () =>
      generatorOpen
        ? { subjectId: Number(params.get('subjectId')) || null, topicId: Number(params.get('topicId')) || null, chapterId: Number(params.get('chapterId')) || null, documentId: Number(params.get('documentId')) || null }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paramKey]
  );
  const openGenerator = (o) => setParams(o ? { new: '1' } : {}, { replace: true });

  const attempted = (q.data ?? []).filter((x) => x.attemptCount > 0);
  const avgBest = attempted.length ? Math.round(attempted.reduce((s, x) => s + x.bestPercentage, 0) / attempted.length) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ClipboardCheck}
        title="Quiz Center"
        description="Test yourself with AI-generated quizzes. Results update your topic mastery and weak-topic analysis."
        actions={
          <Button variant="gradient" onClick={() => openGenerator(true)}>
            <Sparkles /> Generate quiz
          </Button>
        }
      />

      {q.isSuccess && q.data.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Quizzes" value={q.data.length} icon={ListChecks} />
          <StatCard label="Attempted" value={attempted.length} icon={Play} accent="violet" />
          <StatCard label="Average best score" value={avgBest != null ? `${avgBest}%` : '—'} icon={Trophy} accent="success" />
        </div>
      )}

      <div className="flex justify-end">
        <div className="w-52">
          <Select allowNone noneLabel="All subjects" value={filter ? String(filter) : null} onValueChange={(v) => setFilter(v ? Number(v) : null)} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} aria-label="Filter by subject" />
        </div>
      </div>

      {q.isPending ? (
        <GridSkeleton count={6} itemClassName="h-44" />
      ) : q.isError ? (
        <Card>
          <ErrorState error={q.error} onRetry={q.refetch} />
        </Card>
      ) : q.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={ClipboardCheck}
            title={filter ? 'No quizzes for this subject' : 'No quizzes yet'}
            description="Generate a quiz from any subject, chapter, topic or uploaded document."
            action={
              <Button variant="gradient" onClick={() => openGenerator(true)}>
                <Sparkles /> Generate your first quiz
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.map((quiz) => (
            <Card key={quiz.id} interactive className="relative flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/quizzes/${quiz.id}`} className="hover:text-primary line-clamp-2 min-w-0 font-semibold after:absolute after:inset-0">
                  {quiz.title}
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" className="relative z-10" aria-label={`Actions for ${quiz.title}`}>
                      <MoreVertical />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem asChild>
                      <Link to={`/quizzes/${quiz.id}`}>
                        <Play /> {quiz.attemptCount ? 'Retake' : 'Start'}
                      </Link>
                    </DropdownMenuItem>
                    {quiz.attemptCount > 0 && (
                      <DropdownMenuItem asChild>
                        <Link to={`/quizzes/${quiz.id}?view=results`}>
                          <BarChart3 /> Latest results
                        </Link>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={() => confirm.ask({ title: 'Delete this quiz?', description: 'The quiz and all its attempts are deleted. Topic mastery already earned is kept.', confirmLabel: 'Delete quiz', onConfirm: () => remove.mutateAsync(quiz.id) })}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {quiz.subject && <SubjectTag subject={quiz.subject} className="text-xs" />}
                {quiz.document && (
                  <span className="text-muted-foreground inline-flex max-w-full items-center gap-1 truncate text-xs">
                    <FileText className="size-3" /> {quiz.document.originalName}
                  </span>
                )}
              </div>
              <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <LevelBadge value={quiz.difficulty} />
                <span className="inline-flex items-center gap-1">
                  <ListChecks className="size-3.5" /> {quiz.questionCount} questions
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" /> {quiz.durationMinutes} min
                </span>
              </div>
              <div className="mt-auto flex items-end justify-between gap-2 pt-4">
                {quiz.attemptCount > 0 ? (
                  <div>
                    <p className="text-muted-foreground text-xs">Best score</p>
                    <p className={cn('tabular text-xl font-bold', scoreTone(quiz.bestPercentage))}>{Math.round(quiz.bestPercentage)}%</p>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-xs">Not attempted yet</p>
                )}
                <p className="text-muted-foreground text-right text-xs">
                  {quiz.attemptCount ? `${quiz.attemptCount} attempt${quiz.attemptCount > 1 ? 's' : ''} · ${timeAgo(quiz.lastAttempt.submittedAt)}` : `Created ${timeAgo(quiz.createdAt)}`}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}

      <QuizGenerator open={generatorOpen} onOpenChange={openGenerator} initial={initial} />
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}
