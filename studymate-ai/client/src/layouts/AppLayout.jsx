import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Sidebar, SidebarNav, UserFooter } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { Logo } from '@/components/layout/Logo';
import { MOBILE_TABS, titleForPath } from '@/components/layout/nav';
import { CrumbContext, useCrumbState } from '@/components/layout/crumbs';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { PageSkeleton } from '@/components/common/states';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { useAccountThemeSync, useDocumentTitle, useLocalStorage } from '@/hooks';
import { cn } from '@/utils/cn';

function MobileTabs() {
  return (
    <nav className="bg-card/95 fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden" aria-label="Quick navigation">
      {MOBILE_TABS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium transition-colors', isActive ? 'text-primary' : 'text-muted-foreground')}
        >
          <item.icon className="size-5" />
          <span className="max-w-full truncate px-1">{item.label.replace('AI Study ', '').replace(' Center', '')}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export default function AppLayout() {
  const [collapsed, setCollapsed] = useLocalStorage('sm-sidebar-collapsed', false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const crumbState = useCrumbState();
  useDocumentTitle(titleForPath(pathname));
  useAccountThemeSync();

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <CrumbContext.Provider value={crumbState}>
      <div className="bg-background flex min-h-dvh">
        <a href="#main" className="focus:bg-card sr-only z-50 rounded-lg px-3 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:shadow-lg">
          Skip to content
        </a>
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="bg-sidebar flex flex-col">
            <div className="flex h-16 items-center px-5">
              <Logo />
            </div>
            <SidebarNav onNavigate={() => setMobileOpen(false)} />
            <div className="border-t p-3">
              <UserFooter />
            </div>
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onOpenMobileNav={() => setMobileOpen(true)} />
          <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
            <ErrorBoundary key={pathname.split('/')[1]}>
              <Suspense fallback={<PageSkeleton />}>
                <div className="animate-fade-up">
                  <Outlet />
                </div>
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
        <MobileTabs />
      </div>
    </CrumbContext.Provider>
  );
}
