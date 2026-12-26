import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, Menu, Moon, Sun, Monitor, LogOut, Settings, UserRound, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from '@/components/ui/menu';
import { useTheme } from '@/context/ThemeContext';
import { useThemePreference } from '@/hooks';
import { useAuth } from '@/context/AuthContext';
import { GlobalSearch } from './GlobalSearch';
import { NotificationBell } from './NotificationBell';
import { NAV_ITEMS } from './nav';
import { useCrumbs } from './crumbs';
import { cn } from '@/utils/cn';

export function ThemeToggle() {
  const { isDark } = useTheme();
  const { theme, setTheme } = useThemePreference();
  const options = [
    { value: 'LIGHT', label: 'Light', icon: Sun },
    { value: 'DARK', label: 'Dark', icon: Moon },
    { value: 'SYSTEM', label: 'System', icon: Monitor },
  ];
  return (
    <DropdownMenu>
      <Tooltip content="Theme">
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Change theme">
            {isDark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
          </Button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent className="w-40">
        {options.map((o) => (
          <DropdownMenuItem key={o.value} onSelect={() => setTheme(o.value)} className={cn(theme === o.value && 'bg-muted font-semibold')}>
            <o.icon /> {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="focus-visible:ring-ring/40 cursor-pointer rounded-full outline-none focus-visible:ring-[3px]" aria-label="Profile menu">
          <Avatar name={user?.fullName} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-semibold">{user?.fullName}</p>
          <p className="text-muted-foreground truncate text-xs">{user?.email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Account</DropdownMenuLabel>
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

function Breadcrumbs() {
  const { pathname } = useLocation();
  const crumbs = useCrumbs(pathname, NAV_ITEMS);
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
      <Link to="/dashboard" className="text-muted-foreground hover:text-foreground" aria-label="Home">
        <Home className="size-4" />
      </Link>
      {crumbs.map((c, i) => (
        <span key={c.to} className="flex min-w-0 items-center gap-1.5">
          <ChevronRight className="text-muted-foreground/60 size-3.5 shrink-0" />
          {i === crumbs.length - 1 ? (
            <span className="truncate font-semibold" aria-current="page">
              {c.label}
            </span>
          ) : (
            <Link to={c.to} className="text-muted-foreground hover:text-foreground truncate">
              {c.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}

export function Topbar({ onOpenMobileNav }) {
  return (
    <header className="bg-background/80 sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 backdrop-blur-md sm:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onOpenMobileNav} aria-label="Open navigation">
        <Menu className="size-5" />
      </Button>
      <div className="w-56 min-w-0 shrink xl:w-72">
        <Breadcrumbs />
      </div>
      <div className="flex flex-1 justify-center">
        <GlobalSearch />
      </div>
      <div className="flex items-center gap-1">
        <NotificationBell />
        <ThemeToggle />
        <span className="ml-1">
          <UserMenu />
        </span>
      </div>
    </header>
  );
}
