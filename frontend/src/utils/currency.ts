/**
 * Presentation-only currency formatting helpers.
 * All authoritative monetary arithmetic lives in backend/domain/money.py.
 */

export function parseDecimalDisplay(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatCurrencyFull(
  value: string | number | null | undefined,
  currency = 'INR',
): string {
  if (value === null || value === undefined || value === '') return '—';
  const amount = parseDecimalDisplay(value);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCurrencyCompact(
  value: string | number | null | undefined,
  currency = 'INR',
): string {
  if (value === null || value === undefined || value === '') return '—';
  const amount = parseDecimalDisplay(value);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const symbol = currency === 'INR' ? '₹' : `${currency} `;

  if (currency === 'INR') {
    if (abs >= 1e7) {
      return `${sign}${symbol}${(abs / 1e7).toFixed(2)} Cr`;
    }
    if (abs >= 1e5) {
      return `${sign}${symbol}${(abs / 1e5).toFixed(2)} L`;
    }
  }
  return formatCurrencyFull(amount, currency);
}
