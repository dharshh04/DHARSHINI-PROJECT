import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { isToday, isYesterday, format } from 'date-fns';
import { Bell, BellOff, CheckCheck, ChevronRight, Mail, MailOpen, MoreHorizontal, Settings2, Trash2, Eraser } from 'lucide-react';
import { notificationsApi } from '@/services';
import { useApiMutation } from '@/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Segmented, Select } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from '@/components/ui/menu';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { NotificationIcon } from './NotificationIcon';
import { NOTIFICATION_TYPES } from '@/utils/constants';
import { timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const TYPE_OPTIONS = [...NOTIFICATION_TYPES.map((t) => ({ value: t.value, label: t.label })), { value: 'SYSTEM', label: 'System' }];
const PAGE_SIZE = 20;

const dayLabel = (d) => {
  const date = new Date(d);
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'EEEE, d MMMM yyyy');
};

function NotificationRow({ n, onOpen, onToggleRead, onDelete, busy }) {
  return (
    <li className={cn('group relative flex items-start gap-3 px-4 py-3.5 transition-colors sm:px-5', !n.isRead && 'bg-primary/[0.04]')}>
      <NotificationIcon type={n.type} />
      <button type="button" onClick={() => onOpen(n)} className="focus-visible:ring-ring/40 min-w-0 flex-1 cursor-pointer rounded-md text-left outline-none focus-visible:ring-[3px]">
        <span className="flex items-center gap-2">
          <span className={cn('truncate text-sm', n.isRead ? 'font-medium' : 'font-semibold')}>{n.title}</span>
          {!n.isRead && (
            <span className="bg-primary size-2 shrink-0 rounded-full">
              <span className="sr-only">Unread</span>
            </span>
          )}
        </span>
        <span className="text-muted-foreground mt-0.5 block text-sm">{n.message}</span>
        <span className="text-muted-foreground/80 mt-1 flex items-center gap-1 text-xs">
          <Tooltip content={format(new Date(n.createdAt), 'd MMM yyyy, HH:mm')}>
            <span>{timeAgo(n.createdAt)}</span>
          </Tooltip>
          {n.emailSent && (
            <>
              <span aria-hidden>·</span>
              <Mail className="size-3" /> Emailed
            </>
          )}
          {n.link && (
            <>
              <span aria-hidden>·</span>
              <span className="text-primary inline-flex items-center font-medium">
                Open <ChevronRight className="size-3" />
              </span>
            </>
          )}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${n.title}`} disabled={busy}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-44">
          <DropdownMenuItem onSelect={() => onToggleRead(n)}>
            {n.isRead ? <Mail /> : <MailOpen />} {n.isRead ? 'Mark as unread' : 'Mark as read'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => onDelete(n)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

export default function Notifications() {
  const navigate = useNavigate();
  const [view, setView] = useState('all');
  const [type, setType] = useState(null);
  const [page, setPage] = useState(1);
  const { ask, props: confirmProps } = useConfirm();

  const params = { page, pageSize: PAGE_SIZE, ...(view === 'unread' ? { unread: 'true' } : {}), ...(type ? { type } : {}) };
  const list = useQuery({ queryKey: ['notifications', 'list', params], queryFn: () => notificationsApi.list(params), placeholderData: (prev) => prev });
  const items = useMemo(() => list.data?.data ?? [], [list.data]);
  const meta = list.data?.meta;
  const unread = meta?.unreadCount ?? 0;

  const markRead = useApiMutation(notificationsApi.markRead, { invalidate: ['notifications'] });
  const markUnread = useApiMutation(notificationsApi.markUnread, { invalidate: ['notifications'] });
  const markAll = useApiMutation(notificationsApi.markAllRead, { success: 'All notifications marked as read', invalidate: ['notifications'] });
  const remove = useApiMutation(notificationsApi.remove, { success: 'Notification deleted', invalidate: ['notifications'] });
  const clearRead = useApiMutation(notificationsApi.clearRead, { success: (d) => `${d.deleted} read notification${d.deleted === 1 ? '' : 's'} deleted`, invalidate: ['notifications'] });

  const groups = useMemo(() => {
    const out = [];
    for (const n of items) {
      const label = dayLabel(n.createdAt);
      const last = out[out.length - 1];
      if (last?.label === label) last.items.push(n);
      else out.push({ label, items: [n] });
    }
    return out;
  }, [items]);

  const onOpen = (n) => {
    if (!n.isRead) markRead.mutate(n.id);
    if (n.link) navigate(n.link);
  };
  const changeFilter = (fn) => (v) => {
    setPage(1);
    fn(v);
  };

  const filtered = view === 'unread' || type;
  const busyId = (m) => (m.isPending ? m.variables : null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Reminders for sessions, exams, revision and goals."
        icon={Bell}
        actions={
          <>
            <Button variant="ghost" asChild>
              <Link to="/settings?tab=notifications">
                <Settings2 /> Preferences
              </Link>
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                ask({
                  title: 'Delete all read notifications?',
                  description: 'Unread notifications are kept. This cannot be undone.',
                  confirmLabel: 'Delete read',
                  onConfirm: () => clearRead.mutateAsync(),
                })
              }
            >
              <Eraser /> Clear read
            </Button>
            <Button onClick={() => markAll.mutate()} loading={markAll.isPending} disabled={!unread}>
              <CheckCheck /> Mark all read
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          aria-label="Show"
          value={view}
          onChange={changeFilter(setView)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: unread ? `Unread (${unread})` : 'Unread' },
          ]}
        />
        <Select aria-label="Filter by type" className="w-52" value={type} onValueChange={changeFilter(setType)} allowNone noneLabel="All types" placeholder="All types" options={TYPE_OPTIONS} />
      </div>

      {list.isLoading ? (
        <Card className="p-4">
          <ListSkeleton count={6} />
        </Card>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} title="Could not load notifications" />
      ) : !items.length ? (
        <EmptyState
          icon={filtered ? BellOff : Bell}
          title={view === 'unread' && !type ? 'You’re all caught up' : filtered ? 'No notifications match this filter' : 'No notifications yet'}
          description={
            filtered
              ? 'Try showing all notifications or another type.'
              : 'Reminders appear here before sessions and exams, when flashcards are due, and when goal deadlines get close.'
          }
          action={
            filtered ? (
              <Button
                variant="outline"
                onClick={() => {
                  setView('all');
                  setType(null);
                  setPage(1);
                }}
              >
                Show all
              </Button>
            ) : (
              <Button variant="outline" asChild>
                <Link to="/settings?tab=notifications">Notification preferences</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className={cn('space-y-5 transition-opacity', list.isFetching && list.isPlaceholderData && 'opacity-60')}>
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="text-muted-foreground mb-2 px-1 text-xs font-semibold tracking-wide uppercase">{g.label}</h2>
              <Card className="overflow-hidden p-0">
                <ul className="divide-y">
                  {g.items.map((n) => (
                    <NotificationRow
                      key={n.id}
                      n={n}
                      busy={[busyId(markRead), busyId(markUnread), busyId(remove)].includes(n.id)}
                      onOpen={onOpen}
                      onToggleRead={(x) => (x.isRead ? markUnread.mutate(x.id) : markRead.mutate(x.id))}
                      onDelete={(x) => remove.mutate(x.id)}
                    />
                  ))}
                </ul>
              </Card>
            </section>
          ))}

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-caption tabular">
                Page {meta.page} of {meta.totalPages} · {meta.total} notifications
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1 || list.isFetching} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" disabled={page >= meta.totalPages || list.isFetching} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog {...confirmProps} />
    </div>
  );
}
