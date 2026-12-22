import type {
  RescuePriority,
  RescueRecommendation,
  StressCategoryCode,
} from '../../api/businessStress';
import { ROUTES } from '../../app/routes';
import type { StatusTone } from '../../components/ui/StatusBadge';
import { formatEnumLabel } from '../../utils/format';

export function stressTone(code: StressCategoryCode | null): StatusTone {
  if (code === 'CRITICAL' || code === 'HIGH') return 'danger';
  if (code === 'MODERATE') return 'warn';
  if (code === 'LOW') return 'brand';
  if (code === 'HEALTHY') return 'positive';
  return 'neutral';
}

export function stressLabel(code: StressCategoryCode | null): string {
  if (code === null || code === 'INSUFFICIENT_DATA') return 'Not enough data';
  return formatEnumLabel(code);
}

export function rescueTone(priority: RescuePriority): StatusTone {
  if (priority === 'CRITICAL' || priority === 'HIGH') return 'danger';
  if (priority === 'MEDIUM') return 'warn';
  return 'neutral';
}

// page where the owner can work on a recommendation
export function workLink(item: RescueRecommendation): { to: string; label: string } {
  if (item.code === 'TALK_TO_LENDER') return { to: ROUTES.LOANS, label: 'Open loans' };
  if (item.category === 'COSTS') return { to: ROUTES.TRANSACTIONS, label: 'Open transactions' };
  if (item.category === 'INVENTORY') return { to: ROUTES.INVENTORY, label: 'Open inventory' };
  return { to: ROUTES.INVOICES, label: 'Open invoices' };
}
