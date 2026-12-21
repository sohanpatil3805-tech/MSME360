import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type StatusTone = 'neutral' | 'brand' | 'ok' | 'positive' | 'warn' | 'danger';

interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-subtle text-ink-muted border-border',
  brand: 'bg-brand-soft text-brand border-brand/20',
  ok: 'bg-ok-soft text-ok border-ok/20',
  positive: 'bg-positive-soft text-positive border-positive/20',
  warn: 'bg-warn-soft text-warn border-warn/20',
  danger: 'bg-danger-soft text-danger border-danger/20',
};

export function StatusBadge({ className, tone = 'neutral', ...props }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}

export function toneForStatus(status: string | null | undefined): StatusTone {
  switch (status) {
    case 'PAID':
    case 'PROCESSED':
    case 'RECONCILED':
    case 'ACTIVE':
    case 'CREDIT':
      return 'positive';
    case 'PARTIALLY_PAID':
    case 'PARTIAL':
    case 'PARTIALLY_RECONCILED':
    case 'VALIDATING':
    case 'PENDING':
    case 'RESTRUCTURED':
    case 'WARNING':
      return 'warn';
    case 'OVERDUE':
    case 'FAILED':
    case 'DEFAULTED':
    case 'DISPUTED':
    case 'CRITICAL':
    case 'DEBIT':
      return 'danger';
    case 'UNPAID':
    case 'UNRECONCILED':
    case 'INFO':
      return 'brand';
    default:
      return 'neutral';
  }
}
