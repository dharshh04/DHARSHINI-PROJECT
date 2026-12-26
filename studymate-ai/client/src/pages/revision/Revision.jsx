import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { format } from 'date-fns';
import { Bot, Brain, CalendarClock, CheckCircle2, ClipboardCheck, Eye, Layers, Pencil, Plus, RotateCcw, Search, Sparkles, Trash2, Trophy, AlertTriangle, BarChart3, History, PartyPopper } from 'lucide-react';
import { revisionApi, subjectsApi } from '@/services';
import { getErrorMessage, getErrorCode } from '@/services/api';
import { useApiMutation, useDebounce, useSubjects } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea, FormField } from '@/components/ui/input';
import { Checkbox, Progress, Select, Slider, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader, EmptyState, ErrorState, ListSkeleton, Notice } from '@/components/common/states';
import { ProgressBadge, StatCard, SubjectTag, useSubjectColor } from '@/components/common/display';
import { ChartCard, ChartTooltip, axisProps, barCursor, gridProps } from '@/components/common/charts';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { Markdown } from '@/components/common/Markdown';
import { RATINGS, describeInterval, previewInterval } from '@/utils/sm2';
import { formatDate, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const REV_KEYS = ['revision', 'analytics', 'notifications'];

// ───────────────────────── review session ─────────────────────────
function ReviewSession() {
  const qc = useQueryClient();
  const [subjectId, setSubjectId] = useState(null);
  const { data: subjects = [] } = useSubjects();
  const due = useQuery({ queryKey: ['revision', 'due', subjectId], queryFn: () => revisionApi.due({ limit: 100, ...(subjectId ? { subjectId } : {}) }) });
  const [queue, setQueue] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(0);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    if (due.data) {
      setQueue(due.data.data);
      setDone(0);
      setAgain(0);
      setRevealed(false);
    }
  }, [due.data]);

  const review = useApiMutation(({ cardId, rating }) => revisionApi.review({ cardId, rating }), {
    onSuccess: (_d, { rating }) => {
      setQueue((q) => {
        const [current, ...rest] = q;
        // "Again" cards come back at the end of this session.
        return rating === 'AGAIN' ? [...rest, current] : rest;
      });
      if (rating === 'AGAIN') setAgain((n) => n + 1);
      else setDone((n) => n + 1);
      setRevealed(false);
      qc.invalidateQueries({ queryKey: ['revision', 'stats'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
    },
  });

  const card = queue?.[0];
  useEffect(() => {
    const onKey = (e) => {
      if (!card || review.isPending || ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.code === 'Space' && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed) {
        const r = RATINGS.find((x) => x.key === e.key);
        if (r) review.mutate({ cardId: card.id, rating: r.value });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, revealed, review]);

  const total = due.data?.meta?.total ?? 0;
  const sessionTotal = (due.data?.data.length ?? 0) + again;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">{total ? `${total} card${total > 1 ? 's' : ''} due today` : 'Due cards appear here each day.'}</p>
        <div className="w-52">
          <Select allowNone noneLabel="All subjects" value={subjectId ? String(subjectId) : null} onValueChange={(v) => setSubjectId(v ? Number(v) : null)} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} aria-label="Subject" />
        </div>
      </div>
      {due.isPending ? (
        <Card className="h-72 animate-pulse" />
      ) : due.isError ? (
        <Card>
          <ErrorState error={due.error} onRetry={due.refetch} />
        </Card>
      ) : !card ? (
        <Card>
          <EmptyState
            icon={done ? PartyPopper : CheckCircle2}
            title={done ? `Session complete — ${done} card${done > 1 ? 's' : ''} reviewed` : 'Nothing due right now'}
            description={done ? 'Great consistency. Come back tomorrow for the next set.' : 'Add flashcards or generate some with AI from a topic or document.'}
            action={
              <Button variant="outline" onClick={() => due.refetch()}>
                <RotateCcw /> Check again
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="flex items-center gap-3">
            <Progress value={(done / Math.max(1, sessionTotal)) * 100} label="Session progress" />
            <span className="tabular text-muted-foreground shrink-0 text-xs">
              {done}/{sessionTotal}
            </span>
          </div>
          <Card className="min-h-72 overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b px-5 py-3 text-xs">
              <span className="flex items-center gap-2">
                {card.subject ? <SubjectTag subject={card.subject} className="text-xs" /> : <span className="text-muted-foreground">General</span>}
                {card.topic && <span className="text-muted-foreground">· {card.topic.title}</span>}
              </span>
              <span className="text-muted-foreground">{card.repetitions ? `Reviewed ${card.repetitions}×` : 'New card'}</span>
            </div>
            <div className="space-y-5 p-6 text-center">
              <div className="text-lg font-medium">
                <Markdown>{card.front}</Markdown>
              </div>
              {revealed ? (
                <div className="border-t pt-5 text-left">
                  <p className="text-violet mb-1 text-xs font-semibold tracking-wide uppercase">Answer</p>
                  <Markdown>{card.back}</Markdown>
                </div>
              ) : (
                <Button size="lg" onClick={() => setRevealed(true)}>
                  <Eye /> Show answer <kbd className="ml-1 rounded border border-white/30 px-1 text-[10px]">Space</kbd>
                </Button>
              )}
            </div>
          </Card>
          {revealed && (
            <div className="grid grid-cols-4 gap-2" role="group" aria-label="How well did you remember?">
              {RATINGS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  disabled={review.isPending}
                  onClick={() => review.mutate({ cardId: card.id, rating: r.value })}
                  className={cn('bg-card flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border-2 py-3 text-sm font-semibold transition-colors disabled:opacity-50', r.className)}
                >
                  {r.label}
                  <span className="text-muted-foreground text-[11px] font-normal">
                    {describeInterval(previewInterval(card, r.value))} · key {r.key}
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="text-caption text-center">Spaced repetition (SM-2): cards you find easy come back less often; “Again” repeats the card in this session.</p>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── topic revision ─────────────────────────
function TopicRevision() {
  const q = useQuery({ queryKey: ['revision', 'topics'], queryFn: revisionApi.topics });
  const colorOf = useSubjectColor();
  const rate = useApiMutation(({ id, rating }) => revisionApi.reviewTopic(id, rating), { success: 'Revision recorded', invalidate: [...REV_KEYS, 'subjects'] });
  return (
    <Card>
      <CardHeaderRow icon={Brain} title="Topics to revise" description="Topics marked for revision, and completed topics you haven’t studied for a week or more." />
      <CardContent>
        {q.isPending ? (
          <ListSkeleton count={4} />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : q.data.length === 0 ? (
          <EmptyState compact icon={Trophy} title="No topics need revision" description="Completed topics appear here after a week so they stay fresh." />
        ) : (
          <ul className="space-y-2">
            {q.data.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: colorOf(t.subject.color) }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <Link to={`/subjects/${t.subjectId}?topic=${t.id}`} className="hover:text-primary truncate text-sm font-semibold">
                    {t.title}
                  </Link>
                  <p className="text-muted-foreground truncate text-xs">
                    {t.subject.name} · {t.chapter.title} · mastery {t.mastery}% · {t.lastStudiedAt ? `studied ${timeAgo(t.lastStudiedAt)}` : 'never studied'}
                  </p>
                </div>
                <ProgressBadge status={t.status} />
                <div className="flex gap-1">
                  <Button asChild size="icon-sm" variant="ghost" aria-label={`Ask the tutor about ${t.title}`}>
                    <Link to={`/assistant?topic=${encodeURIComponent(t.title)}&subjectId=${t.subjectId}&topicId=${t.id}`}>
                      <Bot />
                    </Link>
                  </Button>
                  <Button asChild size="icon-sm" variant="ghost" aria-label={`Quiz on ${t.title}`}>
                    <Link to={`/quizzes?new=1&subjectId=${t.subjectId}&topicId=${t.id}`}>
                      <ClipboardCheck />
                    </Link>
                  </Button>
                </div>
                <div className="flex gap-1" role="group" aria-label={`Rate your recall of ${t.title}`}>
                  {RATINGS.map((r) => (
                    <button key={r.value} type="button" disabled={rate.isPending} onClick={() => rate.mutate({ id: t.id, rating: r.value })} className={cn('cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-50', r.className)}>
                      {r.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ───────────────────────── deck management ─────────────────────────
function CardDialog({ open, onOpenChange, card }) {
  const { data: subjects = [] } = useSubjects({ enabled: open });
  const [f, setF] = useState({ front: '', back: '', subjectId: null });
  useEffect(() => {
    if (open) setF({ front: card?.front ?? '', back: card?.back ?? '', subjectId: card?.subjectId ?? null });
  }, [open, card]);
  const save = useApiMutation((body) => (card?.id ? revisionApi.updateCard(card.id, body) : revisionApi.createCards(body)), {
    invalidate: REV_KEYS,
    success: card?.id ? 'Flashcard updated' : 'Flashcard added',
    onSuccess: () => onOpenChange(false),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{card?.id ? 'Edit flashcard' : 'New flashcard'}</DialogTitle>
          <DialogDescription>Markdown and LaTeX ($…$) are supported.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Front (question)" htmlFor="cf">
            <Textarea id="cf" rows={3} value={f.front} onChange={(e) => setF({ ...f, front: e.target.value })} maxLength={2000} />
          </FormField>
          <FormField label="Back (answer)" htmlFor="cb">
            <Textarea id="cb" rows={4} value={f.back} onChange={(e) => setF({ ...f, back: e.target.value })} maxLength={4000} />
          </FormField>
          <FormField label="Subject" htmlFor="csub">
            <Select id="csub" allowNone noneLabel="No subject" value={f.subjectId ? String(f.subjectId) : null} onValueChange={(v) => setF({ ...f, subjectId: v ? Number(v) : null })} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!f.front.trim() || !f.back.trim()} loading={save.isPending} onClick={() => save.mutate({ front: f.front.trim(), back: f.back.trim(), subjectId: f.subjectId })}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GenerateCardsDialog({ open, onOpenChange }) {
  const { data: subjects = [] } = useSubjects({ enabled: open });
  const [subjectId, setSubjectId] = useState(null);
  const [topicId, setTopicId] = useState(null);
  const [count, setCount] = useState(10);
  const [preview, setPreview] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const subject = useQuery({ queryKey: ['subjects', subjectId], queryFn: () => subjectsApi.get(subjectId), enabled: open && Boolean(subjectId) });
  const topics = (subject.data?.chapters ?? []).flatMap((c) => c.topics.map((t) => ({ value: String(t.id), label: `${c.title} · ${t.title}` })));
  useEffect(() => {
    if (open) {
      setPreview(null);
      setPicked(new Set());
    }
  }, [open]);
  const gen = useApiMutation(() => revisionApi.generate({ subjectId: subjectId ?? undefined, topicId: topicId ?? undefined, count }), {
    error: false,
    onSuccess: (data) => {
      setPreview(data);
      setPicked(new Set(data.cards.map((_, i) => i)));
    },
  });
  const save = useApiMutation(() => revisionApi.createCards({ cards: preview.cards.filter((_, i) => picked.has(i)) }), { invalidate: REV_KEYS, success: (r) => r.message, onSuccess: () => onOpenChange(false) });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Generate flashcards with AI</DialogTitle>
          <DialogDescription>Review the cards and keep only the ones you want — nothing is saved until you confirm.</DialogDescription>
        </DialogHeader>
        {!preview ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Subject" htmlFor="gs">
                <Select id="gs" value={subjectId ? String(subjectId) : null} onValueChange={(v) => (setSubjectId(Number(v)), setTopicId(null))} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} placeholder="Choose a subject" />
              </FormField>
              <FormField label="Topic (optional)" htmlFor="gt">
                <Select id="gt" allowNone noneLabel="Whole subject" disabled={!subjectId || !topics.length} value={topicId ? String(topicId) : null} onValueChange={(v) => setTopicId(v ? Number(v) : null)} options={topics} />
              </FormField>
            </div>
            <FormField label={`Cards: ${count}`}>
              <Slider min={3} max={30} step={1} value={[count]} onValueChange={([v]) => setCount(v)} aria-label="Number of cards" />
            </FormField>
            {gen.isError && (
              <Notice tone="danger" icon={AlertTriangle} title={getErrorCode(gen.error) === 'AI_NOT_CONFIGURED' ? 'AI is not configured' : 'Generation failed'}>
                {getErrorMessage(gen.error)}
              </Notice>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{preview.label}</span>
              <button type="button" className="text-primary cursor-pointer text-xs font-semibold" onClick={() => setPicked(picked.size === preview.cards.length ? new Set() : new Set(preview.cards.map((_, i) => i)))}>
                {picked.size === preview.cards.length ? 'Deselect all' : 'Select all'}
              </button>
            </div>
            <ul className="scrollbar-thin max-h-[50vh] space-y-2 overflow-y-auto pr-1">
              {preview.cards.map((c, i) => (
                <li key={i}>
                  <label className="hover:bg-muted/40 flex cursor-pointer gap-3 rounded-xl border p-3 text-sm">
                    <Checkbox className="mt-0.5" checked={picked.has(i)} onCheckedChange={(v) => setPicked((p) => (v ? new Set(p).add(i) : new Set([...p].filter((x) => x !== i))))} />
                    <span className="min-w-0">
                      <span className="block font-medium">{c.front}</span>
                      <span className="text-muted-foreground mt-0.5 block">{c.back}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter>
          {preview ? (
            <>
              <Button variant="outline" onClick={() => setPreview(null)}>
                Back
              </Button>
              <Button disabled={!picked.size} loading={save.isPending} onClick={() => save.mutate()}>
                Save {picked.size} card{picked.size === 1 ? '' : 's'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button variant="gradient" disabled={!subjectId} loading={gen.isPending} onClick={() => gen.mutate()}>
                {!gen.isPending && <Sparkles />} Generate
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Deck() {
  const [search, setSearch] = useState('');
  const term = useDebounce(search.trim(), 300);
  const [subjectId, setSubjectId] = useState(null);
  const { data: subjects = [] } = useSubjects();
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['revision', 'cards', term, subjectId, page], queryFn: () => revisionApi.cards({ search: term || undefined, subjectId: subjectId ?? undefined, page, pageSize: 24 }) });
  const [editing, setEditing] = useState(null);
  const [generating, setGenerating] = useState(false);
  const confirm = useConfirm();
  const remove = useApiMutation((id) => revisionApi.removeCard(id), { success: 'Flashcard deleted', invalidate: REV_KEYS });
  useEffect(() => setPage(1), [term, subjectId]);
  const meta = q.data?.meta;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search cards" className="pl-9" aria-label="Search cards" />
          </div>
          <div className="w-48">
            <Select allowNone noneLabel="All subjects" value={subjectId ? String(subjectId) : null} onValueChange={(v) => setSubjectId(v ? Number(v) : null)} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} aria-label="Subject" />
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setGenerating(true)}>
            <Sparkles /> Generate with AI
          </Button>
          <Button onClick={() => setEditing({})}>
            <Plus /> New card
          </Button>
        </div>
      </div>
      {q.isPending ? (
        <ListSkeleton count={4} />
      ) : q.isError ? (
        <Card>
          <ErrorState error={q.error} onRetry={q.refetch} />
        </Card>
      ) : q.data.data.length === 0 ? (
        <Card>
          <EmptyState icon={Layers} title={term || subjectId ? 'No matching cards' : 'Your deck is empty'} description="Create cards yourself, generate them with AI, or save flashcards from the Notes Generator." />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {q.data.data.map((c) => (
              <Card key={c.id} className="flex flex-col p-4">
                <p className="line-clamp-3 text-sm font-semibold">{c.front}</p>
                <p className="text-muted-foreground mt-1 line-clamp-3 text-sm">{c.back}</p>
                <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs">
                  <span className="text-muted-foreground min-w-0 truncate">
                    {c.subject?.name ?? 'General'} · due {new Date(c.dueDate) <= new Date() ? 'now' : formatDate(c.dueDate, 'd MMM')} · every {c.intervalDays || 0} d
                  </span>
                  <span className="flex shrink-0">
                    <Button variant="ghost" size="icon-sm" onClick={() => setEditing(c)} aria-label="Edit card">
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => confirm.ask({ title: 'Delete this flashcard?', description: 'Its review history is deleted too.', confirmLabel: 'Delete', onConfirm: () => remove.mutateAsync(c.id) })} aria-label="Delete card">
                      <Trash2 />
                    </Button>
                  </span>
                </div>
              </Card>
            ))}
          </div>
          {meta?.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <span className="text-muted-foreground tabular text-sm">
                Page {meta.page} of {meta.totalPages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
      <CardDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} card={editing?.id ? editing : null} />
      <GenerateCardsDialog open={generating} onOpenChange={setGenerating} />
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}

// ───────────────────────── stats ─────────────────────────
function Stats() {
  const s = useQuery({ queryKey: ['revision', 'stats'], queryFn: revisionApi.stats });
  const h = useQuery({ queryKey: ['revision', 'history'], queryFn: () => revisionApi.history({ pageSize: 20 }) });
  const daily = (s.data?.daily ?? []).map((d) => ({ ...d, label: format(new Date(`${d.date}T12:00`), 'd MMM') }));
  const upcoming = useMemo(() => {
    if (!s.data) return [];
    const map = new Map(s.data.upcoming.map((u) => [u.date, u.count]));
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i + 1);
      const key = format(d, 'yyyy-MM-dd');
      return { date: key, label: format(d, 'EEE d'), count: map.get(key) ?? 0 };
    });
  }, [s.data]);
  const ratingRows = s.data ? Object.entries(s.data.ratings).map(([k, v]) => ({ rating: RATINGS.find((r) => r.value === k)?.label ?? k, count: v })) : [];

  if (s.isPending) return <ListSkeleton count={4} />;
  if (s.isError) return <ErrorState error={s.error} onRetry={s.refetch} />;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Cards in deck" value={s.data.total} icon={Layers} />
        <StatCard label="Due today" value={s.data.dueToday} icon={CalendarClock} accent="warning" />
        <StatCard label="Mastered" value={s.data.mastered} icon={Trophy} accent="success" hint="Interval of 21+ days" />
        <StatCard label="Retention" value={s.data.retentionRate != null ? `${s.data.retentionRate}%` : '—'} icon={Brain} accent="violet" hint={`${s.data.reviewsLast30Days} reviews in 30 days`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard title="Reviews per day" description="Last 14 days" table={{ columns: [{ key: 'label', label: 'Day' }, { key: 'reviews', label: 'Reviews', align: 'right' }], rows: daily }} empty={daily.every((d) => !d.reviews) ? <EmptyState compact icon={BarChart3} title="No reviews yet" /> : null}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={daily} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={16} />
              <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={40} />
              <RTooltip cursor={barCursor} content={<ChartTooltip />} />
              <Bar dataKey="reviews" name="Reviews" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Cards coming due" description="Next 14 days" table={{ columns: [{ key: 'label', label: 'Day' }, { key: 'count', label: 'Cards', align: 'right' }], rows: upcoming }} empty={upcoming.every((d) => !d.count) ? <EmptyState compact icon={CalendarClock} title="Nothing scheduled in the next two weeks" /> : null}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={upcoming} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={16} />
              <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={40} />
              <RTooltip cursor={barCursor} content={<ChartTooltip />} />
              <Bar dataKey="count" name="Cards due" fill="var(--series-7)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeaderRow icon={BarChart3} title="How you rated cards" description="Last 30 days" />
          <CardContent>
            <ul className="space-y-3">
              {ratingRows.map((r) => {
                const total = ratingRows.reduce((n, x) => n + x.count, 0);
                return (
                  <li key={r.rating}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{r.rating}</span>
                      <span className="tabular font-semibold">
                        {r.count} <span className="text-muted-foreground font-normal">({total ? Math.round((r.count / total) * 100) : 0}%)</span>
                      </span>
                    </div>
                    <Progress value={total ? (r.count / total) * 100 : 0} className="h-1.5" label={`${r.rating} share`} />
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeaderRow icon={History} title="Recent reviews" />
          <CardContent>
            {h.isPending ? (
              <ListSkeleton count={3} />
            ) : h.isError ? (
              <ErrorState compact error={h.error} />
            ) : h.data.data.length === 0 ? (
              <EmptyState compact icon={History} title="No reviews yet" />
            ) : (
              <ul className="scrollbar-thin max-h-72 divide-y overflow-y-auto">
                {h.data.data.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{r.card?.front ?? 'Deleted card'}</span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {RATINGS.find((x) => x.value === r.rating)?.label} · next {r.newInterval} d · {timeAgo(r.reviewedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function Revision() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'review';
  const stats = useQuery({ queryKey: ['revision', 'stats'], queryFn: revisionApi.stats });
  return (
    <div>
      <PageHeader icon={RotateCcw} title="Revision Center" description="Spaced-repetition flashcards and topic revision that adapt to how well you remember." />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="review">
            <Eye /> Review{stats.data?.dueToday ? ` (${stats.data.dueToday})` : ''}
          </TabsTrigger>
          <TabsTrigger value="topics">
            <Brain /> Topics
          </TabsTrigger>
          <TabsTrigger value="deck">
            <Layers /> Deck
          </TabsTrigger>
          <TabsTrigger value="stats">
            <BarChart3 /> Stats
          </TabsTrigger>
        </TabsList>
        <TabsContent value="review">
          <ReviewSession />
        </TabsContent>
        <TabsContent value="topics">
          <TopicRevision />
        </TabsContent>
        <TabsContent value="deck">
          <Deck />
        </TabsContent>
        <TabsContent value="stats">
          <Stats />
        </TabsContent>
      </Tabs>
    </div>
  );
}
