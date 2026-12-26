import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, CalendarCheck2, CalendarClock, CheckCircle2, Download, FileClock, History, RefreshCw, Sparkles, Trash2, Wand2, CalendarDays, Eye } from 'lucide-react';
import { plannerApi } from '@/services';
import { getErrorMessage } from '@/services/api';
import { useApiMutation } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { PageHeader, EmptyState, ErrorState, PageSkeleton, ListSkeleton, Notice } from '@/components/common/states';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { SESSION_KEYS } from '@/components/sessions/SessionDialogs';
import { PlanView } from './PlanView';
import { GenerateForm } from './GenerateForm';
import { Reschedule } from './Reschedule';
import { formatDate, timeAgo } from '@/utils/format';

const STATUS_TONE = { DRAFT: 'warning', APPROVED: 'success', ARCHIVED: 'neutral' };

function usePdf() {
  const [busy, setBusy] = useState(null);
  const download = async (id) => {
    setBusy(id);
    try {
      await plannerApi.downloadPdf(id);
      toast.success('Timetable PDF downloaded');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the PDF'));
    } finally {
      setBusy(null);
    }
  };
  return { download, busy };
}

function PlanHistory() {
  const q = useQuery({ queryKey: ['planner', 'list'], queryFn: plannerApi.list });
  const [viewId, setViewId] = useState(null);
  const view = useQuery({ queryKey: ['planner', 'plan', viewId], queryFn: () => plannerApi.get(viewId), enabled: Boolean(viewId) });
  const pdf = usePdf();
  const confirm = useConfirm();
  const remove = useApiMutation((id) => plannerApi.remove(id), { success: 'Plan removed', invalidate: SESSION_KEYS });
  return (
    <Card>
      <CardHeaderRow icon={History} title="All plans" description="Approved plans are archived (history kept) when you remove or replace them." />
      <CardContent>
        {q.isPending ? (
          <ListSkeleton count={3} />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : q.data.length === 0 ? (
          <EmptyState compact icon={FileClock} title="No plans yet" />
        ) : (
          <ul className="divide-y">
            {q.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {formatDate(p.startDate, 'd MMM')} – {formatDate(p.endDate, 'd MMM yyyy')} · {p._count.sessions} sessions · created {timeAgo(p.createdAt)}
                    {p.aiUsed ? ' · AI-assisted' : ''}
                  </p>
                </div>
                <Badge tone={STATUS_TONE[p.status]}>{p.status.charAt(0) + p.status.slice(1).toLowerCase()}</Badge>
                <Button variant="ghost" size="icon-sm" onClick={() => setViewId(p.id)} aria-label={`View ${p.title}`}>
                  <Eye />
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => pdf.download(p.id)} loading={pdf.busy === p.id} aria-label={`Download ${p.title} as PDF`}>
                  {pdf.busy !== p.id && <Download />}
                </Button>
                {p.status !== 'ARCHIVED' && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={p.status === 'APPROVED' ? `Archive ${p.title}` : `Delete ${p.title}`}
                    onClick={() =>
                      confirm.ask({
                        title: p.status === 'APPROVED' ? 'Archive this active plan?' : 'Delete this draft?',
                        description: p.status === 'APPROVED' ? 'Future unstarted sessions are removed from your calendar. Completed sessions and logged time are kept.' : 'The draft and its preview sessions are deleted. Your calendar is not affected.',
                        confirmLabel: p.status === 'APPROVED' ? 'Archive plan' : 'Delete draft',
                        onConfirm: () => remove.mutateAsync(p.id),
                      })
                    }
                  >
                    {p.status === 'APPROVED' ? <Archive /> : <Trash2 />}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <Dialog open={Boolean(viewId)} onOpenChange={(o) => !o && setViewId(null)}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>{view.data?.title ?? 'Study plan'}</DialogTitle>
            <DialogDescription>{view.data ? `${formatDate(view.data.startDate, 'd MMM')} – ${formatDate(view.data.endDate, 'd MMM yyyy')}` : 'Loading…'}</DialogDescription>
          </DialogHeader>
          {view.isPending ? <ListSkeleton count={4} /> : view.isError ? <ErrorState compact error={view.error} /> : <PlanView plan={view.data} readOnly />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog {...confirm.props} />
    </Card>
  );
}

export default function Planner() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'plan';
  const setTab = (t) => setParams({ tab: t }, { replace: true });
  const q = useQuery({ queryKey: ['planner', 'active'], queryFn: plannerApi.active });
  const pdf = usePdf();
  const confirm = useConfirm();
  const approve = useApiMutation((id) => plannerApi.approve(id), { success: 'Plan approved — your sessions are in the calendar.', invalidate: SESSION_KEYS });
  const discard = useApiMutation((id) => plannerApi.remove(id), { success: 'Draft discarded', invalidate: ['planner'] });

  const active = q.data?.active;
  const draft = q.data?.draft;

  return (
    <div>
      <PageHeader
        icon={CalendarClock}
        title="AI Study Planner"
        description="AI analyses your progress and exams; a deterministic scheduler builds a conflict-free timetable you approve."
        actions={
          <>
            {active && (
              <Button variant="outline" onClick={() => pdf.download(active.id)} loading={pdf.busy === active.id}>
                {pdf.busy !== active.id && <Download />} Download PDF
              </Button>
            )}
            <Button variant="gradient" onClick={() => setTab('generate')}>
              <Sparkles /> {active || draft ? 'New plan' : 'Generate plan'}
            </Button>
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="plan">
            <CalendarCheck2 /> {draft ? 'Review draft' : 'Current plan'}
          </TabsTrigger>
          <TabsTrigger value="generate">
            <Wand2 /> Generate
          </TabsTrigger>
          <TabsTrigger value="reschedule">
            <RefreshCw /> Reschedule
          </TabsTrigger>
          <TabsTrigger value="history">
            <History /> History
          </TabsTrigger>
        </TabsList>

        <TabsContent value="plan" className="space-y-6">
          {q.isPending ? (
            <PageSkeleton />
          ) : q.isError ? (
            <Card>
              <ErrorState error={q.error} onRetry={q.refetch} title="Could not load your plan" />
            </Card>
          ) : !active && !draft ? (
            <Card>
              <EmptyState
                icon={CalendarClock}
                title="No study plan yet"
                description="Generate a draft plan from your subjects, exams and availability. You’ll review it before anything is added to your calendar."
                action={
                  <Button variant="gradient" onClick={() => setTab('generate')}>
                    <Sparkles /> Generate my plan
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              {draft && (
                <section className="space-y-4">
                  <Card className="border-warning/40 bg-warning/[0.04] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge tone="warning">Draft</Badge>
                          <h2 className="font-display text-lg font-semibold">{draft.title}</h2>
                        </div>
                        <p className="text-muted-foreground mt-1 text-sm">
                          Generated {timeAgo(draft.createdAt)}. Review the sessions below — {active ? 'approving replaces the unstarted future sessions of your current plan.' : 'approving adds them to your calendar.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="ghost" onClick={() => confirm.ask({ title: 'Discard this draft?', description: 'The draft is deleted. Your calendar is not affected.', confirmLabel: 'Discard', onConfirm: () => discard.mutateAsync(draft.id) })}>
                          <Trash2 /> Discard
                        </Button>
                        <Button variant="outline" onClick={() => setTab('generate')}>
                          <RefreshCw /> Regenerate
                        </Button>
                        <Button variant="success" onClick={() => approve.mutate(draft.id)} loading={approve.isPending}>
                          {!approve.isPending && <CheckCircle2 />} Approve plan
                        </Button>
                      </div>
                    </div>
                    {approve.isError && (
                      <Notice tone="danger" icon={CalendarDays} className="mt-4">
                        {getErrorMessage(approve.error)}
                      </Notice>
                    )}
                  </Card>
                  <PlanView plan={draft} readOnly />
                </section>
              )}
              {active && !draft && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Badge tone="success">
                        <CheckCircle2 /> Active
                      </Badge>
                      <h2 className="font-display text-lg font-semibold">{active.title}</h2>
                    </div>
                    <Button variant="ghost" size="sm" asChild>
                      <Link to="/calendar">
                        <CalendarDays /> Open in calendar
                      </Link>
                    </Button>
                  </div>
                  <PlanView plan={active} />
                </section>
              )}
              {active && draft && (
                <p className="text-muted-foreground text-sm">
                  Your active plan “{active.title}” stays unchanged until you approve this draft.
                </p>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="generate">
          <GenerateForm hasActive={Boolean(active)} onGenerated={() => setTab('plan')} />
        </TabsContent>
        <TabsContent value="reschedule">
          <Reschedule />
        </TabsContent>
        <TabsContent value="history">
          <PlanHistory />
        </TabsContent>
      </Tabs>
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}
