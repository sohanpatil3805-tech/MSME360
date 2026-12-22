import { createContext, useContext, type ReactNode } from 'react';
import { Activity, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet } from 'react-router-dom';
import { ROUTES } from '../../app/routes';
import { useLanguageControl } from '../../hooks/useLanguageSync';
import { LANGUAGE_OPTIONS } from '../../i18n';
import type { SupportedLanguage } from '../../types/api';

const PublicLayoutContext = createContext(false);

export function useInsidePublicLayout(): boolean {
  return useContext(PublicLayoutContext);
}

interface PublicLayoutProps {
  children?: ReactNode;
}

/**
 * Dedicated shell for public routes (/login, /register, public landing/error views).
 */
export function PublicLayout({ children }: PublicLayoutProps) {
  const { t } = useTranslation();
  const { currentLanguage, setLanguage } = useLanguageControl();

  return (
    <PublicLayoutContext.Provider value={true}>
      <div className="flex min-h-screen flex-col justify-between bg-canvas px-4 py-8 text-ink sm:px-6">
        <header className="mx-auto flex w-full max-w-lg items-center justify-between">
          <Link to={ROUTES.HOME} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar text-white">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-ink">{t('app.name')}</div>
              <div className="text-[11px] text-ink-subtle">{t('app.tagline')}</div>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5">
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
        </header>

        <main className="mx-auto my-8 w-full max-w-lg flex-1">
          {children ?? <Outlet />}
        </main>

        <footer className="mx-auto w-full max-w-lg text-center text-[11px] text-ink-subtle">
          {t('app.name')} · {t('app.tagline')}
        </footer>
      </div>
    </PublicLayoutContext.Provider>
  );
}
