import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowRight, Brain, CheckCircle2, ChevronLeft, Clock, Flag, History, ListChecks, Play, RotateCcw, Send, Sparkles, Target, Timer, Trophy, XCircle, CircleDashed, BookOpen } from 'lucide-react';
import { quizzesApi } from '@/services';
import { getErrorMessage, getErrorCode } from '@/services/api';
import { useApiMutation, useNow } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState, ErrorState, Notice, PageSkeleton, ListSkeleton } from '@/components/common/states';
import { LevelBadge, ProgressRing, SubjectTag, StatCard } from '@/components/common/display';
import { Markdown } from '@/components/common/Markdown';
import { useCrumbLabel } from '@/components/layout/crumbs';
import { QUESTION_TYPES, labelOf } from '@/utils/constants';
import { formatDate, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const storeKey = (attemptId) => `sm-quiz-${attemptId}`;
const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const fmtDuration = (s) => (s == null ? '—' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`);

// ───────────────────────── taking a quiz ─────────────────────────
function QuestionInput({ q, value, onChange }) {
  if (q.type === 'MCQ' || q.type === 'TRUE_FALSE') {
    const options = Array.isArray(q.options) && q.options.length ? q.options : ['True', 'False'];
    return (
      <div role="radiogroup" aria-label="Answer options" className="grid gap-2">
        {options.map((opt, i) => {
          const active = value === opt;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt)}
              className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-all', active ? 'border-primary bg-primary/6 ring-primary/20 ring-2' : 'hover:border-primary/40 hover:bg-muted/40')}
            >
              <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold', active ? 'bg-primary border-primary text-white' : 'text-muted-foreground')}>{q.type === 'MCQ' ? String.fromCharCode(65 + i) : opt[0]}</span>
              <span className="pt-0.5">
                <Markdown className="[&_p]:m-0">{opt}</Markdown>
              </span>
            </button>
          );
        })}
      </div>
    );
  }
  if (q.type === 'FILL_BLANK') return <Input value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="Type the missing word or phrase" aria-label="Your answer" maxLength={500} />;
  return <Textarea value={value ?? ''} onChange={(e) => onChange(e.target.value)} rows={5} placeholder="Write your answer in a few sentences" aria-label="Your answer" maxLength={5000} />;
}

function TakeQuiz({ quiz, attempt, onSubmitted }) {
  const total = quiz.questions.length;
  const [answers, setAnswers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey(attempt.attemptId)) || '{}');
    } catch {
      return {};
    }
  });
  const [flags, setFlags] = useState(() => new Set());
  const [index, setIndex] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const now = useNow(1000);
  const endsAt = new Date(attempt.startedAt).getTime() + attempt.durationMinutes * 60_000;
  const remaining = Math.max(0, Math.round((endsAt - now) / 1000));
  const autoSubmitted = useRef(false);

  useEffect(() => {
    localStorage.setItem(storeKey(attempt.attemptId), JSON.stringify(answers));
  }, [answers, attempt.attemptId]);

  const submit = useApiMutation((body) => quizzesApi.submit(quiz.id, body), {
    error: false,
    invalidate: ['quizzes', 'analytics', 'subjects'],
    onSuccess: (data) => {
      localStorage.removeItem(storeKey(attempt.attemptId));
      onSubmitted(data);
    },
  });
  const doSubmit = useCallback(() => submit.mutate({ attemptId: attempt.attemptId, answers: quiz.questions.map((q) => ({ questionId: q.id, answer: answers[q.id]?.toString().trim() ? answers[q.id] : null })) }), [submit, attempt.attemptId, quiz.questions, answers]);

  // Time's up → submit whatever has been answered (once).
  useEffect(() => {
    if (remaining === 0 && !autoSubmitted.current && !submit.isPending && !submit.isSuccess) {
      autoSubmitted.current = true;
      doSubmit();
    }
  }, [remaining, doSubmit, submit.isPending, submit.isSuccess]);

  const q = quiz.questions[index];
  const answered = quiz.questions.filter((x) => answers[x.id]?.toString().trim()).length;
  const unanswered = total - answered;
  const low = remaining <= 60;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
      <div className="space-y-4">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">
              Question {index + 1} <span className="text-muted-foreground">of {total}</span>
            </p>
            <span className={cn('tabular inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold', low ? 'bg-destructive/10 text-destructive-foreground animate-pulse' : 'bg-muted')} role="timer" aria-label={`Time remaining ${fmtClock(remaining)}`}>
              <Timer className="size-4" /> {fmtClock(remaining)}
            </span>
          </div>
          <Progress value={(answered / total) * 100} className="mt-3 h-1.5" label="Answered" />
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Badge tone="primary">{labelOf(QUESTION_TYPES, q.type)}</Badge>
            <LevelBadge value={q.difficulty} />
            {q.topicLabel && <span className="text-muted-foreground text-xs">{q.topicLabel}</span>}
          </div>
          <div className="mb-5 text-[1.02rem] font-medium">
            <Markdown>{q.question}</Markdown>
          </div>
          <QuestionInput q={q} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => setFlags((f) => (f.has(q.id) ? new Set([...f].filter((x) => x !== q.id)) : new Set(f).add(q.id)))} aria-pressed={flags.has(q.id)}>
              <Flag className={cn(flags.has(q.id) && 'fill-warning text-warning')} /> {flags.has(q.id) ? 'Flagged' : 'Flag for review'}
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setIndex((i) => i - 1)} disabled={index === 0}>
                <ChevronLeft /> Previous
              </Button>
              {index < total - 1 ? (
                <Button onClick={() => setIndex((i) => i + 1)}>
                  Next <ArrowRight />
                </Button>
              ) : (
                <Button variant="gradient" onClick={() => setConfirmOpen(true)}>
                  <Send /> Submit quiz
                </Button>
              )}
            </div>
          </div>
        </Card>
        {submit.isError && (
          <Notice tone="danger" icon={AlertTriangle} title="Submission failed" action={<Button size="sm" variant="outline" onClick={doSubmit}>Try again</Button>}>
            {getErrorMessage(submit.error)} Your answers are saved on this device.
          </Notice>
        )}
      </div>

      <Card className="h-fit p-4 lg:sticky lg:top-20">
        <p className="text-sm font-semibold">Questions</p>
        <p className="text-muted-foreground text-xs">
          {answered} answered · {flags.size} flagged
        </p>
        <div className="mt-3 grid grid-cols-6 gap-1.5 lg:grid-cols-5">
          {quiz.questions.map((x, i) => {
            const done = Boolean(answers[x.id]?.toString().trim());
            return (
              <button
                key={x.id}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Question ${i + 1}${done ? ', answered' : ''}${flags.has(x.id) ? ', flagged' : ''}`}
                aria-current={i === index ? 'step' : undefined}
                className={cn('tabular relative flex h-9 cursor-pointer items-center justify-center rounded-lg border text-xs font-semibold transition-colors', i === index && 'ring-primary ring-2', done ? 'bg-primary border-primary text-white' : 'hover:bg-muted')}
              >
                {i + 1}
                {flags.has(x.id) && <Flag className="fill-warning text-warning absolute -top-1 -right-1 size-3" />}
              </button>
            );
          })}
        </div>
        <Button variant="gradient" className="mt-4 w-full" onClick={() => setConfirmOpen(true)} loading={submit.isPending}>
          {!submit.isPending && <Send />} Submit
        </Button>
        <p className="text-caption mt-2 text-center">Answers are revealed after you submit.</p>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        variant="default"
        title="Submit your answers?"
        description={unanswered ? `You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}${flags.size ? ` and ${flags.size} flagged` : ''}. Unanswered questions score zero.` : flags.size ? `You flagged ${flags.size} question(s) for review.` : 'You’ve answered every question.'}
        confirmLabel="Submit quiz"
        onConfirm={async () => {
          doSubmit();
        }}
      />
      {submit.isPending && (
        <div className="bg-background/70 fixed inset-0 z-40 flex items-center justify-center backdrop-blur-sm" role="status">
          <Card className="flex items-center gap-3 p-5">
            <Sparkles className="text-primary size-5 animate-pulse" />
            <span className="text-sm font-medium">{remaining === 0 ? 'Time’s up — submitting your answers…' : 'Scoring your answers…'}</span>
          </Card>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── results ─────────────────────────
function Analysis({ attemptId }) {
  const [requested, setRequested] = useState(false);
  const q = useQuery({ queryKey: ['quizzes', 'analysis', attemptId], queryFn: () => quizzesApi.analyze(attemptId), enabled: requested, staleTime: Infinity, retry: false });
  return (
    <Card className="from-primary/[0.04] to-violet/[0.06] bg-gradient-to-br">
      <CardHeaderRow icon={Brain} title="Mistake analysis" description="What went wrong, what to revise, and what to do next" />
      <CardContent>
        {!requested ? (
          <Button variant="gradient" onClick={() => setRequested(true)}>
            <Sparkles /> Analyse my mistakes
          </Button>
        ) : q.isPending ? (
          <ListSkeleton count={2} />
        ) : q.isError ? (
          <Notice tone="danger" icon={AlertTriangle} title={getErrorCode(q.error) === 'AI_NOT_CONFIGURED' ? 'AI is not configured' : 'Analysis failed'} action={<Button size="sm" variant="outline" onClick={() => q.refetch()}>Retry</Button>}>
            {getErrorMessage(q.error)}
          </Notice>
        ) : (
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed">{q.data.summary}</p>
            {q.data.weakTopics?.length > 0 && (
              <div>
                <p className="text-label mb-2">Topics to revise</p>
                <ul className="space-y-2">
                  {q.data.weakTopics.map((t, i) => (
                    <li key={i} className="bg-card rounded-xl border p-3">
                      <p className="font-semibold">{t.topic}</p>
                      <p className="text-muted-foreground mt-0.5">{t.reason}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {q.data.recommendations?.length > 0 && (
              <div>
                <p className="text-label mb-2">Next steps</p>
                <ul className="text-muted-foreground list-disc space-y-1 pl-5">
                  {q.data.recommendations.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Results({ data, onRetake, attempts }) {
  const { attempt, questions, quiz } = data;
  const [filter, setFilter] = useState('all');
  const pct = Math.round(attempt.percentage);
  const tone = pct >= 80 ? 'var(--success)' : pct >= 50 ? 'var(--warning)' : 'var(--destructive)';
  const shown = questions.filter((q) => (filter === 'wrong' ? !q.isCorrect : filter === 'right' ? q.isCorrect : true));
  const breakdown = Array.isArray(attempt.topicBreakdown) ? attempt.topicBreakdown : [];
  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-col items-center gap-6 sm:flex-row">
          <ProgressRing value={pct} size={120} stroke={10} color={tone} label="Score" />
          <div className="flex-1 text-center sm:text-left">
            <p className="text-muted-foreground text-sm">Submitted {timeAgo(attempt.submittedAt)}</p>
            <h2 className="font-display mt-1 text-2xl font-bold">{pct >= 80 ? 'Excellent work! 🎉' : pct >= 50 ? 'Good effort — keep going' : 'A great chance to learn'}</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              {attempt.correctCount} of {attempt.totalQuestions} correct · score {Math.round(attempt.score * 10) / 10}/{attempt.totalQuestions}
            </p>
            {data.revisionFlags?.length > 0 && (
              <p className="text-warning-foreground mt-2 flex items-center justify-center gap-1.5 text-sm sm:justify-start">
                <RotateCcw className="size-4" /> Marked for revision: {data.revisionFlags.join(', ')}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onRetake}>
              <RotateCcw /> Retake
            </Button>
            <Button asChild variant="ghost">
              <Link to="/quizzes">All quizzes</Link>
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Correct" value={attempt.correctCount} icon={CheckCircle2} accent="success" />
        <StatCard label="Incorrect" value={attempt.incorrectCount} icon={XCircle} accent="danger" />
        <StatCard label="Time taken" value={fmtDuration(attempt.timeTakenSeconds)} icon={Clock} accent="cyan" hint={`Limit ${quiz.durationMinutes} min`} />
        <StatCard label="Attempts" value={attempts?.length ?? 1} icon={History} accent="violet" hint={attempts?.length > 1 ? `Best ${Math.round(Math.max(...attempts.map((a) => a.percentage)))}%` : undefined} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeaderRow icon={Target} title="By topic" description="Your score per topic in this attempt" />
          <CardContent>
            {breakdown.length === 0 ? (
              <p className="text-muted-foreground text-sm">No topic information for this quiz.</p>
            ) : (
              <ul className="space-y-3">
                {[...breakdown]
                  .sort((a, b) => a.percentage - b.percentage)
                  .map((t) => (
                    <li key={t.topic}>
                      <div className="mb-1 flex justify-between gap-2 text-sm">
                        <span className="truncate">{t.topic}</span>
                        <span className="tabular shrink-0 font-semibold">
                          {t.correct}/{t.total} · {t.percentage}%
                        </span>
                      </div>
                      <Progress value={t.percentage} className="h-1.5" indicatorClassName={t.percentage >= 80 ? 'bg-success' : t.percentage >= 50 ? 'bg-warning' : 'bg-destructive'} label={`${t.topic} score`} />
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Analysis attemptId={attempt.id} />
      </div>

      <Card>
        <CardHeaderRow
          icon={ListChecks}
          title="Review answers"
          actions={
            <div className="bg-muted flex rounded-lg p-0.5 text-xs" role="radiogroup" aria-label="Filter answers">
              {[
                ['all', `All (${questions.length})`],
                ['wrong', `Incorrect (${questions.filter((q) => !q.isCorrect).length})`],
                ['right', 'Correct'],
              ].map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={filter === v} onClick={() => setFilter(v)} className={cn('cursor-pointer rounded-md px-2.5 py-1 font-medium', filter === v ? 'bg-card shadow-sm' : 'text-muted-foreground')}>
                  {l}
                </button>
              ))}
            </div>
          }
        />
        <CardContent>
          <ol className="space-y-3">
            {shown.map((q) => {
              const n = questions.indexOf(q) + 1;
              const partial = !q.isCorrect && q.score > 0;
              return (
                <li key={q.id} className={cn('rounded-xl border p-4', q.isCorrect ? 'border-success/30 bg-success/[0.04]' : partial ? 'border-warning/40 bg-warning/[0.05]' : 'border-destructive/25 bg-destructive/[0.03]')}>
                  <div className="flex items-start gap-3">
                    {q.isCorrect ? <CheckCircle2 className="text-success-foreground mt-0.5 size-5 shrink-0" /> : partial ? <CircleDashed className="text-warning-foreground mt-0.5 size-5 shrink-0" /> : <XCircle className="text-destructive-foreground mt-0.5 size-5 shrink-0" />}
                    <div className="min-w-0 flex-1 space-y-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground font-semibold">Q{n}</span>
                        <Badge tone={q.isCorrect ? 'success' : partial ? 'warning' : 'danger'}>{q.isCorrect ? 'Correct' : partial ? `Partly correct (${Math.round(q.score * 100)}%)` : q.userAnswer ? 'Incorrect' : 'Not answered'}</Badge>
                        {q.topicLabel && <span className="text-muted-foreground text-xs">{q.topicLabel}</span>}
                      </div>
                      <Markdown className="font-medium">{q.question}</Markdown>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="bg-card rounded-lg border p-2.5">
                          <p className="text-muted-foreground text-xs font-semibold">Your answer</p>
                          <p className={cn('mt-0.5 whitespace-pre-wrap', !q.userAnswer && 'text-muted-foreground italic')}>{q.userAnswer || 'No answer'}</p>
                        </div>
                        <div className="bg-card rounded-lg border p-2.5">
                          <p className="text-success-foreground text-xs font-semibold">Correct answer</p>
                          <p className="mt-0.5 whitespace-pre-wrap">{q.correctAnswer}</p>
                        </div>
                      </div>
                      {q.feedback && (
                        <p className="text-muted-foreground">
                          <span className="text-foreground font-semibold">Feedback: </span>
                          {q.feedback}
                        </p>
                      )}
                      {q.explanation && (
                        <div className="text-muted-foreground">
                          <span className="text-foreground font-semibold">Why: </span>
                          <Markdown className="inline [&_p]:inline">{q.explanation}</Markdown>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

export default function QuizDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const quiz = useQuery({ queryKey: ['quizzes', Number(id)], queryFn: () => quizzesApi.get(id) });
  const attempts = useQuery({ queryKey: ['quizzes', Number(id), 'attempts'], queryFn: () => quizzesApi.attempts(id) });
  useCrumbLabel(quiz.data?.title);
  const [attempt, setAttempt] = useState(null);
  const [submitted, setSubmitted] = useState(null);
  const viewAttempt = params.get('attempt');
  const wantResults = params.get('view') === 'results' || Boolean(viewAttempt);
  const results = useQuery({ queryKey: ['quizzes', Number(id), 'results', viewAttempt], queryFn: () => quizzesApi.results(id, viewAttempt || undefined), enabled: wantResults && !submitted });

  const start = useApiMutation(() => quizzesApi.start(id), {
    onSuccess: (a) => {
      setSubmitted(null);
      setAttempt(a);
      setParams({}, { replace: true });
    },
  });

  const resumable = quiz.data?.inProgressAttempt;
  const resumeEnd = resumable ? new Date(resumable.startedAt).getTime() + quiz.data.durationMinutes * 60_000 : 0;
  const canResume = resumable && resumeEnd > Date.now();

  if (quiz.isPending) return <PageSkeleton />;
  if (quiz.isError) return <ErrorState error={quiz.error} onRetry={quiz.refetch} title="Could not load this quiz" />;
  const qd = quiz.data;

  const header = (
    <div className="mb-6">
      <Link to="/quizzes" className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1.5 text-sm">
        <ArrowLeft className="size-4" /> Quiz Center
      </Link>
      <h1 className="text-page-title">{qd.title}</h1>
      <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-2 text-sm">
        {qd.subject && <SubjectTag subject={qd.subject} />}
        {qd.topic && <span>· {qd.topic.title}</span>}
        {qd.document && <span>· {qd.document.originalName}</span>}
        <LevelBadge value={qd.difficulty} />
      </div>
    </div>
  );

  if (attempt && !submitted)
    return (
      <div>
        {header}
        <TakeQuiz
          quiz={qd}
          attempt={attempt}
          onSubmitted={(data) => {
            setSubmitted(data);
            setAttempt(null);
            qc.invalidateQueries({ queryKey: ['quizzes', Number(id)] });
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      </div>
    );

  const resultData = submitted ?? (wantResults ? results.data : null);
  if (resultData)
    return (
      <div>
        {header}
        <Results data={resultData} attempts={attempts.data} onRetake={() => start.mutate()} />
      </div>
    );

  return (
    <div>
      {header}
      {wantResults && results.isPending ? (
        <PageSkeleton />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="p-6 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="bg-muted/50 rounded-xl p-4">
                <ListChecks className="text-primary size-5" />
                <p className="tabular mt-2 text-xl font-bold">{qd.questionCount}</p>
                <p className="text-muted-foreground text-xs">questions</p>
              </div>
              <div className="bg-muted/50 rounded-xl p-4">
                <Clock className="text-violet size-5" />
                <p className="tabular mt-2 text-xl font-bold">{qd.durationMinutes} min</p>
                <p className="text-muted-foreground text-xs">time limit</p>
              </div>
              <div className="bg-muted/50 rounded-xl p-4">
                <BookOpen className="text-info-foreground size-5" />
                <p className="mt-2 text-sm font-bold">{(Array.isArray(qd.questionTypes) ? qd.questionTypes : []).map((t) => labelOf(QUESTION_TYPES, t)).join(', ') || 'Mixed'}</p>
                <p className="text-muted-foreground text-xs">question types</p>
              </div>
            </div>
            <ul className="text-muted-foreground mt-5 list-disc space-y-1 pl-5 text-sm">
              <li>The timer starts when you press Start and keeps running if you leave the page.</li>
              <li>Your answers are saved on this device as you go; the quiz submits automatically when time runs out.</li>
              <li>Correct answers and explanations are shown only after you submit.</li>
            </ul>
            {results.isError && wantResults && (
              <Notice tone="warning" icon={AlertTriangle} className="mt-4">
                {getErrorMessage(results.error)}
              </Notice>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              <Button variant="gradient" size="lg" onClick={() => start.mutate()} loading={start.isPending}>
                {!start.isPending && <Play />} {canResume ? 'Resume attempt' : attempts.data?.length ? 'Start a new attempt' : 'Start quiz'}
              </Button>
              {attempts.data?.length > 0 && (
                <Button variant="outline" size="lg" onClick={() => setParams({ view: 'results' })}>
                  <Trophy /> Latest results
                </Button>
              )}
            </div>
            {canResume && <p className="text-caption mt-2">You have an unfinished attempt with {Math.max(1, Math.round((resumeEnd - Date.now()) / 60000))} minute(s) left.</p>}
          </Card>
          <Card>
            <CardHeaderRow icon={History} title="Past attempts" />
            <CardContent>
              {attempts.isPending ? (
                <ListSkeleton count={2} />
              ) : !attempts.data?.length ? (
                <EmptyState compact icon={Trophy} title="No attempts yet" />
              ) : (
                <ul className="space-y-2">
                  {attempts.data.map((a) => (
                    <li key={a.id}>
                      <button type="button" onClick={() => setParams({ attempt: String(a.id) })} className="hover:bg-muted flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-left">
                        <span>
                          <span className="tabular block font-semibold">{Math.round(a.percentage)}%</span>
                          <span className="text-muted-foreground text-xs">
                            {a.correctCount}/{a.totalQuestions} · {fmtDuration(a.timeTakenSeconds)}
                          </span>
                        </span>
                        <span className="text-muted-foreground text-xs">{formatDate(a.submittedAt, 'd MMM, HH:mm')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

