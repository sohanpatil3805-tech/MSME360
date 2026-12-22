import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Globe, LogOut, Menu, Settings, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useLanguageControl } from '../../hooks/useLanguageSync';
import { LANGUAGE_OPTIONS } from '../../i18n';
import type { SupportedLanguage } from '../../types/api';
import { BusinessSelector } from './BusinessSelector';
import { Breadcrumbs } from './Breadcrumbs';
import { NotificationDropdown } from './NotificationDropdown';

interface TopBarProps {
  pageTitle: string;
  onOpenMobileMenu: () => void;
  onOpenCreateBusiness: () => void;
}

export function TopBar({
  pageTitle,
  onOpenMobileMenu,
  onOpenCreateBusiness,
}: TopBarProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { currentLanguage, setLanguage } = useLanguageControl();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (isLoggingOut) return;
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isLoggingOut]);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      // Never leave the user stuck if logout throws unexpectedly.
    } finally {
      setIsLoggingOut(false);
      setMenuOpen(false);
      navigate('/login', { replace: true });
    }
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur-sm sm:px-6 print:hidden">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label={t('nav.openMenu')}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border text-ink-muted hover:bg-subtle hover:text-ink lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-ink sm:text-base">{pageTitle}</h1>
          <Breadcrumbs className="hidden sm:flex" />
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="hidden md:block">
          <BusinessSelector onCreateNew={onOpenCreateBusiness} />
        </div>

        <NotificationDropdown />

        <div className="hidden items-center gap-1 rounded-lg border border-border bg-canvas px-2 py-1.5 sm:flex">
          <Globe className="h-3.5 w-3.5 text-ink-subtle" />
          <select
            aria-label={t('settings.languageTitle')}
            value={currentLanguage}
            onChange={(e) => void setLanguage(e.target.value as SupportedLanguage)}
            className="bg-transparent text-xs font-medium text-ink focus:outline-none"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeLabel}
              </option>
            ))}
          </select>
        </div>

        {/* User Account Menu */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-ink hover:bg-subtle"
            aria-expanded={menuOpen}
            aria-label="User account menu"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
              {(user?.first_name?.[0] || user?.email?.[0] || 'U').toUpperCase()}
            </span>
            <span className="hidden max-w-[120px] truncate lg:inline">
              {user?.full_name || user?.email}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-ink-subtle" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-40 mt-2 w-60 rounded-xl border border-border bg-surface py-1.5 shadow-lg">
              <div className="border-b border-border px-4 py-2.5">
                <p className="truncate text-xs font-semibold text-ink">
                  {user?.full_name || user?.email}
                </p>
                <p className="truncate text-[11px] text-ink-subtle">{user?.email}</p>
              </div>

              <div className="p-2 md:hidden">
                <BusinessSelector
                  onCreateNew={() => {
                    setMenuOpen(false);
                    onOpenCreateBusiness();
                  }}
                />
              </div>

              <Link
                to="/settings"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 px-4 py-2 text-xs text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <User className="h-3.5 w-3.5" />
                <span>{t('settings.profileTitle')}</span>
              </Link>
              <Link
                to="/settings"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 px-4 py-2 text-xs text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>{t('nav.settings')}</span>
              </Link>

              <div className="my-1 border-t border-border" />
              <button
                type="button"
                disabled={isLoggingOut}
                aria-busy={isLoggingOut || undefined}
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs font-medium text-danger hover:bg-danger-soft/50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isLoggingOut ? t('auth.signingOut') : t('auth.signOut')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export { TopBar as Header };
