import { Building2, ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../app/routes';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

/**
 * Phase 4 routing placeholder for /onboarding.
 * Dedicated multi-step business onboarding flows belong to subsequent phases.
 */
export function OnboardingPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <PageHeader
        badge={<StatusBadge tone="neutral">Route Placeholder · Phase 4</StatusBadge>}
        title={t('nav.onboarding', { defaultValue: 'Business Onboarding' })}
        subtitle="Structured onboarding workspace reserved for guided MSME registration, entity verification, and initial data setup."
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">Onboarding Shell Ready</h2>
              <p className="text-xs text-ink-subtle">
                Route: <span className="font-mono">{ROUTES.ONBOARDING}</span>
              </p>
            </div>
          </div>
        </CardHeader>
        <CardBody className="space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            This route is registered in the centralized MSME360 router and application shell.
            Guided onboarding steps and business setup forms will be integrated in subsequent
            phases.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link to={ROUTES.BUSINESS_PROFILE}>
              <Button variant="primary">
                <span>{t('nav.businessProfile')}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to={ROUTES.DASHBOARD}>
              <Button variant="secondary">{t('nav.dashboard')}</Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
