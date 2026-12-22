import { z } from 'zod';
import { validationMessages } from './messages';
import {
  INDIAN_MOBILE_REGEX,
  INTERNATIONAL_PHONE_REGEX,
  ISO_DATE_REGEX,
} from './patterns';

export function requiredString(message?: string) {
  return z.string().trim().min(1, message ?? validationMessages.required());
}

export function optionalString(maxLength?: number, message?: string) {
  const base = z.string().trim();
  if (typeof maxLength === 'number') {
    return base
      .max(maxLength, message ?? validationMessages.maxLength(maxLength))
      .optional()
      .or(z.literal(''));
  }
  return base.optional().or(z.literal(''));
}

export function minLengthString(min: number, message?: string) {
  return z.string().trim().min(min, message ?? validationMessages.minLength(min));
}

export function maxLengthString(max: number, message?: string) {
  return z.string().trim().max(max, message ?? validationMessages.maxLength(max));
}

export function emailField(message?: string) {
  return z
    .string()
    .trim()
    .min(1, message ?? validationMessages.email())
    .email(message ?? validationMessages.email());
}

export function passwordField(minLength = 10, message?: string) {
  return z
    .string()
    .min(minLength, message ?? validationMessages.passwordMin(minLength));
}

export interface NumericFieldOptions {
  min?: number;
  max?: number;
  message?: string;
}

export function numericField(options: NumericFieldOptions = {}) {
  const { min, max, message } = options;
  let schema = z.coerce.number<number>({
    error: message ?? validationMessages.invalidNumber(),
  });

  schema = schema.refine((val) => !Number.isNaN(val), {
    message: message ?? validationMessages.invalidNumber(),
  });

  if (typeof min === 'number') {
    schema = schema.min(min, message ?? validationMessages.invalidNumber());
  }
  if (typeof max === 'number') {
    schema = schema.max(max, message ?? validationMessages.invalidNumber());
  }
  return schema;
}

export function positiveNumberField(message?: string) {
  return z.coerce
    .number<number>({
      error: message ?? validationMessages.invalidNumber(),
    })
    .refine((val) => !Number.isNaN(val), {
      message: message ?? validationMessages.invalidNumber(),
    })
    .refine((val) => val > 0, {
      message: message ?? validationMessages.positiveNumber(),
    });
}

export function dateField(message?: string) {
  return z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, message ?? validationMessages.invalidDate())
    .refine((val) => {
      const parsed = new Date(`${val}T00:00:00Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(val);
    }, message ?? validationMessages.invalidDate());
}

export interface PhoneFieldOptions {
  country?: 'IN' | 'INTL';
  required?: boolean;
  message?: string;
}

/**
 * Configurable phone validation helper.
 * Defaults to international E.164-like format; pass `country: 'IN'` for Indian 10-digit mobile numbers.
 */
export function phoneField(options: PhoneFieldOptions = {}) {
  const { country = 'INTL', required = false, message } = options;
  const regex = country === 'IN' ? INDIAN_MOBILE_REGEX : INTERNATIONAL_PHONE_REGEX;
  const defaultMsg =
    message ??
    (country === 'IN'
      ? validationMessages.indianMobile()
      : validationMessages.phone());

  return z
    .string()
    .trim()
    .refine((val) => {
      if (!val) return !required;
      return regex.test(val.replace(/\s+/g, ''));
    }, defaultMsg);
}

/**
 * Attaches a cross-field password confirmation refinement to any Zod object schema.
 */
export function withPasswordConfirmation<
  T extends z.ZodRawShape,
  K1 extends keyof T & string,
  K2 extends keyof T & string,
>(
  schema: z.ZodObject<T>,
  passwordKey: K1,
  confirmKey: K2,
  message?: string,
) {
  return schema.superRefine((data, ctx) => {
    const record = data as Record<string, unknown>;
    if (record[passwordKey] !== record[confirmKey]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [confirmKey],
        message: message ?? validationMessages.passwordMismatch(),
      });
    }
  });
}
