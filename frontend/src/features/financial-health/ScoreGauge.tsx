import type { HealthCategoryCode } from '../../api/financialHealth';
import type { StatusTone } from '../../components/ui/StatusBadge';
import { categoryTone } from './helpers';

interface ScoreGaugeProps {
  score: number | null;
  max: number;
  category: { code: string; label: string };
  title?: string;
  tone?: StatusTone;
}

const RADIUS = 52;
const LENGTH = 2 * Math.PI * RADIUS;

const STROKES: Record<string, string> = {
  positive: 'stroke-positive',
  warn: 'stroke-warn',
  danger: 'stroke-danger',
  brand: 'stroke-brand',
};

export function ScoreGauge({
  score,
  max,
  category,
  title = 'Financial health score',
  tone = categoryTone(category.code as HealthCategoryCode),
}: ScoreGaugeProps) {
  const filled = score === null ? 0 : (score / max) * LENGTH;
  const label =
    score === null
      ? `${title} not available`
      : `${title} ${score} out of ${max}, ${category.label}`;

  return (
    <div role="img" aria-label={label} className="relative h-40 w-40 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={RADIUS} fill="none" strokeWidth="10" className="stroke-subtle" />
        {score !== null && score > 0 && (
          <circle
            cx="60"
            cy="60"
            r={RADIUS}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${LENGTH}`}
            className={STROKES[tone] ?? 'stroke-ink-subtle'}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-semibold tabular-nums text-ink">{score ?? 'N/A'}</span>
        <span className="text-xs text-ink-subtle">out of {max}</span>
      </div>
    </div>
  );
}
