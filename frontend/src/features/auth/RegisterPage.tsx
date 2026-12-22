import { useState, type FormEvent } from 'react';
import { Activity, Eye, EyeOff, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router-dom';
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

interface RegisterErrors {
  first_name?: string;
  email?: string;
  password?: string;
  confirm_password?: string;
}

export function RegisterPage() {
  const { t } = useTranslation();
  const insidePublicLayout = useInsidePublicLayout();
  const navigate = useNavigate();
  const { isAuthenticated, register } = useAuth();
  const { currentLanguage, setLanguage } = useLanguageControl();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(currentLanguage);
  const [role, setRole] = useState<'MSME_OWNER' | 'LENDER'>('MSME_OWNER');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<RegisterErrors>({});
  const [apiError, setApiError] = useState<Error | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setApiError(null);

    const errors: RegisterErrors = {};
    if (!firstName.trim()) {
      errors.first_name = t('auth.validation.firstNameRequired');
    }
    if (!email.trim() || !email.includes('@')) {
      errors.email = t('auth.validation.emailRequired');
    }
    if (password.length < 10) {
      errors.password = t('auth.validation.passwordMin');
    }
    if (password !== confirmPassword) {
      errors.confirm_password = t('auth.validation.passwordMismatch');
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      await register({
        email: email.trim(),
        password,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: phoneNumber.trim() || null,
        preferred_language: preferredLanguage,
        role,
      });
      void setLanguage(preferredLanguage);
      navigate('/', { replace: true });
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err
          : new NormalizedApiError({ message: 'Registration failed', code: 'REGISTER_ERROR' }),
      );
    } finally {
      setIsSubmitting(false);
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

            {apiError && <ErrorState error={apiError} />}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  id="reg-first-name"
                  label={t('auth.firstName')}
                  required
                  error={fieldErrors.first_name}
                >
                  <input
                    id="reg-first-name"
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className={INPUT_CLASSES}
                  />
                </FormField>

                <FormField id="reg-last-name" label={t('auth.lastName')}>
                  <input
                    id="reg-last-name"
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className={INPUT_CLASSES}
                  />
                </FormField>
              </div>

              <FormField id="reg-email" label={t('auth.email')} required error={fieldErrors.email}>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={INPUT_CLASSES}
                  placeholder="founder@business.in"
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField id="reg-phone" label={t('auth.phoneNumber')}>
                  <input
                    id="reg-phone"
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    className={INPUT_CLASSES}
                    placeholder="+919800000000"
                  />
                </FormField>

                <FormField id="reg-language" label={t('auth.preferredLanguage')}>
                  <select
                    id="reg-language"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
                    className={INPUT_CLASSES}
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.nativeLabel}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField id="reg-role" label={t('auth.accountRole')}>
                  <select
                    id="reg-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'MSME_OWNER' | 'LENDER')}
                    className={INPUT_CLASSES}
                  >
                    <option value="MSME_OWNER">{t('auth.roleOwner')}</option>
                    <option value="LENDER">{t('auth.roleLender')}</option>
                  </select>
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  id="reg-password"
                  label={t('auth.password')}
                  required
                  error={fieldErrors.password}
                >
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={`${INPUT_CLASSES} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      className="absolute inset-y-0 right-2 inline-flex items-center text-ink-subtle hover:text-ink"
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </FormField>

                <FormField
                  id="reg-confirm-password"
                  label={t('auth.confirmPassword')}
                  required
                  error={fieldErrors.confirm_password}
                >
                  <input
                    id="reg-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={INPUT_CLASSES}
                  />
                </FormField>
              </div>

              <Button type="submit" variant="primary" disabled={isSubmitting} className="w-full">
                {isSubmitting ? t('auth.creatingAccount') : t('auth.createAccount')}
              </Button>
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
              setPreferredLanguage(lang);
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
