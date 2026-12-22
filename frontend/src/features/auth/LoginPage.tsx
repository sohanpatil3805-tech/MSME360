import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Activity, FlaskConical, Globe } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { isNormalizedApiError, NormalizedApiError } from '../../api/types';
import {
  FormActions,
  FormInput,
  FormPasswordInput,
} from '../../components/forms';
import { useInsidePublicLayout } from '../../components/layout/PublicLayout';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { useAuth } from '../../hooks/useAuth';
import { useLanguageControl } from '../../hooks/useLanguageSync';
import { LANGUAGE_OPTIONS } from '../../i18n';
import { createLoginSchema, type LoginFormValues } from '../../lib/validation';
import { resolveSafeRedirect } from '../../utils/authRedirect';
import type { SupportedLanguage } from '../../types/api';

const LOGIN_FIELD_NAMES = new Set<keyof LoginFormValues>(['email', 'password']);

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

  const [apiError, setApiError] = useState<NormalizedApiError | null>(null);

  const schema = useMemo(() => {
    void currentLanguage;
    return createLoginSchema();
  }, [currentLanguage]);
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const redirectTo = resolveSafeRedirect(location.state);

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = async (values: LoginFormValues) => {
    clearSessionMessage();
    clearErrors();
    setApiError(null);

    try {
      await login({ email: values.email.trim(), password: values.password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const normalized = isNormalizedApiError(err)
        ? err
        : new NormalizedApiError({
            message: err instanceof Error ? err.message : 'Login failed.',
            code: 'LOGIN_ERROR',
          });

      const fieldErrors = normalized.getFieldErrors();
      const entries = Object.entries(fieldErrors);
      let mappedCount = 0;
      let hasUnmappedError = false;

      for (const [field, message] of entries) {
        if (LOGIN_FIELD_NAMES.has(field as keyof LoginFormValues)) {
          setError(
            field as keyof LoginFormValues,
            { type: 'server', message },
            { shouldFocus: mappedCount === 0 },
          );
          mappedCount += 1;
        } else {
          hasUnmappedError = true;
        }
      }

      if (mappedCount === 0 || hasUnmappedError || normalized.code !== 'VALIDATION_ERROR') {
        setApiError(normalized);
      }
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

            {apiError && <ErrorBanner error={apiError} />}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              <FormInput
                id="login-email"
                type="email"
                autoComplete="email"
                label={t('auth.email')}
                required
                placeholder="owner@company.in"
                error={errors.email?.message}
                {...register('email')}
              />

              <FormPasswordInput
                id="login-password"
                autoComplete="current-password"
                label={t('auth.password')}
                required
                error={errors.password?.message}
                {...register('password')}
              />

              <FormActions
                align="full"
                submitLabel={t('auth.signIn')}
                submittingLabel={t('auth.signingIn')}
                isSubmitting={isSubmitting}
                className="pt-0"
              />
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
