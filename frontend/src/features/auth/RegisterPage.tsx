import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Activity, Globe } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { isNormalizedApiError, NormalizedApiError } from '../../api/types';
import {
  FormActions,
  FormGroup,
  FormInput,
  FormPasswordInput,
  FormSelect,
} from '../../components/forms';
import { useInsidePublicLayout } from '../../components/layout/PublicLayout';
import { Card, CardBody } from '../../components/ui/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { useAuth } from '../../hooks/useAuth';
import { useLanguageControl } from '../../hooks/useLanguageSync';
import { LANGUAGE_OPTIONS } from '../../i18n';
import {
  createRegisterSchema,
  type RegisterFormValues,
} from '../../lib/validation';
import type { SupportedLanguage } from '../../types/api';

const REGISTER_FIELD_NAMES = new Set<keyof RegisterFormValues>([
  'first_name',
  'last_name',
  'email',
  'phone_number',
  'preferred_language',
  'role',
  'password',
]);

export function RegisterPage() {
  const { t } = useTranslation();
  const insidePublicLayout = useInsidePublicLayout();
  const navigate = useNavigate();
  const { isAuthenticated, register } = useAuth();
  const { currentLanguage, setLanguage } = useLanguageControl();

  const [apiError, setApiError] = useState<NormalizedApiError | null>(null);

  const schema = useMemo(() => {
    void currentLanguage;
    return createRegisterSchema();
  }, [currentLanguage]);
  const {
    register: registerField,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      first_name: '',
      last_name: '',
      email: '',
      phone_number: '',
      preferred_language: currentLanguage,
      role: 'MSME_OWNER',
      password: '',
      confirm_password: '',
    },
  });

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const onSubmit = async (values: RegisterFormValues) => {
    clearErrors();
    setApiError(null);

    try {
      await register({
        email: values.email.trim(),
        password: values.password,
        first_name: values.first_name.trim(),
        last_name: (values.last_name ?? '').trim(),
        phone_number: (values.phone_number ?? '').trim() || null,
        preferred_language: values.preferred_language,
        role: values.role,
      });
      void setLanguage(values.preferred_language);
      navigate('/', { replace: true });
    } catch (err) {
      const normalized = isNormalizedApiError(err)
        ? err
        : new NormalizedApiError({
            message: err instanceof Error ? err.message : 'Registration failed.',
            code: 'REGISTER_ERROR',
          });

      const fieldErrors = normalized.getFieldErrors();
      const entries = Object.entries(fieldErrors);
      let mappedCount = 0;
      let hasUnmappedError = false;

      for (const [field, message] of entries) {
        if (REGISTER_FIELD_NAMES.has(field as keyof RegisterFormValues)) {
          setError(
            field as keyof RegisterFormValues,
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

  const card = (
    <div className="mx-auto w-full max-w-lg">
      <Card>
          <CardBody className="space-y-5 p-6 sm:p-7">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink">
                {t('auth.registerTitle')}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {t('auth.registerSubtitle')}
              </p>
            </div>

            {apiError && <ErrorBanner error={apiError} />}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              <FormGroup cols={2}>
                <FormInput
                  id="reg-first-name"
                  autoComplete="given-name"
                  label={t('auth.firstName')}
                  required
                  error={errors.first_name?.message}
                  {...registerField('first_name')}
                />

                <FormInput
                  id="reg-last-name"
                  autoComplete="family-name"
                  label={t('auth.lastName')}
                  error={errors.last_name?.message}
                  {...registerField('last_name')}
                />
              </FormGroup>

              <FormInput
                id="reg-email"
                type="email"
                autoComplete="email"
                label={t('auth.email')}
                required
                placeholder="founder@business.in"
                error={errors.email?.message}
                {...registerField('email')}
              />

              <FormGroup cols={3}>
                <FormInput
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  label={t('auth.phoneNumber')}
                  placeholder="+919800000000"
                  error={errors.phone_number?.message}
                  {...registerField('phone_number')}
                />

                <FormSelect
                  id="reg-language"
                  label={t('auth.preferredLanguage')}
                  options={LANGUAGE_OPTIONS.map((opt) => ({
                    value: opt.code,
                    label: opt.nativeLabel,
                  }))}
                  {...registerField('preferred_language')}
                />

                <FormSelect
                  id="reg-role"
                  label={t('auth.accountRole')}
                  options={[
                    { value: 'MSME_OWNER', label: t('auth.roleOwner') },
                    { value: 'LENDER', label: t('auth.roleLender') },
                  ]}
                  {...registerField('role')}
                />
              </FormGroup>

              <FormGroup cols={2}>
                <FormPasswordInput
                  id="reg-password"
                  autoComplete="new-password"
                  label={t('auth.password')}
                  required
                  showLabelText={false}
                  error={errors.password?.message}
                  {...registerField('password')}
                />

                <FormPasswordInput
                  id="reg-confirm-password"
                  autoComplete="new-password"
                  label={t('auth.confirmPassword')}
                  required
                  showLabelText={false}
                  error={errors.confirm_password?.message}
                  {...registerField('confirm_password')}
                />
              </FormGroup>

              <FormActions
                align="full"
                submitLabel={t('auth.createAccount')}
                submittingLabel={t('auth.creatingAccount')}
                isSubmitting={isSubmitting}
                className="pt-0"
              />
            </form>

            <p className="text-center text-xs text-ink-muted">
              {t('auth.haveAccount')}{' '}
              <Link to="/login" className="font-semibold text-brand hover:underline">
                {t('auth.signIn')}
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
      <div className="mx-auto flex w-full max-w-lg items-center justify-between">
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
            onChange={(e) => {
              const lang = e.target.value as SupportedLanguage;
              setValue('preferred_language', lang);
              void setLanguage(lang);
            }}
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
