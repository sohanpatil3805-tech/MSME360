import { cn } from '../../lib/cn';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';

interface CurrencyDisplayProps {
  amount: string | number | null | undefined;
  currency?: string;
  compact?: boolean;
  className?: string;
}

export function CurrencyDisplay({
  amount,
  currency = 'INR',
  compact = false,
  className,
}: CurrencyDisplayProps) {
  if (amount === null || amount === undefined || amount === '') {
    return <span className={cn('text-ink-subtle', className)}>—</span>;
  }
  const full = formatCurrencyFull(amount, currency);
  const text = compact ? formatCurrencyCompact(amount, currency) : full;

  return (
    <span title={full} className={cn('font-mono tabular-nums', className)}>
      {text}
    </span>
  );
}
