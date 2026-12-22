import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Building2, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { isNormalizedApiError, NormalizedApiError } from '../../api/types';
import { ROUTES } from '../../app/routes';
import {
  FormActions,
  FormDatePicker,
  FormGroup,
  FormInput,
  FormSection,
  FormSelect,
  FormTextarea,
} from '../../components/forms';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useBusiness } from '../../hooks/useBusiness';
import { useBusinessMutations } from '../../hooks/useQueries';
import {
  createBusinessOnboardingSchema,
  type BusinessOnboardingFormValues,
} from '../../lib/validation';
import {
  BUSINESS_TYPES,
  EMPLOYEE_COUNT_RANGES,
  INDUSTRY_SECTORS,
  REGISTRATION_TYPES,
  TURNOVER_RANGES,
  type BusinessWritePayload,
} from '../../types/api';
import { formatEnumLabel } from '../../utils/format';

const ONBOARDING_FIELD_NAMES = new Set<keyof BusinessOnboardingFormValues>([
  'business_name',
  'business_type',
  'industry',
  'registration_type',
  'gstin',
  'establishment_date',
  'address',
  'city',
  'state',
  'pincode',
  'country',
  'annual_turnover_range',
  'employee_count_range',
  'preferred_currency',
]);

/**
 * Phase 10 basic MSME business onboarding workflow at /onboarding.
 * Deliberately excludes sensitive identifiers (PAN, Aadhaar, bank credentials).
 */
