import { useState, type FormEvent } from 'react';
import { Activity, Eye, EyeOff, FlaskConical, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { NormalizedApiError } from '../../api/types';
import { useInsidePublicLayout } from '../../components/layout/PublicLayout';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { useAuth } from '../../hooks/useAuth';
import { useLanguageControl } from '../../hooks/useLanguageSync';
import { LANGUAGE_OPTIONS } from '../../i18n';
import type { SupportedLanguage } from '../../types/api';

export function LoginPage() {
  const { t } = useTranslation();
  const insidePublicLayout = useInsidePublicLayout();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isAuthenticated,
    login,
    demoModeAvailable,
    enterDemoMode,
    sessionExpiredMessage,
    clearSessionMessage,
  } = useAuth();
  const { currentLanguage, setLanguage } = useLanguageControl();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [apiError, setApiError] = useState<Error | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearSessionMessage();
    setApiError(null);

    const errors: { email?: string; password?: string } = {};
    if (!email.trim() || !email.includes('@')) {
      errors.email = t('auth.validation.emailRequired');
    }
    if (!password) {
      errors.password = t('auth.validation.passwordRequired');
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setApiError(err instanceof Error ? err : new NormalizedApiError({ message: 'Login failed', code: 'LOGIN_ERROR' }));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEnterDemo = () => {
    enterDemoMode();
    navigate('/', { replace: true });
  };

  const card = (
    <div className="mx-auto w-full max-w-md">
      <Card>
          <CardBody className="space-y-5 p-6 sm:p-7">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink">
                {t('auth.signInTitle')}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {t('auth.signInSubtitle')}
              </p>
            </div>

            {sessionExpiredMessage && (
              <div
                role="status"
                className="rounded-lg border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-xs font-medium text-warn"
              >
                {sessionExpiredMessage}
              </div>
            )}

            {apiError && <ErrorState error={apiError} />}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <FormField
                id="login-email"
                label={t('auth.email')}
                required
                error={fieldErrors.email}
              >
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={INPUT_CLASSES}
                  placeholder="owner@company.in"
                />
              </FormField>

              <FormField
                id="login-password"
                label={t('auth.password')}
                required
                error={fieldErrors.password}
              >
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${INPUT_CLASSES} pr-16`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                    className="absolute inset-y-0 right-2 inline-flex items-center gap-1 px-2 text-xs font-medium text-ink-subtle hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{showPassword ? t('auth.hidePassword') : t('auth.showPassword')}</span>
                  </button>
                </div>
              </FormField>

              <Button
                type="submit"
                variant="primary"
                disabled={isSubmitting}
                className="w-full"
              >
                {isSubmitting ? t('auth.signingIn') : t('auth.signIn')}
              </Button>
            </form>

            {demoModeAvailable && (
              <div className="border-t border-border pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleEnterDemo}
                  className="w-full"
                >
                  <FlaskConical className="h-4 w-4 text-warn" />
                  {t('auth.enterDemo')}
                </Button>
              </div>
            )}

            <p className="text-center text-xs text-ink-muted">
              {t('auth.noAccount')}{' '}
              <Link to="/register" className="font-semibold text-brand hover:underline">
                {t('auth.createAccount')}
              </Link>
            </p>
          </CardBody>
        </Card>
    </div>
  );

  if (insidePublicLayout) {
    return card;
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-canvas px-4 py-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-ink">{t('app.name')}</div>
            <div className="text-[11px] text-ink-subtle">{t('app.tagline')}</div>
          </div>
        </div>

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
      </div>

      <div className="my-8">{card}</div>

      <p className="text-center text-[11px] text-ink-subtle">
        MSME360 · Modular Financial Intelligence Platform
      </p>
    </div>
  );
}
