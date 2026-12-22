import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface SummaryStatItem {
  label: string;
  value: ReactNode;
  sublabel?: string;
  tone?: 'default' | 'positive' | 'warn' | 'danger' | 'brand';
}

interface SummaryStatStripProps {
  items: SummaryStatItem[];
  className?: string;
}

export function SummaryStatStrip({ items, className }: SummaryStatStripProps) {
  const valueToneClass: Record<NonNullable<SummaryStatItem['tone']>, string> = {
    default: 'text-ink',
    brand: 'text-brand',
    positive: 'text-positive',
    warn: 'text-warn',
    danger: 'text-danger',
  };

  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4',
        className,
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-xl border border-border bg-surface px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
        >
          <p className="text-[11px] font-medium text-ink-subtle">{item.label}</p>
          <p
            className={cn(
              'mt-1 text-base font-semibold tracking-tight tabular-nums',
              valueToneClass[item.tone ?? 'default'],
            )}
          >
            {item.value}
          </p>
          {item.sublabel && (
            <p className="mt-0.5 text-[11px] text-ink-muted">{item.sublabel}</p>
          )}
        </div>
      ))}
    </div>
  );
}
