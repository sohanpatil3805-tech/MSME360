import { z } from 'zod';
import {
  BUSINESS_TYPES,
  EMPLOYEE_COUNT_RANGES,
  INDUSTRY_SECTORS,
  REGISTRATION_TYPES,
  TURNOVER_RANGES,
} from '../../types/api';
import { optionalString, requiredString } from './helpers';
import { validationMessages } from './messages';
import { ISO_DATE_REGEX } from './patterns';

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const INDIAN_PINCODE_REGEX = /^[0-9]{6}$/;
export const CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;

export function createBusinessOnboardingSchema() {
  return z
    .object({
      business_name: requiredString('Business name is required.').max(
        200,
        validationMessages.maxLength(200),
      ),
      business_type: z.enum(BUSINESS_TYPES),
      industry: z.enum(INDUSTRY_SECTORS),
      registration_type: z.enum(REGISTRATION_TYPES),
      gstin: z
        .string()
        .trim()
        .refine((val) => !val || GSTIN_REGEX.test(val.toUpperCase()), {
          message: 'GSTIN must be a valid 15-character Indian GSTIN.',
        }),
      establishment_date: z
        .string()
        .trim()
        .refine((val) => {
          if (!val) return true;
          if (!ISO_DATE_REGEX.test(val)) return false;
          const parsed = new Date(`${val}T00:00:00Z`);
          return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(val);
        }, validationMessages.invalidDate()),
      address: optionalString(500),
      city: optionalString(100),
      state: optionalString(100),
      pincode: optionalString(10),
      country: requiredString('Country is required.').max(64, validationMessages.maxLength(64)),
      annual_turnover_range: z.enum(TURNOVER_RANGES),
      employee_count_range: z.enum(EMPLOYEE_COUNT_RANGES),
      preferred_currency: z
        .string()
        .trim()
        .refine((val) => CURRENCY_CODE_REGEX.test(val.toUpperCase()), {
          message: 'Currency must be a 3-letter ISO code (e.g. INR).',
        }),
    })
    .superRefine((data, ctx) => {
      const pincode = (data.pincode ?? '').trim();
      if (pincode && data.country.trim().toLowerCase() === 'india') {
        if (!INDIAN_PINCODE_REGEX.test(pincode)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['pincode'],
            message: 'Indian pincode must be 6 digits.',
          });
        }
      }
    });
}

export type BusinessOnboardingFormValues = z.infer<
  ReturnType<typeof createBusinessOnboardingSchema>
>;
