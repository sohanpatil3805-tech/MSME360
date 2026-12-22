import type {
  AdvicePriority,
  HealthCategoryCode,
  HealthEvidence,
  RiskSeverity,
} from '../../api/financialHealth';
import type { StatusTone } from '../../components/ui/StatusBadge';
import { formatCurrencyFull } from '../../utils/currency';

export function categoryTone(code: HealthCategoryCode): StatusTone {
  if (code === 'STRONG' || code === 'HEALTHY') return 'positive';
  if (code === 'NEEDS_ATTENTION') return 'warn';
  if (code === 'AT_RISK') return 'danger';
  return 'neutral';
}

// same cut-offs as the category bands and the breakdown chart
export function scoreTone(score: number | null): StatusTone {
  if (score === null) return 'neutral';
  if (score >= 70) return 'positive';
  if (score >= 45) return 'warn';
  return 'danger';
}

export function severityTone(severity: RiskSeverity): StatusTone {
  if (severity === 'CRITICAL') return 'danger';
  if (severity === 'WARNING') return 'warn';
  return 'brand';
}

export function priorityTone(priority: AdvicePriority): StatusTone {
  if (priority === 'HIGH') return 'danger';
  if (priority === 'MEDIUM') return 'warn';
  return 'neutral';
}

export function formatEvidence(item: HealthEvidence, currency: string): string {
  if (item.unit === 'money') return formatCurrencyFull(item.value, currency);
  if (item.unit === 'percent') return `${item.value}%`;
  if (item.unit === 'days') return `${item.value} days`;
  if (item.unit === 'times') return `${item.value} times`;
  return String(item.value);
}

export function formatMetricValue(value: number | null, unit: string): string {
  if (value === null) return 'Not available';
  if (unit === 'percent') return `${value}%`;
  if (unit === 'points') return `${value} percentage points`;
  if (unit === 'ratio') return `${value} times`;
  return `${value} ${unit}`;
}
