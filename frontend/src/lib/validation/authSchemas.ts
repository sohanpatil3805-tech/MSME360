import { z } from 'zod';
import i18n from '../../i18n';
import {
  emailField,
  passwordField,
  phoneField,
  requiredString,
  withPasswordConfirmation,
} from './helpers';

export function createLoginSchema() {
  return z.object({
    email: emailField(i18n.t('auth.validation.emailRequired')),
    password: z.string().min(1, i18n.t('auth.validation.passwordRequired')),
  });
}

export type LoginFormValues = z.infer<ReturnType<typeof createLoginSchema>>;

export function createRegisterSchema() {
  const base = z.object({
    first_name: requiredString(i18n.t('auth.validation.firstNameRequired')),
    last_name: z.string().trim().optional().or(z.literal('')),
    email: emailField(i18n.t('auth.validation.emailRequired')),
    phone_number: phoneField({ country: 'INTL', required: false }),
    preferred_language: z.enum(['en', 'mr', 'hi']),
    role: z.enum(['MSME_OWNER', 'LENDER']),
    password: passwordField(10, i18n.t('auth.validation.passwordMin')),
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
