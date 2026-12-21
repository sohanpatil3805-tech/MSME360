import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import {
  BUSINESS_TYPES,
  EMPLOYEE_COUNT_RANGES,
  INDUSTRY_SECTORS,
  REGISTRATION_TYPES,
  TURNOVER_RANGES,
  type Business,
  type BusinessWritePayload,
} from '../../types/api';
import { formatEnumLabel } from '../../utils/format';

interface BusinessFormProps {
  initial?: Business | null;
  submitLabel: string;
  isSubmitting: boolean;
  error: Error | null;
  onSubmit: (payload: BusinessWritePayload) => Promise<void>;
  onCancel?: () => void;
}

export function BusinessForm({
  initial,
  submitLabel,
  isSubmitting,
  error,
  onSubmit,
  onCancel,
}: BusinessFormProps) {
  const { t } = useTranslation();
  const [businessName, setBusinessName] = useState(initial?.business_name ?? '');
  const [businessType, setBusinessType] = useState(initial?.business_type ?? 'SOLE_PROPRIETORSHIP');
  const [industry, setIndustry] = useState(initial?.industry ?? 'OTHER');
  const [registrationType, setRegistrationType] = useState(
    initial?.registration_type ?? 'UNREGISTERED',
  );
  const [gstin, setGstin] = useState(initial?.gstin ?? '');
  const [pan, setPan] = useState('');
  const [city, setCity] = useState(initial?.city ?? '');
  const [state, setState] = useState(initial?.state ?? '');
  const [pincode, setPincode] = useState(initial?.pincode ?? '');
  const [country, setCountry] = useState(initial?.country ?? 'India');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [establishmentDate, setEstablishmentDate] = useState(initial?.establishment_date ?? '');
  const [turnoverRange, setTurnoverRange] = useState(
    initial?.annual_turnover_range ?? 'UNDISCLOSED',
  );
  const [employeeRange, setEmployeeRange] = useState(
    initial?.employee_count_range ?? 'UNDISCLOSED',
  );
  const [currency, setCurrency] = useState(initial?.preferred_currency ?? 'INR');
  const [nameError, setNameError] = useState<string | undefined>();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) {
      setNameError('Business name is required.');
      return;
    }
    setNameError(undefined);

    const payload: BusinessWritePayload = {
      business_name: businessName.trim(),
      business_type: businessType,
      industry,
      registration_type: registrationType,
      gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
      city: city.trim(),
      state: state.trim(),
      pincode: pincode.trim(),
      country: country.trim() || 'India',
      address: address.trim(),
      establishment_date: establishmentDate || null,
      annual_turnover_range: turnoverRange,
      employee_count_range: employeeRange,
      preferred_currency: (currency.trim() || 'INR').toUpperCase(),
    };
    if (pan.trim()) {
      payload.pan = pan.trim().toUpperCase();
    }
    await onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {error && <ErrorState error={error} />}

      <FormField
        id="biz-name"
        label={t('business.fields.businessName')}
        required
        error={nameError}
      >
        <input
          id="biz-name"
          type="text"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          className={INPUT_CLASSES}
          placeholder="e.g. Sahyadri Precision Components"
        />
      </FormField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <FormField id="biz-type" label={t('business.fields.businessType')}>
          <select
            id="biz-type"
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value as Business['business_type'])}
            className={INPUT_CLASSES}
          >
            {BUSINESS_TYPES.map((item) => (
              <option key={item} value={item}>
                {formatEnumLabel(item)}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="biz-industry" label={t('business.fields.industry')}>
          <select
            id="biz-industry"
            value={industry}
            onChange={(e) => setIndustry(e.target.value as Business['industry'])}
            className={INPUT_CLASSES}
          >
            {INDUSTRY_SECTORS.map((item) => (
              <option key={item} value={item}>
                {formatEnumLabel(item)}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="biz-reg-type" label={t('business.fields.registrationType')}>
          <select
            id="biz-reg-type"
            value={registrationType}
            onChange={(e) => setRegistrationType(e.target.value as Business['registration_type'])}
            className={INPUT_CLASSES}
          >
            {REGISTRATION_TYPES.map((item) => (
              <option key={item} value={item}>
                {formatEnumLabel(item)}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id="biz-gstin" label={t('business.fields.gstin')}>
          <input
            id="biz-gstin"
            type="text"
            maxLength={15}
            value={gstin}
            onChange={(e) => setGstin(e.target.value)}
            className={`${INPUT_CLASSES} font-mono uppercase`}
            placeholder="27AABCU9603R1ZM"
          />
        </FormField>

        <FormField
          id="biz-pan"
          label={t('business.fields.pan')}
          hint={initial?.has_pan ? `Current: ${initial.pan_masked}` : undefined}
        >
          <input
            id="biz-pan"
            type="text"
            maxLength={10}
            value={pan}
            onChange={(e) => setPan(e.target.value)}
            className={`${INPUT_CLASSES} font-mono uppercase`}
            placeholder="ABCDE1234F"
          />
        </FormField>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <FormField id="biz-city" label={t('business.fields.city')}>
          <input
            id="biz-city"
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className={INPUT_CLASSES}
          />
        </FormField>
        <FormField id="biz-state" label={t('business.fields.state')}>
          <input
            id="biz-state"
            type="text"
            value={state}
            onChange={(e) => setState(e.target.value)}
            className={INPUT_CLASSES}
          />
        </FormField>
        <FormField id="biz-pincode" label={t('business.fields.pincode')}>
          <input
            id="biz-pincode"
            type="text"
            maxLength={10}
            value={pincode}
            onChange={(e) => setPincode(e.target.value)}
            className={INPUT_CLASSES}
          />
        </FormField>
        <FormField id="biz-country" label={t('business.fields.country')}>
          <input
            id="biz-country"
            type="text"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className={INPUT_CLASSES}
          />
        </FormField>
      </div>

      <FormField id="biz-address" label={t('business.fields.address')}>
        <input
          id="biz-address"
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className={INPUT_CLASSES}
        />
      </FormField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <FormField id="biz-est-date" label={t('business.fields.establishmentDate')}>
          <input
            id="biz-est-date"
            type="date"
            value={establishmentDate}
            onChange={(e) => setEstablishmentDate(e.target.value)}
            className={INPUT_CLASSES}
          />
        </FormField>

        <FormField id="biz-turnover" label={t('business.fields.turnoverRange')}>
          <select
            id="biz-turnover"
            value={turnoverRange}
            onChange={(e) =>
              setTurnoverRange(e.target.value as Business['annual_turnover_range'])
            }
            className={INPUT_CLASSES}
          >
            {TURNOVER_RANGES.map((item) => (
              <option key={item} value={item}>
                {formatEnumLabel(item)}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="biz-employees" label={t('business.fields.employeeRange')}>
          <select
            id="biz-employees"
            value={employeeRange}
            onChange={(e) =>
              setEmployeeRange(e.target.value as Business['employee_count_range'])
            }
            className={INPUT_CLASSES}
          >
            {EMPLOYEE_COUNT_RANGES.map((item) => (
              <option key={item} value={item}>
                {formatEnumLabel(item)}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="biz-currency" label={t('business.fields.currency')}>
          <input
            id="biz-currency"
            type="text"
            maxLength={3}
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className={`${INPUT_CLASSES} font-mono uppercase`}
          />
        </FormField>
      </div>

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
