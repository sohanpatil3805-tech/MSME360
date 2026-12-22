import { ArrowUpRight, Building2, CheckCircle2, MapPin, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { calculateBusinessProfileCompletion } from '../../api/dashboard';
import { ROUTES } from '../../app/routes';
import type { Business } from '../../types/api';
import { formatEnumLabel } from '../../utils/format';
import { Card, CardBody, CardHeader } from '../ui/Card';
import { StatusBadge } from '../ui/StatusBadge';

interface BusinessOverviewCardProps {
  business: Business;
}

export function BusinessOverviewCard({ business }: BusinessOverviewCardProps) {
  const { t } = useTranslation();
  const completion = calculateBusinessProfileCompletion(business);

  const locationParts = [business.address, business.city, business.state, business.pincode, business.country]
    .map((part) => part?.trim())
    .filter(Boolean);
  const formattedLocation = locationParts.length > 0 ? locationParts.join(', ') : 'Not provided';

  const registrationTone =
    business.gstin || business.has_pan
      ? 'positive'
      : business.registration_type === 'UNREGISTERED'
        ? 'neutral'
        : 'brand';

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink">
              {t('dashboard.panels.businessOverview', { defaultValue: 'Business Overview' })}
            </h3>
            <p className="truncate text-xs text-ink-subtle">
              {business.business_code} · {formatEnumLabel(business.business_type)}
            </p>
          </div>
        </div>
        <Link
          to={ROUTES.BUSINESS_PROFILE}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-brand transition-colors hover:bg-subtle"
        >
          <span>{t('business.manageProfile', { defaultValue: 'Manage profile' })}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>

      <CardBody className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-8">
          <div className="rounded-lg border border-border bg-canvas/60 p-3">
            <p className="text-[11px] font-medium text-ink-subtle">Business &amp; Industry</p>
            <p className="mt-1 truncate text-xs font-semibold text-ink">{business.business_name}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {formatEnumLabel(business.business_type)} · {formatEnumLabel(business.industry)}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-canvas/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1 text-[11px] font-medium text-ink-subtle">
                <ShieldCheck className="h-3.5 w-3.5 text-brand" />
                Registration
              </p>
              <StatusBadge tone={registrationTone}>
                {formatEnumLabel(business.registration_type)}
              </StatusBadge>
            </div>
            <p className="mt-1.5 text-[11px] text-ink-muted">
              GSTIN:{' '}
              <span className="font-mono font-medium text-ink">
                {business.gstin || 'Not provided'}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              PAN:{' '}
              <span className="font-mono font-medium text-ink">
                {business.has_pan && business.pan_masked ? business.pan_masked : 'Not provided'}
              </span>
            </p>
          </div>

          <div className="rounded-lg border border-border bg-canvas/60 p-3">
            <p className="flex items-center gap-1 text-[11px] font-medium text-ink-subtle">
              <MapPin className="h-3.5 w-3.5 text-brand" />
              Location
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink">{formattedLocation}</p>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-border bg-canvas/60 p-3 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand" />
              {t('business.profileCompletion', { defaultValue: 'Profile completion' })}
            </p>
            <span className="text-xs font-bold text-ink tabular-nums">{completion.percent}%</span>
          </div>

          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-subtle"
            role="progressbar"
            aria-valuenow={completion.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Business profile completion"
          >
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-300"
              style={{ width: `${completion.percent}%` }}
            />
          </div>

          <p className="mt-2 text-[11px] text-ink-subtle">
            {completion.missingFields.length === 0
              ? 'All tracked profile fields are complete.'
              : `${completion.completedCount}/${completion.totalCount} fields complete. Missing: ${completion.missingFields
                  .slice(0, 3)
                  .join(', ')}${completion.missingFields.length > 3 ? ` +${completion.missingFields.length - 3} more` : ''}.`}
          </p>
        </div>
      </CardBody>
    </Card>
  );
}
