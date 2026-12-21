import { useState, type FormEvent } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useHealthCheck } from '../../hooks/useHealthCheck';
import { useLanguageControl } from '../../hooks/useLanguageSync';
import { LANGUAGE_OPTIONS } from '../../i18n';
import type { SupportedLanguage } from '../../types/api';

export function AccountSettingsPage() {
  const { t } = useTranslation();
  const { user, updateProfile, isDemoMode } = useAuth();
  const { currentLanguage, setLanguage } = useLanguageControl();
  const { state: health, recheck } = useHealthCheck();

  const [firstName, setFirstName] = useState(user?.first_name ?? '');
  const [lastName, setLastName] = useState(user?.last_name ?? '');
  const [phone, setPhone] = useState(user?.phone_number ?? '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      await updateProfile({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: phone.trim() || null,
        preferred_language: currentLanguage,
      });
      setSavedMsg('Profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Unable to update profile'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile Form */}
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-ink">{t('settings.profileTitle')}</h2>
              <p className="text-xs text-ink-subtle">{user?.email}</p>
            </div>
            <StatusBadge tone="brand">{user?.role}</StatusBadge>
          </CardHeader>
          <CardBody>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {error && <ErrorState error={error} />}
              {savedMsg && (
                <div
                  role="status"
                  className="rounded-lg border border-positive/25 bg-positive-soft px-3.5 py-2 text-xs font-medium text-positive"
                >
                  {savedMsg}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="prof-first" label={t('auth.firstName')} required>
                  <input
                    id="prof-first"
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className={INPUT_CLASSES}
                  />
                </FormField>
                <FormField id="prof-last" label={t('auth.lastName')}>
                  <input
                    id="prof-last"
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className={INPUT_CLASSES}
                  />
                </FormField>
              </div>

              <FormField id="prof-phone" label={t('auth.phoneNumber')}>
                <input
                  id="prof-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={INPUT_CLASSES}
                />
              </FormField>

              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={saving}>
                  {t('settings.saveProfile')}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* Language Selector */}
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-ink">{t('settings.languageTitle')}</h2>
              <p className="text-xs text-ink-subtle">
                English, Marathi, and Hindi bundles are separated from business logic and persisted
                via `/api/v1/auth/me/`.
              </p>
            </div>
          </CardHeader>
          <CardBody className="space-y-3">
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = currentLanguage === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => void setLanguage(opt.code as SupportedLanguage)}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? 'border-brand bg-brand-soft/60 text-brand'
                      : 'border-border bg-canvas/50 text-ink hover:bg-subtle'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{opt.nativeLabel}</div>
                    <div className="text-xs text-ink-subtle">{opt.englishLabel}</div>
                  </div>
                  {active && (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </CardBody>
        </Card>
      </div>

      {/* Live API Diagnostics */}
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-ink">{t('settings.apiStatusTitle')}</h2>
            <p className="font-mono text-xs text-ink-subtle">{API_BASE_URL}</p>
          </div>
          <div className="flex items-center gap-2">
            {isDemoMode && <StatusBadge tone="warn">Demo Mode</StatusBadge>}
            <Button variant="secondary" size="sm" onClick={() => void recheck()}>
              <RefreshCw className={`h-3.5 w-3.5 ${health.status === 'checking' ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardBody>
          {health.status === 'error' && <ErrorState error={health.error} />}
          {health.result && (
            <pre className="overflow-x-auto rounded-lg border border-border bg-sidebar p-4 font-mono text-xs text-sidebar-ink">
              {JSON.stringify(health.result.envelope, null, 2)}
            </pre>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
