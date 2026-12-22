import { useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, LogOut, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { NAV_GROUPS, ROUTES, type RoutePath } from '../../app/routes';
import { useAuth } from '../../hooks/useAuth';
import { cn } from '../../lib/cn';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate?: () => void;
  isMobileDrawer?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  onNavigate,
  isMobileDrawer = false,
  onCloseMobile,
}: SidebarProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      // Always redirect to login even if logout request fails.
    } finally {
      setIsLoggingOut(false);
      onNavigate?.();
      navigate(ROUTES.LOGIN, { replace: true });
    }
  };

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-ink">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
        <NavLink
          to={ROUTES.DASHBOARD}
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white shadow-xs">
            <Activity className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-white">
                {t('app.name')}
              </div>
              <div className="truncate text-[10px] text-sidebar-muted">FinTech Intelligence</div>
            </div>
          )}
        </NavLink>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={t('nav.closeMenu')}
            className="rounded-lg p-1.5 text-sidebar-muted hover:bg-sidebar-surface hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            title={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            className="hidden rounded-lg p-1.5 text-sidebar-muted hover:bg-sidebar-surface hover:text-white lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.titleKey}>
            {!collapsed && (
              <div className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-sidebar-muted uppercase">
                {t(group.titleKey)}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    title={collapsed ? t(item.labelKey) : undefined}
                    className={({ isActive }) => {
                      const active = item.matchPaths
                        ? item.matchPaths.includes(pathname as RoutePath)
                        : isActive;
                      return cn(
                        'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium transition-colors',
                        collapsed && 'justify-center px-0',
                        active
                          ? 'bg-brand text-white'
                          : 'text-sidebar-ink/85 hover:bg-sidebar-surface hover:text-white',
                      );
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed && (
                      <>
                        <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                        {item.comingSoon && (
                          <span className="rounded bg-sidebar-surface px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-sidebar-muted uppercase">
                            {t('nav.comingSoon')}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar User Profile & Logout Footer */}
      <div className="shrink-0 border-t border-sidebar-border p-2.5">
        <div
          className={cn(
            'flex items-center gap-2.5 rounded-lg px-2 py-2',
            collapsed ? 'flex-col justify-center gap-2' : 'justify-between',
          )}
        >
          <NavLink
            to={ROUTES.SETTINGS}
            onClick={onNavigate}
            title={collapsed ? user?.full_name || user?.email || t('nav.settings') : undefined}
            className="flex min-w-0 items-center gap-2.5 text-sidebar-ink hover:text-white"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
              {(user?.first_name?.[0] || user?.email?.[0] || 'U').toUpperCase()}
            </span>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-white">
                  {user?.full_name || user?.email || 'Account'}
                </p>
                <p className="truncate text-[10px] text-sidebar-muted">{user?.email || ''}</p>
              </div>
            )}
          </NavLink>

          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={isLoggingOut}
            aria-label={t('auth.signOut')}
            title={t('auth.signOut')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sidebar-muted transition-colors hover:bg-sidebar-surface hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
