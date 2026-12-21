import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Database,
  FileCheck2,
  Lock,
  RefreshCw,
  Scale,
  Server,
  ShieldAlert,
} from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import { useRolePreview } from '../../app/RoleContext';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusDot } from '../../components/ui/StatusDot';
import type { HealthState } from '../../hooks/useHealthCheck';
import { useI18n } from '../../i18n';
import { formatTimestamp } from '../../lib/format';
import { PRODUCT_MODULES } from '../../types/modules';

interface ShellContext {
  health: HealthState;
  recheck: () => Promise<void>;
}

const PHASES = [1, 2, 3, 4, 5, 6, 7, 8];

export function FoundationOverviewPage() {
  const { t, language } = useI18n();
  const { role } = useRolePreview();
  const { health, recheck } = useOutletContext<ShellContext>();
  const [selectedPhase, setSelectedPhase] = useState<number | 'all'>('all');

  const filteredModules = PRODUCT_MODULES.filter((mod) => {
    const matchesRole = mod.roles.includes(role);
    const matchesPhase = selectedPhase === 'all' || mod.phase === selectedPhase;
    return matchesRole && matchesPhase;
  });

  const guardrails = [
    {
      icon: Scale,
      title: t('overview.principles.decimalTitle'),
      body: t('overview.principles.decimalBody'),
    },
    {
      icon: Lock,
      title: t('overview.principles.isolationTitle'),
      body: t('overview.principles.isolationBody'),
    },
    {
      icon: FileCheck2,
      title: t('overview.principles.auditTitle'),
      body: t('overview.principles.auditBody'),
    },
    {
      icon: ShieldAlert,
      title: t('overview.principles.honestTitle'),
      body: t('overview.principles.honestBody'),
    },
  ];

  const probe = health.result;

  return (
    <div className="space-y-6">
      <PageHeader
        badge={<Badge tone="brand">{t('app.phaseBadge')}</Badge>}
        title={t('overview.title')}
        subtitle={t('overview.subtitle')}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void recheck()}
            disabled={health.status === 'checking'}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${health.status === 'checking' ? 'animate-spin' : ''}`} />
            {t('overview.recheck')}
          </Button>
        }
      />

      {/* Live Backend Health Probe */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">{t('overview.healthCardTitle')}</h2>
              <p className="text-xs text-ink-subtle">{t('overview.healthCardSubtitle')}</p>
            </div>
          </div>

          <Badge
            tone={
              health.status === 'ok'
                ? 'ok'
                : health.status === 'degraded'
                  ? 'warn'
                  : health.status === 'error'
                    ? 'danger'
                    : 'neutral'
            }
          >
            <StatusDot
              tone={
                health.status === 'ok'
                  ? 'ok'
                  : health.status === 'degraded'
                    ? 'warn'
                    : health.status === 'error'
                      ? 'danger'
                      : 'neutral'
              }
              pulse={health.status === 'checking'}
            />
            {health.status === 'ok'
              ? t('status.connected')
              : health.status === 'degraded'
                ? t('status.degraded')
                : health.status === 'error'
                  ? t('status.unreachable')
                  : t('status.checking')}
          </Badge>
        </CardHeader>

        <CardBody>
          {health.status === 'error' && <ErrorBanner error={health.error} />}

          {probe && (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                <dt className="text-[11px] font-medium text-ink-subtle">
                  {t('overview.fields.service')}
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-ink">
                  {probe.envelope.data.service}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                <dt className="text-[11px] font-medium text-ink-subtle">
                  {t('overview.fields.apiVersion')}
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-ink">
                  {probe.envelope.data.api_version} ({probe.envelope.data.environment})
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                <dt className="flex items-center gap-1 text-[11px] font-medium text-ink-subtle">
                  <Database className="h-3 w-3" />
                  {t('overview.fields.database')}
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-ink">
                  {probe.envelope.data.database.engine} · {probe.envelope.data.database.status}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                <dt className="flex items-center gap-1 text-[11px] font-medium text-ink-subtle">
                  <Activity className="h-3 w-3" />
                  {t('overview.fields.latency')}
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-ink">
                  {probe.latencyMs} ms
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5 sm:col-span-2">
                <dt className="text-[11px] font-medium text-ink-subtle">
                  {t('overview.fields.requestId')}
                </dt>
                <dd className="mt-1 truncate font-mono text-xs text-ink-muted">
                  {probe.envelope.meta.request_id || '—'}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                <dt className="text-[11px] font-medium text-ink-subtle">
                  {t('overview.fields.languages')}
                </dt>
                <dd className="mt-1 font-mono text-xs text-ink-muted uppercase">
                  {probe.envelope.data.supported_languages.join(' · ')}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                <dt className="text-[11px] font-medium text-ink-subtle">
                  {t('overview.fields.checkedAt')}
                </dt>
                <dd className="mt-1 text-xs text-ink-muted">
                  {formatTimestamp(probe.envelope.meta.timestamp, language)}
                </dd>
              </div>
            </dl>
          )}

          {!probe && health.status === 'checking' && (
            <div className="h-24 animate-pulse rounded-lg bg-subtle" />
          )}
        </CardBody>
      </Card>

      {/* Active Engineering Guardrails */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-ink">{t('overview.principlesTitle')}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {guardrails.map(({ icon: Icon, title, body }) => (
            <Card key={title} className="p-4">
              <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-subtle text-brand">
                <Icon className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-ink">{title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{body}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* 20-Module Architecture Registry */}
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-ink">{t('overview.modulesTitle')}</h2>
            <p className="mt-0.5 text-xs text-ink-subtle">{t('overview.modulesSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedPhase('all')}
              className={`min-h-8 rounded-full px-3 text-xs font-medium transition-colors ${
                selectedPhase === 'all'
                  ? 'bg-brand text-white'
                  : 'border border-border bg-canvas text-ink-muted hover:bg-subtle'
              }`}
            >
              {t('overview.allPhases')}
            </button>
            {PHASES.map((phase) => (
              <button
                key={phase}
                type="button"
                onClick={() => setSelectedPhase(phase)}
                className={`min-h-8 rounded-full px-2.5 text-xs font-medium transition-colors ${
                  selectedPhase === phase
                    ? 'bg-brand text-white'
                    : 'border border-border bg-canvas text-ink-muted hover:bg-subtle'
                }`}
              >
                P{phase}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardBody>
          {filteredModules.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-muted">{t('overview.noModulesMatch')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredModules.map((mod) => (
                <Link
                  key={mod.slug}
                  to={`/modules/${mod.slug}`}
                  className="group flex flex-col rounded-lg border border-border bg-canvas/50 p-4 transition-colors hover:border-brand/40 hover:bg-surface"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-ink-subtle">
                      #{String(mod.id).padStart(2, '0')} · {t('overview.phaseLabel')} {mod.phase}
                    </span>
                    <Badge tone={mod.status === 'foundation_ready' ? 'ok' : 'neutral'}>
                      {mod.status === 'foundation_ready'
                        ? t('status.foundationReady')
                        : t('status.planned')}
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-ink group-hover:text-brand">
                    {mod.title}
                  </h3>
                  <p className="mt-1 flex-1 text-xs leading-relaxed text-ink-muted">{mod.summary}</p>
                  <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-2.5 text-[11px] text-ink-subtle">
                    <span className="truncate font-mono">{mod.backendApp}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
                  </div>
                </Link>
              ))}
            </div>
          )}

          <p className="mt-4 border-t border-border pt-3 text-xs text-ink-subtle">
            {t('overview.emptyChartNote')}
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
