import i18n from '../../i18n';

/**
 * Resolves translated validation messages via i18next with safe English fallbacks.
 */
export const validationMessages = {
  required: () =>
    i18n.t('validation.required', { defaultValue: 'This field is required.' }),
  email: () =>
    i18n.t('validation.email', { defaultValue: 'Enter a valid email address.' }),
  phone: () =>
    i18n.t('validation.phone', { defaultValue: 'Enter a valid phone number.' }),
  indianMobile: () =>
    i18n.t('validation.indianMobile', {
      defaultValue: 'Enter a valid 10-digit Indian mobile number.',
    }),
  minLength: (min: number) =>
    i18n.t('validation.minLength', {
      min,
      defaultValue: `Must be at least ${min} characters.`,
    }),
  maxLength: (max: number) =>
    i18n.t('validation.maxLength', {
      max,
      defaultValue: `Must be at most ${max} characters.`,
    }),
  passwordMin: (min: number) =>
    i18n.t('validation.passwordMin', {
      min,
      defaultValue: `Password must be at least ${min} characters.`,
    }),
  passwordMismatch: () =>
    i18n.t('validation.passwordMismatch', {
      defaultValue: 'Passwords do not match.',
    }),
  invalidNumber: () =>
    i18n.t('validation.invalidNumber', { defaultValue: 'Enter a valid number.' }),
  positiveNumber: () =>
    i18n.t('validation.positiveNumber', {
      defaultValue: 'Must be greater than zero.',
    }),
  invalidDate: () =>
    i18n.t('validation.invalidDate', {
      defaultValue: 'Enter a valid date (YYYY-MM-DD).',
    }),
};
