import { Check, RefreshCw } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { API_BASE_URL } from '../../api/client';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import type { HealthState } from '../../hooks/useHealthCheck';
import { LANGUAGE_OPTIONS, useI18n } from '../../i18n';

interface ShellContext {
  health: HealthState;
  recheck: () => Promise<void>;
}

const RBAC_MATRIX = [
  { capability: 'Manage own business profile & uploads', owner: 'Full', lender: 'None', admin: 'Policy only' },
  { capability: 'Grant / revoke lender consent', owner: 'Full', lender: 'None', admin: 'Audit view' },
  { capability: 'View consented Credit Passport & evidence', owner: 'Own', lender: 'Read-only', admin: 'Break-glass' },
  { capability: 'Write lender investigation notes', owner: 'Hidden', lender: 'Own org', admin: 'None' },
  { capability: 'Run digital twin & what-if simulations', owner: 'Own', lender: 'None', admin: 'None' },
  { capability: 'Manage users, roles & audit logs', owner: 'None', lender: 'None', admin: 'Full' },
];

export function SystemSettingsPage() {
  const { t, language, setLanguage } = useI18n();
  const { health, recheck } = useOutletContext<ShellContext>();

  return (
    <div className="space-y-6">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      {/* Language Selector */}
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-ink">{t('settings.languageTitle')}</h2>
            <p className="mt-0.5 text-xs text-ink-subtle">{t('settings.languageSubtitle')}</p>
          </div>
        </CardHeader>
        <CardBody>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  className={`flex min-h-16 items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? 'border-brand bg-brand-soft/60 text-brand'
                      : 'border-border bg-canvas/50 text-ink hover:bg-subtle'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{opt.nativeLabel}</div>
                    <div className="text-xs text-ink-subtle">
                      {opt.englishLabel} · <span className="font-mono uppercase">{opt.code}</span>
                    </div>
                  </div>
                  {active && (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      {/* Live API Diagnostics */}
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-ink">{t('settings.diagnosticsTitle')}</h2>
            <p className="mt-0.5 text-xs text-ink-subtle">{t('settings.diagnosticsSubtitle')}</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void recheck()}>
            <RefreshCw className={`h-3.5 w-3.5 ${health.status === 'checking' ? 'animate-spin' : ''}`} />
            {t('overview.recheck')}
          </Button>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="rounded-lg border border-border bg-canvas px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-ink-subtle">{t('settings.baseUrl')}</div>
            <div className="mt-1 font-mono text-xs text-ink">{API_BASE_URL}</div>
          </div>

          {health.status === 'error' && <ErrorBanner error={health.error} />}

          {health.result && (
            <pre className="overflow-x-auto rounded-lg border border-border bg-ink p-4 font-mono text-xs leading-relaxed text-slate-100">
              {JSON.stringify(health.result.envelope, null, 2)}
            </pre>
          )}
        </CardBody>
      </Card>

      {/* RBAC Matrix */}
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-ink">{t('settings.rbacTitle')}</h2>
            <p className="mt-0.5 text-xs text-ink-subtle">{t('settings.rbacSubtitle')}</p>
          </div>
        </CardHeader>
        <CardBody className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-border text-ink-subtle">
                <th className="py-2.5 pr-4 font-semibold">{t('settings.table.capability')}</th>
                <th className="py-2.5 px-3 font-semibold">{t('settings.table.owner')}</th>
                <th className="py-2.5 px-3 font-semibold">{t('settings.table.lender')}</th>
                <th className="py-2.5 pl-3 font-semibold">{t('settings.table.admin')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {RBAC_MATRIX.map((row) => (
                <tr key={row.capability}>
                  <td className="py-3 pr-4 font-medium text-ink">{row.capability}</td>
                  <td className="py-3 px-3">
                    <Badge tone={row.owner === 'None' || row.owner === 'Hidden' ? 'neutral' : 'ok'}>
                      {row.owner}
                    </Badge>
                  </td>
                  <td className="py-3 px-3">
                    <Badge tone={row.lender === 'None' ? 'neutral' : 'brand'}>{row.lender}</Badge>
                  </td>
                  <td className="py-3 pl-3">
                    <Badge tone={row.admin === 'None' ? 'neutral' : 'warn'}>{row.admin}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
}