export function OnboardingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { businesses, refreshBusinesses, selectBusiness } = useBusiness();
  const { createBusiness } = useBusinessMutations(null);

  const [apiError, setApiError] = useState<NormalizedApiError | null>(null);
  const schema = useMemo(() => createBusinessOnboardingSchema(), []);

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<BusinessOnboardingFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      business_name: '',
      business_type: 'SOLE_PROPRIETORSHIP',
      industry: 'OTHER',
      registration_type: 'UNREGISTERED',
      gstin: '',
      establishment_date: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      country: 'India',
      annual_turnover_range: 'UNDISCLOSED',
      employee_count_range: 'UNDISCLOSED',
      preferred_currency: 'INR',
    },
  });

  if (user?.role === 'LENDER') {
    return (
      <div className="space-y-6">
        <PageHeader
          badge={<StatusBadge tone="neutral">Lender Account</StatusBadge>}
          title={t('nav.onboarding', { defaultValue: 'Business Onboarding' })}
          subtitle="Lender accounts can inspect authorized MSME assessments but cannot register new MSME business profiles."
        />
        <Card>
          <CardBody className="space-y-4 p-6">
            <p className="text-xs leading-relaxed text-ink-muted">
              Ask the MSME business owner to grant explicit access to their profile to review it in
              your workspace.
            </p>
            <Link to={ROUTES.DASHBOARD}>
              <Button variant="secondary">{t('nav.dashboard')}</Button>
            </Link>
          </CardBody>
        </Card>
      </div>
    );
  }

  const onSubmit = async (values: BusinessOnboardingFormValues) => {
    clearErrors();
    setApiError(null);

    const payload: BusinessWritePayload = {
      business_name: values.business_name.trim(),
      business_type: values.business_type,
      industry: values.industry,
      registration_type: values.registration_type,
      gstin: values.gstin.trim() ? values.gstin.trim().toUpperCase() : null,
      establishment_date: values.establishment_date.trim() || null,
      address: (values.address ?? '').trim(),
      city: (values.city ?? '').trim(),
      state: (values.state ?? '').trim(),
      pincode: (values.pincode ?? '').trim(),
      country: values.country.trim(),
      annual_turnover_range: values.annual_turnover_range,
      employee_count_range: values.employee_count_range,
      preferred_currency: values.preferred_currency.trim().toUpperCase(),
    };

    try {
      const created = await createBusiness.mutateAsync(payload);
      await refreshBusinesses();
      selectBusiness(created.id);
      navigate(ROUTES.DASHBOARD, { replace: true });
    } catch (err) {
      const normalized = isNormalizedApiError(err)
        ? err
        : new NormalizedApiError({
            message: err instanceof Error ? err.message : 'Unable to create business profile.',
            code: 'BUSINESS_CREATE_ERROR',
          });

      const fieldErrors = normalized.getFieldErrors();
      const entries = Object.entries(fieldErrors);
      let mappedCount = 0;
      let hasUnmappedError = false;

      for (const [field, message] of entries) {
        if (ONBOARDING_FIELD_NAMES.has(field as keyof BusinessOnboardingFormValues)) {
          setError(
            field as keyof BusinessOnboardingFormValues,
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

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        badge={<StatusBadge tone="brand">Basic Profile</StatusBadge>}
        title={t('business.createFirstTitle')}
        subtitle={t('business.createFirstSubtitle')}
      />

      {businesses.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-brand/20 bg-brand-soft/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <div className="text-xs text-ink">
              <p className="font-semibold">
                You already manage {businesses.length}{' '}
                {businesses.length === 1 ? 'business profile' : 'business profiles'}.
              </p>
              <p className="mt-0.5 text-ink-muted">
                Register an additional MSME below, or continue working in your existing workspace.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link to={ROUTES.DASHBOARD}>
              <Button variant="secondary" size="sm">
                {t('nav.dashboard')}
              </Button>
            </Link>
            <Link to={ROUTES.BUSINESS_PROFILE}>
              <Button variant="ghost" size="sm">
                <span>{t('nav.businessProfile')}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      )}

      <Card>
        <CardBody className="space-y-6 p-6 sm:p-7">
          <div className="flex items-start gap-2.5 rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5 text-xs text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-positive" />
            <p>
              Only basic business details are needed now. Formal GSTIN and establishment date are
              optional — sensitive identifiers such as PAN, Aadhaar, and bank credentials are not
              collected during basic onboarding.
            </p>
          </div>

          {apiError && <ErrorBanner error={apiError} />}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
            <FormSection
              title="Business Identity"
              description="Core legal and sector details for your MSME workspace."
            >
              <FormInput
                id="onboard-business-name"
                label={t('business.fields.businessName')}
                required
                placeholder="e.g. Sahyadri Precision Components"
                error={errors.business_name?.message}
                {...register('business_name')}
              />

              <FormGroup cols={3}>
                <FormSelect
                  id="onboard-business-type"
                  label={t('business.fields.businessType')}
                  options={BUSINESS_TYPES.map((item) => ({
                    value: item,
                    label: formatEnumLabel(item),
                  }))}
                  error={errors.business_type?.message}
                  {...register('business_type')}
                />

                <FormSelect
                  id="onboard-industry"
                  label={t('business.fields.industry')}
                  options={INDUSTRY_SECTORS.map((item) => ({
                    value: item,
                    label: formatEnumLabel(item),
                  }))}
                  error={errors.industry?.message}
                  {...register('industry')}
                />

                <FormSelect
                  id="onboard-registration-type"
                  label={t('business.fields.registrationType')}
                  options={REGISTRATION_TYPES.map((item) => ({
                    value: item,
                    label: formatEnumLabel(item),
                  }))}
                  error={errors.registration_type?.message}
                  {...register('registration_type')}
                />
              </FormGroup>

              <FormGroup cols={2}>
                <FormInput
                  id="onboard-gstin"
                  label={t('business.fields.gstin')}
                  placeholder="27AABCU9603R1ZM"
                  description="Optional — 15-character GST identification number."
                  className="font-mono uppercase"
                  error={errors.gstin?.message}
                  {...register('gstin')}
                />

                <FormDatePicker
                  id="onboard-establishment-date"
                  label={t('business.fields.establishmentDate')}
                  description="Optional — date your business started operating."
                  error={errors.establishment_date?.message}
                  {...register('establishment_date')}
                />
              </FormGroup>
            </FormSection>

            <FormSection
              title="Business Location"
              description="Optional primary operating address for your MSME."
            >
              <FormTextarea
                id="onboard-address"
                label={t('business.fields.address')}
                rows={2}
                placeholder="Shop / plot number, street, industrial area"
                error={errors.address?.message}
                {...register('address')}
              />

              <FormGroup cols={2}>
                <FormInput
                  id="onboard-city"
                  label={t('business.fields.city')}
                  placeholder="e.g. Pune"
                  error={errors.city?.message}
                  {...register('city')}
                />

                <FormInput
                  id="onboard-state"
                  label={t('business.fields.state')}
                  placeholder="e.g. Maharashtra"
                  error={errors.state?.message}
                  {...register('state')}
                />
              </FormGroup>

              <FormGroup cols={2}>
                <FormInput
                  id="onboard-pincode"
                  label={t('business.fields.pincode')}
                  placeholder="e.g. 411001"
                  description="6 digits required for Indian addresses."
                  error={errors.pincode?.message}
                  {...register('pincode')}
                />

                <FormInput
                  id="onboard-country"
                  label={t('business.fields.country')}
                  required
                  placeholder="India"
                  error={errors.country?.message}
                  {...register('country')}
                />
              </FormGroup>
            </FormSection>

            <FormSection
              title="Business Scale & Currency"
              description="Optional bands used to tailor your workspace context."
            >
              <FormGroup cols={3}>
                <FormSelect
                  id="onboard-turnover-range"
                  label={t('business.fields.turnoverRange')}
                  options={TURNOVER_RANGES.map((item) => ({
                    value: item,
                    label: formatEnumLabel(item),
                  }))}
                  error={errors.annual_turnover_range?.message}
                  {...register('annual_turnover_range')}
                />

                <FormSelect
                  id="onboard-employee-range"
                  label={t('business.fields.employeeRange')}
                  options={EMPLOYEE_COUNT_RANGES.map((item) => ({
                    value: item,
                    label: formatEnumLabel(item),
                  }))}
                  error={errors.employee_count_range?.message}
                  {...register('employee_count_range')}
                />

                <FormInput
                  id="onboard-currency"
                  label={t('business.fields.currency')}
                  required
                  placeholder="INR"
                  description="3-letter ISO code."
                  className="font-mono uppercase"
                  error={errors.preferred_currency?.message}
                  {...register('preferred_currency')}
                />
              </FormGroup>
            </FormSection>

            <FormActions
              submitLabel={t('business.createButton')}
              submittingLabel="Creating business…"
              isSubmitting={isSubmitting || createBusiness.isPending}
              onCancel={() => navigate(ROUTES.DASHBOARD)}
              cancelLabel={t('common.cancel')}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
