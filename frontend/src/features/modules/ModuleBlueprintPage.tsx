import { ArrowLeft, Boxes, Compass } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Card, CardBody } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { useI18n } from '../../i18n';
import { PRODUCT_MODULES } from '../../types/modules';

export function ModuleBlueprintPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t } = useI18n();
  const mod = PRODUCT_MODULES.find((item) => item.slug === slug);

  if (!mod) {
    return (
      <EmptyState
        icon={<Compass className="h-5 w-5" />}
        title="Module not found"
        body="Select one of the 20 planned MSME360 modules from the navigation menu."
        action={
          <Link to="/" className="text-sm font-medium text-brand hover:underline">
            {t('modulePage.back')}
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-brand"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {t('modulePage.back')}
      </Link>

      <PageHeader
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">
              #{String(mod.id).padStart(2, '0')} · {t('overview.phaseLabel')} {mod.phase}
            </Badge>
            <Badge tone={mod.status === 'foundation_ready' ? 'ok' : 'neutral'}>
              {mod.status === 'foundation_ready'
                ? t('status.foundationReady')
                : t('status.planned')}
            </Badge>
          </div>
        }
        title={mod.title}
        subtitle={mod.summary}
      />

      <Card>
        <CardBody>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-canvas/70 p-3.5">
              <dt className="text-[11px] font-medium text-ink-subtle">
                {t('modulePage.phaseTarget')}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-ink">
                {t('overview.phaseLabel')} {mod.phase}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-canvas/70 p-3.5">
              <dt className="text-[11px] font-medium text-ink-subtle">
                {t('modulePage.backendBoundary')}
              </dt>
              <dd className="mt-1 font-mono text-xs font-semibold text-ink">{mod.backendApp}</dd>
            </div>
            <div className="rounded-lg border border-border bg-canvas/70 p-3.5 sm:col-span-2">
              <dt className="text-[11px] font-medium text-ink-subtle">
                {t('modulePage.domainEngine')}
              </dt>
              <dd className="mt-1 font-mono text-xs text-ink">{mod.domainEngine}</dd>
            </div>
            <div className="rounded-lg border border-border bg-canvas/70 p-3.5 sm:col-span-2">
              <dt className="text-[11px] font-medium text-ink-subtle">
                {t('modulePage.dependencies')}
              </dt>
              <dd className="mt-2 flex flex-wrap gap-1.5">
                {mod.dependencies.map((dep) => (
                  <Badge key={dep} tone="neutral">
                    {dep}
                  </Badge>
                ))}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-canvas/70 p-3.5 sm:col-span-2">
              <dt className="text-[11px] font-medium text-ink-subtle">
                {t('modulePage.authorizedRoles')}
              </dt>
              <dd className="mt-2 flex flex-wrap gap-1.5">
                {mod.roles.map((r) => (
                  <Badge key={r} tone="brand">
                    {t(`roles.${r === 'MSME_OWNER' ? 'owner' : r === 'LENDER' ? 'lender' : 'admin'}.label`)}
                  </Badge>
                ))}
              </dd>
            </div>
          </dl>
        </CardBody>
      </Card>

      <EmptyState
        icon={<Boxes className="h-5 w-5" />}
        title={t('modulePage.emptyTitle')}
        body={t('modulePage.emptyBody')}
      />
    </div>
  );
}
