import { z } from 'zod';
import i18n from '../../i18n';
import {
  emailField,
  optionalString,
  passwordField,
  phoneField,
  requiredString,
  withPasswordConfirmation,
} from './helpers';
import { validationMessages } from './messages';

export function createLoginSchema() {
  return z.object({
    email: emailField(i18n.t('auth.validation.emailRequired')).max(
      254,
      validationMessages.maxLength(254),
    ),
    password: z.string().min(1, i18n.t('auth.validation.passwordRequired')),
  });
}

export type LoginFormValues = z.infer<ReturnType<typeof createLoginSchema>>;

export function createRegisterSchema() {
  const base = z.object({
    first_name: requiredString(i18n.t('auth.validation.firstNameRequired')).max(
      75,
      validationMessages.maxLength(75),
    ),
    last_name: optionalString(75),
    email: emailField(i18n.t('auth.validation.emailRequired')).max(
      254,
      validationMessages.maxLength(254),
    ),
    phone_number: phoneField({ country: 'INTL', required: false }).refine(
      (val) => !val || val.length <= 20,
      validationMessages.maxLength(20),
    ),
    preferred_language: z.enum(['en', 'mr', 'hi']),
    role: z.enum(['MSME_OWNER', 'LENDER']),
    password: passwordField(10, i18n.t('auth.validation.passwordMin')).max(
      128,
      validationMessages.maxLength(128),
    ),
    confirm_password: z.string(),
  });

  return withPasswordConfirmation(
    base,
    'password',
    'confirm_password',
    i18n.t('auth.validation.passwordMismatch'),
  );
}

export type RegisterFormValues = z.infer<ReturnType<typeof createRegisterSchema>>;
