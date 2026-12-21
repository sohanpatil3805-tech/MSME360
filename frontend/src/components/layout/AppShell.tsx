import { useState } from 'react';
import {
  Globe,
  Layers,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useRolePreview } from '../../app/RoleContext';
import { useHealthCheck } from '../../hooks/useHealthCheck';
import { LANGUAGE_OPTIONS, type SupportedLanguage, useI18n } from '../../i18n';
import { cn } from '../../lib/cn';
import { PRODUCT_MODULES } from '../../types/modules';
import { USER_ROLES, type UserRole } from '../../types/roles';
import { Badge } from '../ui/Badge';
import { StatusDot } from '../ui/StatusDot';

export function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { t, language, setLanguage } = useI18n();
  const { role, setRole } = useRolePreview();
  const { state: health, recheck } = useHealthCheck();

  const roleModules = PRODUCT_MODULES.filter((mod) => mod.roles.includes(role));

  const healthMeta =
    health.status === 'ok'
      ? { tone: 'ok' as const, label: t('status.connected') }
      : health.status === 'degraded'
        ? { tone: 'warn' as const, label: t('status.degraded') }
        : health.status === 'checking'
          ? { tone: 'neutral' as const, label: t('status.checking') }
          : { tone: 'danger' as const, label: t('status.unreachable') };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
        <NavLink
          to="/"
          onClick={() => setMobileNavOpen(false)}
          className="flex items-center gap-2.5"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-ink">{t('app.name')}</div>
            <div className="truncate text-[11px] text-ink-subtle">{t('app.phaseBadge')}</div>
          </div>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label={t('nav.closeMenu')}
          className="rounded-lg p-1.5 text-ink-subtle hover:bg-subtle hover:text-ink lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-1">
          <NavLink
            to="/"
            end
            onClick={() => setMobileNavOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand-soft text-brand'
                  : 'text-ink-muted hover:bg-subtle hover:text-ink',
              )
            }
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span className="truncate">{t('nav.overview')}</span>
          </NavLink>

          <NavLink
            to="/settings"
            onClick={() => setMobileNavOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand-soft text-brand'
                  : 'text-ink-muted hover:bg-subtle hover:text-ink',
              )
            }
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="truncate">{t('nav.settings')}</span>
          </NavLink>
        </div>

        <div className="mt-6">
          <div className="mb-2 flex items-center gap-2 px-3 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
            <Layers className="h-3.5 w-3.5" />
            <span>{t('nav.modulesHeading')}</span>
            <span className="ml-auto rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
              {roleModules.length}
            </span>
          </div>
          <div className="space-y-0.5">
            {roleModules.map((mod) => (
              <NavLink
                key={mod.slug}
                to={`/modules/${mod.slug}`}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-9 items-center justify-between gap-2 rounded-lg px-3 text-xs transition-colors',
                    isActive
                      ? 'bg-brand-soft font-medium text-brand'
                      : 'text-ink-muted hover:bg-subtle hover:text-ink',
                  )
                }
              >
                <span className="truncate">{mod.title}</span>
                <span
                  className={cn(
                    'shrink-0 font-mono text-[10px]',
                    mod.status === 'foundation_ready' ? 'text-ok' : 'text-ink-subtle',
                  )}
                >
                  P{mod.phase}
                </span>
              </NavLink>
            ))}
          </div>
        </div>
      </nav>

      {/* Role preview footer */}
      <div className="shrink-0 border-t border-border p-3">
        <label
          htmlFor="sidebar-role-preview"
          className="mb-1.5 block text-[11px] font-medium text-ink-subtle"
        >
          {t('nav.rolePreviewLabel')}
        </label>
        <select
          id="sidebar-role-preview"
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
          className="min-h-10 w-full rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-ink focus:border-brand focus:outline-none"
        >
          {USER_ROLES.map((item) => (
            <option key={item.id} value={item.id}>
              {t(item.labelKey)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop persistent sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-border lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile / tablet slide-over drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-ink/30 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r border-border shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content shell */}
      <div className="flex min-h-screen flex-col lg:pl-72">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label={t('nav.openMenu')}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border text-ink-muted hover:bg-subtle hover:text-ink lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden min-w-0 sm:block">
              <p className="truncate text-xs font-medium text-ink-subtle">{t('app.tagline')}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => void recheck()}
              title={t('overview.recheck')}
              className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border bg-canvas px-3 text-xs font-medium text-ink transition-colors hover:bg-subtle"
            >
              <StatusDot tone={healthMeta.tone} pulse={health.status === 'checking'} />
              <span className="hidden sm:inline">{healthMeta.label}</span>
            </button>

            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2 py-1">
              <Globe className="h-3.5 w-3.5 text-ink-subtle" />
              <select
                aria-label={t('settings.languageTitle')}
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="bg-transparent text-xs font-medium text-ink focus:outline-none"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            <Badge tone="brand" className="hidden md:inline-flex">
              {t(`roles.${role === 'MSME_OWNER' ? 'owner' : role === 'LENDER' ? 'lender' : 'admin'}.label`)}
            </Badge>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet context={{ health, recheck }} />
        </main>
      </div>
    </div>
  );
}
