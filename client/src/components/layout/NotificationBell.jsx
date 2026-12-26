import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui/menu';
import { Button } from '@/components/ui/button';
import { notificationsApi } from '@/services';
import { useApiMutation, useUnreadCount } from '@/hooks';
import { ListSkeleton } from '@/components/common/states';
import { NotificationIcon } from '@/pages/notifications/NotificationIcon';
import { timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { data: unread = 0 } = useUnreadCount();
  const list = useQuery({ queryKey: ['notifications', 'latest'], queryFn: () => notificationsApi.list({ pageSize: 6 }), enabled: open });
  const markAll = useApiMutation(notificationsApi.markAllRead, { invalidate: ['notifications'] });
  const markRead = useApiMutation(notificationsApi.markRead, { invalidate: ['notifications'], error: false });

  const openItem = (n) => {
    if (!n.isRead) markRead.mutate(n.id);
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content="Notifications">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
            <Bell className="size-[18px]" />
            {unread > 0 && (
              <span className="bg-destructive ring-background tabular absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ring-2">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-display font-semibold">Notifications</p>
          {unread > 0 && (
            <Button variant="ghost" size="sm" onClick={() => markAll.mutate()} loading={markAll.isPending}>
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        <div className="scrollbar-thin max-h-96 overflow-y-auto p-2">
          {list.isPending ? (
            <ListSkeleton count={3} />
          ) : list.isError ? (
            <p className="text-destructive-foreground p-4 text-center text-sm">Could not load notifications.</p>
          ) : list.data.data.length === 0 ? (
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-sm">
              <Bell className="size-6" /> You’re all caught up.
            </div>
          ) : (
            list.data.data.map((n) => (
              <button key={n.id} type="button" onClick={() => openItem(n)} className={cn('hover:bg-muted flex w-full cursor-pointer items-start gap-3 rounded-xl p-2.5 text-left transition-colors', !n.isRead && 'bg-primary/5')}>
                <NotificationIcon type={n.type} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{n.title}</span>
                    {!n.isRead && <span className="bg-primary size-2 shrink-0 rounded-full" aria-label="Unread" />}
                  </span>
                  <span className="text-muted-foreground line-clamp-2 text-xs">{n.message}</span>
                  <span className="text-muted-foreground/80 mt-0.5 block text-[11px]">{timeAgo(n.createdAt)}</span>
                </span>
              </button>
            ))
          )}
        </div>
        <div className="border-t p-2">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to="/notifications" onClick={() => setOpen(false)}>
              View all notifications
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
