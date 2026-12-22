import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router-dom';
import { BusinessOnboardingModal } from '../../features/businesses/BusinessOnboardingModal';
import { useAuth } from '../../hooks/useAuth';
import { getRouteMeta } from '../../app/routes';
import { cn } from '../../lib/cn';
import { PageContainer } from './PageContainer';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { isDemoMode } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [createBizOpen, setCreateBizOpen] = useState(false);

  const matchedRoute = getRouteMeta(pathname);
  const pageTitle = matchedRoute
    ? t(matchedRoute.labelKey, { defaultValue: matchedRoute.fallbackLabel })
    : t('app.name');

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop persistent collapsible sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden border-r border-sidebar-border transition-[width] duration-200 lg:block print:hidden',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
        />
      </aside>

      {/* Mobile / tablet slide-over drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-ink/45 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl">
            <Sidebar
              collapsed={false}
              onToggleCollapse={() => {}}
              isMobileDrawer
              onCloseMobile={() => setMobileNavOpen(false)}
              onNavigate={() => setMobileNavOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div
        className={cn(
          'flex min-h-screen min-w-0 flex-col transition-[padding-left] duration-200',
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-64',
          'print:pl-0',
        )}
      >
        {isDemoMode && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 bg-warn-soft px-4 py-1.5 text-center text-xs font-medium text-warn border-b border-warn/25"
          >
            <FlaskConical className="h-3.5 w-3.5 shrink-0" />
            <span>{t('app.demoBanner')}</span>
          </div>
        )}

        <TopBar
          pageTitle={pageTitle}
          onOpenMobileMenu={() => setMobileNavOpen(true)}
          onOpenCreateBusiness={() => setCreateBizOpen(true)}
        />

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 print:p-0">
          <PageContainer>
            <Outlet context={{ openCreateBusiness: () => setCreateBizOpen(true) }} />
          </PageContainer>
        </main>
      </div>

      <BusinessOnboardingModal
        open={createBizOpen}
        onClose={() => setCreateBizOpen(false)}
      />
    </div>
  );
}

export { AppShell as AppLayout };
