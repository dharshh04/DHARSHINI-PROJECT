import { NavLink, useNavigate } from 'react-router-dom';
import { ChevronsLeft, ChevronsRight, LogOut, Settings, UserRound, MoreHorizontal } from 'lucide-react';
import { NAV_SECTIONS } from './nav';
import { Logo } from './Logo';
import { Tooltip, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/menu';
import { Avatar } from '@/components/ui/controls';
import { useAuth } from '@/context/AuthContext';
import { useUnreadCount } from '@/hooks';
import { cn } from '@/utils/cn';

function NavItem({ item, collapsed, onNavigate, unread }) {
  const showBadge = item.badge === 'notifications' && unread > 0;
  const link = (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
          collapsed && 'justify-center px-0',
          isActive ? 'bg-sidebar-active text-sidebar-active-foreground' : 'text-sidebar-foreground/75 hover:bg-muted hover:text-sidebar-foreground'
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="bg-primary absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full" aria-hidden />}
          <item.icon className={cn('size-[18px] shrink-0', isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-sidebar-foreground')} />
          {!collapsed && <span className="truncate">{item.label}</span>}
          {showBadge &&
            (collapsed ? (
              <span className="bg-destructive ring-sidebar absolute top-2 right-2.5 size-2 rounded-full ring-2" aria-label={`${unread} unread`} />
            ) : (
              <span className="bg-destructive tabular ml-auto rounded-full px-1.5 py-px text-[11px] font-semibold text-white" aria-label={`${unread} unread`}>
                {unread > 99 ? '99+' : unread}
              </span>
            ))}
        </>
      )}
    </NavLink>
  );
  return (
    <Tooltip content={item.label} side="right" disabled={!collapsed}>
      {link}
    </Tooltip>
  );
}

export function UserFooter({ collapsed }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn('hover:bg-muted focus-visible:ring-ring/40 flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left transition-colors outline-none focus-visible:ring-[3px]', collapsed && 'justify-center')}
          aria-label="Account menu"
        >
          <Avatar name={user?.fullName} src={user?.avatarUrl} />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{user?.fullName}</span>
                <span className="text-muted-foreground block truncate text-xs">{user?.email}</span>
              </span>
              <MoreHorizontal className="text-muted-foreground size-4" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={collapsed ? 'right' : 'top'} align={collapsed ? 'end' : 'start'} className="w-56">
        <DropdownMenuLabel>Signed in as {user?.fullName?.split(' ')[0]}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => navigate('/settings?tab=profile')}>
          <UserRound /> Profile
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/settings')}>
          <Settings /> Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => logout().then(() => navigate('/login'))}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SidebarNav({ collapsed = false, onNavigate }) {
  const { data: unread = 0 } = useUnreadCount();
  return (
    <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-2" aria-label="Main">
      {NAV_SECTIONS.map((section) => (
        <div key={section.label}>
          {collapsed ? <div className="bg-sidebar-border mx-3 mb-2 h-px first:hidden" /> : <p className="text-muted-foreground/80 mb-1.5 px-3 text-[11px] font-semibold tracking-wider uppercase">{section.label}</p>}
          <div className="space-y-0.5">
            {section.items.map((item) => (
              <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} unread={unread} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ collapsed, onToggle }) {
  return (
    <aside
      className={cn('bg-sidebar border-sidebar-border sticky top-0 hidden h-dvh shrink-0 flex-col border-r transition-[width] duration-200 lg:flex', collapsed ? 'w-[76px]' : 'w-64')}
      aria-label="Sidebar"
    >
      <div className={cn('flex h-16 items-center px-4', collapsed ? 'justify-center' : 'justify-between')}>
        <NavLink to="/dashboard" className="rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40" aria-label="StudyMate AI home">
          <Logo collapsed={collapsed} />
        </NavLink>
        {!collapsed && (
          <Tooltip content="Collapse sidebar" side="right">
            <button type="button" onClick={onToggle} className="text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer rounded-lg p-1.5" aria-label="Collapse sidebar">
              <ChevronsLeft className="size-4" />
            </button>
          </Tooltip>
        )}
      </div>
      {collapsed && (
        <div className="flex justify-center pb-2">
          <Tooltip content="Expand sidebar" side="right">
            <button type="button" onClick={onToggle} className="text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer rounded-lg p-1.5" aria-label="Expand sidebar">
              <ChevronsRight className="size-4" />
            </button>
          </Tooltip>
        </div>
      )}
      <SidebarNav collapsed={collapsed} />
      <div className="border-sidebar-border border-t p-3">
        <UserFooter collapsed={collapsed} />
      </div>
    </aside>
  );
}
