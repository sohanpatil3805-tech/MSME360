import { Calendar } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export type ReportingPeriod = '30d' | '90d' | '180d' | 'all';

interface DateRangeSelectorProps {
  value: ReportingPeriod;
  onChange: (period: ReportingPeriod) => void;
}

const PERIOD_OPTIONS: ReportingPeriod[] = ['30d', '90d', '180d', 'all'];

export function DateRangeSelector({ value, onChange }: DateRangeSelectorProps) {
  const { t } = useTranslation();
  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1">
      <Calendar className="h-3.5 w-3.5 text-ink-subtle" />
      <select
        aria-label="Reporting period"
        value={value}
        onChange={(e) => onChange(e.target.value as ReportingPeriod)}
        className="bg-transparent text-xs font-medium text-ink focus:outline-none"
      >
        {PERIOD_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {t(`dashboard.period.${opt}`)}
          </option>
        ))}
      </select>
    </div>
  );
}
