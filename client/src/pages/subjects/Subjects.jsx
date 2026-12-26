import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, GraduationCap, MoreVertical, Pencil, Plus, Search, Trash2, Upload, Layers, Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress, Segmented } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/menu';
import { PageHeader, EmptyState, ErrorState, GridSkeleton } from '@/components/common/states';
import { LevelBadge, useSubjectColor } from '@/components/common/display';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { SubjectFormDialog } from '@/components/syllabus/forms';
import { subjectsApi } from '@/services';
import { useApiMutation, useSubjects } from '@/hooks';
import { countdown, formatDate } from '@/utils/format';

const PRIORITY_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 };

function SubjectCard({ subject: s, onEdit, onDelete }) {
  const color = useSubjectColor()(s.color);
  return (
    <Card interactive className="group relative flex flex-col overflow-hidden">
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: color }} aria-hidden />
      <div className="flex items-start justify-between gap-2 p-5 pb-3">
        <Link to={`/subjects/${s.id}`} className="min-w-0 flex-1 after:absolute after:inset-0">
          <h3 className="font-display group-hover:text-primary truncate text-base font-semibold transition-colors">{s.name}</h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <LevelBadge value={s.difficulty} />
            <LevelBadge value={s.priority} prefix="Priority" />
          </div>
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="relative z-10" aria-label={`Actions for ${s.name}`}>
              <MoreVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> Edit subject
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={onDelete}>
              <Trash2 /> Delete subject
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-auto space-y-3 px-5 pb-5">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              {s.completedTopics}/{s.totalTopics} topics
            </span>
            <span className="tabular font-semibold">{s.progress}%</span>
          </div>
          <Progress value={s.progress} indicatorStyle={{ background: color }} label={`${s.name} progress`} />
        </div>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1">
            <Layers className="size-3.5" /> {s.totalChapters} chapters
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" /> ~{Math.round(s.estimatedHours)} h
          </span>
          {s.averageMastery > 0 && <span>Mastery {s.averageMastery}%</span>}
        </div>
        {s.nextExam && (
          <div className="bg-muted/60 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs">
            <GraduationCap className="text-violet size-3.5" />
            <span className="min-w-0 flex-1 truncate">{s.nextExam.title}</span>
            <span className="font-semibold whitespace-nowrap" title={formatDate(s.nextExam.examDate)}>
              {countdown(s.nextExam.examDate)}
            </span>
          </div>
        )}
      </div>
    </Card>
  );
}

export default function Subjects() {
  const query = useSubjects();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('priority');
  const [editing, setEditing] = useState(null); // null | {} (new) | subject
  const confirm = useConfirm();
  const remove = useApiMutation((id) => subjectsApi.remove(id), { success: 'Subject deleted', invalidate: ['subjects', 'analytics', 'planner', 'sessions', 'exams'] });

  const list = useMemo(() => {
    const term = search.trim().toLowerCase();
    const items = (query.data ?? []).filter((s) => !term || s.name.toLowerCase().includes(term));
    const sorters = {
      priority: (a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || a.name.localeCompare(b.name),
      progress: (a, b) => a.progress - b.progress,
      name: (a, b) => a.name.localeCompare(b.name),
      exam: (a, b) => (a.nextExam ? new Date(a.nextExam.examDate) : Infinity) - (b.nextExam ? new Date(b.nextExam.examDate) : Infinity),
    };
    return [...items].sort(sorters[sort]);
  }, [query.data, search, sort]);

  return (
    <div>
      <PageHeader
        icon={BookOpen}
        title="My Subjects"
        description="Everything you’re studying, with progress across chapters and topics."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/syllabus?tab=analyzer">
                <Upload /> Import syllabus
              </Link>
            </Button>
            <Button onClick={() => setEditing({})}>
              <Plus /> Add subject
            </Button>
          </>
        }
      />

      {query.isSuccess && query.data.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-xs">
            <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter subjects" className="pl-9" aria-label="Filter subjects" />
          </div>
          <Segmented
            size="sm"
            aria-label="Sort by"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'priority', label: 'Priority' },
              { value: 'exam', label: 'Next exam' },
              { value: 'progress', label: 'Least progress' },
              { value: 'name', label: 'A–Z' },
            ]}
          />
        </div>
      )}

      {query.isPending ? (
        <GridSkeleton count={6} itemClassName="h-52" />
      ) : query.isError ? (
        <Card>
          <ErrorState error={query.error} onRetry={query.refetch} title="Could not load your subjects" />
        </Card>
      ) : query.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={BookOpen}
            title="Add your first subject"
            description="Create subjects by hand or upload a syllabus and let AI extract chapters and topics for you to review."
            action={
              <>
                <Button onClick={() => setEditing({})}>
                  <Plus /> Add subject
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/syllabus?tab=analyzer">
                    <Upload /> Import a syllabus
                  </Link>
                </Button>
              </>
            }
          />
        </Card>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState compact icon={Search} title="No matching subjects" description={`Nothing matches “${search}”.`} />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => (
            <SubjectCard
              key={s.id}
              subject={s}
              onEdit={() => setEditing(s)}
              onDelete={() =>
                confirm.ask({
                  title: `Delete ${s.name}?`,
                  description: 'This permanently deletes its chapters, topics and planned sessions. Exams, quizzes, flashcards and documents are kept but no longer linked to it. Logged study time stays in your analytics.',
                  confirmLabel: 'Delete subject',
                  onConfirm: () => remove.mutateAsync(s.id),
                })
              }
            />
          ))}
        </div>
      )}

      <SubjectFormDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} subject={editing?.id ? editing : null} nextColorIndex={query.data?.length ?? 0} />
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}
