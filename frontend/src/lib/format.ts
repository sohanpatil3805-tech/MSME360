/**
 * Presentation-only formatting utilities.
 *
 * Financial calculations, rounding rules, and monetary arithmetic belong
 * exclusively in the Python backend (`backend/domain/money.py`).
 */

const LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  mr: 'mr-IN',
  hi: 'hi-IN',
};

export function formatTimestamp(isoString: string | undefined, language: string): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat(LOCALE_MAP[language] || 'en-IN', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(date);
}
