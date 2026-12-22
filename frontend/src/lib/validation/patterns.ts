/**
 * Reusable validation regex patterns.
 * Country-specific formats (e.g., Indian mobile) are kept explicit and opt-in
 * rather than assumed globally.
 */
export const INDIAN_MOBILE_REGEX = /^(?:\+91[\s-]?)?[6-9]\d{9}$/;
export const INTERNATIONAL_PHONE_REGEX = /^\+?[1-9]\d{6,14}$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
