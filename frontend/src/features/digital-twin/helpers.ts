import type {
  CostLineKey,
  HorizonMonths,
  ScenarioEffect,
  SimulationRequest,
} from '../../api/digitalTwin';
import type { StatusTone } from '../../components/ui/StatusBadge';
import { formatCurrencyFull } from '../../utils/currency';

// the same limits as the API
export const LIMITS = {
  percent: { min: -100, max: 200 },
  delay: { min: 0, max: 180 },
  amount: { min: 1000, max: 1000000000 },
  rate: { min: 0, max: 60 },
  tenure: { min: 1, max: 120 },
};

export type LineField = Exclude<CostLineKey, 'other'>;

export interface ScenarioForm {
  horizon: HorizonMonths;
  revenue: string;
  expenses: string;
  // empty means that the general cost change is used
  lines: Record<LineField, string>;
  delay: string;
  withLoan: boolean;
  amount: string;
  rate: string;
  tenure: string;
}

export const EMPTY_FORM: ScenarioForm = {
  horizon: 6,
  revenue: '0',
  expenses: '0',
  lines: { materials: '', salaries: '', utilities: '', logistics: '' },
  delay: '0',
  withLoan: false,
  amount: '500000',
  rate: '12',
  tenure: '24',
};

export const LINE_FIELDS: Array<{ key: LineField; label: string }> = [
  { key: 'materials', label: 'Materials' },
  { key: 'salaries', label: 'Salaries' },
  { key: 'utilities', label: 'Utilities' },
  { key: 'logistics', label: 'Logistics' },
];

export type FormErrors = Partial<
  Record<'revenue' | 'expenses' | 'delay' | 'amount' | 'rate' | 'tenure' | LineField, string>
>;

function check(value: string, limit: { min: number; max: number }, whole = false) {
  const text = value.trim();
  const pattern = whole ? /^-?\d+$/ : /^-?\d+(\.\d{1,2})?$/;
  if (!pattern.test(text)) {
    return whole ? 'Enter a whole number.' : 'Enter a number with up to 2 decimals.';
  }
  const number = Number(text);
  if (number < limit.min || number > limit.max) {
    const show = (n: number) => n.toLocaleString('en-IN');
    return `Enter a value from ${show(limit.min)} to ${show(limit.max)}.`;
  }
  return undefined;
}

export function validateForm(form: ScenarioForm): FormErrors {
  const errors: FormErrors = {
    revenue: check(form.revenue, LIMITS.percent),
    expenses: check(form.expenses, LIMITS.percent),
    delay: check(form.delay, LIMITS.delay, true),
  };
  for (const { key } of LINE_FIELDS) {
    if (form.lines[key].trim()) errors[key] = check(form.lines[key], LIMITS.percent);
  }
  if (form.withLoan) {
    errors.amount = check(form.amount, LIMITS.amount);
    errors.rate = check(form.rate, LIMITS.rate);
    errors.tenure = check(form.tenure, LIMITS.tenure, true);
  }
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
}

export function toRequest(form: ScenarioForm): SimulationRequest {
  const line = (key: LineField) => form.lines[key].trim() || undefined;
  return {
    horizon_months: form.horizon,
    revenue_change_percent: form.revenue.trim(),
    expense_change_percent: form.expenses.trim(),
    material_cost_change_percent: line('materials'),
    salary_change_percent: line('salaries'),
    utility_change_percent: line('utilities'),
    logistics_change_percent: line('logistics'),
    payment_delay_days: Number(form.delay),
    new_loan: form.withLoan
      ? {
          amount: form.amount.trim(),
          annual_interest_rate: form.rate.trim(),
          tenure_months: Number(form.tenure),
        }
      : undefined,
  };
}

export function signed(value: string | number): string {
  const number = Number(value);
  return `${number > 0 ? '+' : ''}${number}%`;
}

export function signedMoney(value: string, currency: string): string {
  return `${Number(value) > 0 ? '+' : ''}${formatCurrencyFull(value, currency)}`;
}

/** Short text for each change, so the user sees what the results belong to. */
export function describeScenario(request: SimulationRequest, currency: string): string[] {
  const parts: string[] = [];
  const add = (label: string, value?: string) => {
    if (value !== undefined && Number(value) !== 0) parts.push(`${label} ${signed(value)}`);
  };
  add('Revenue', request.revenue_change_percent);
  add('Operating costs', request.expense_change_percent);
  const lines: Array<[string, string | undefined]> = [
    ['Materials', request.material_cost_change_percent],
    ['Salaries', request.salary_change_percent],
    ['Utilities', request.utility_change_percent],
    ['Logistics', request.logistics_change_percent],
  ];
  for (const [label, value] of lines) {
    // a zero matters here, it keeps this line out of the general change
    if (value !== undefined) parts.push(`${label} ${signed(value)}`);
  }
  if (request.payment_delay_days) {
    parts.push(`Customers pay ${request.payment_delay_days} days later`);
  }
  if (request.new_loan) {
    const { amount, annual_interest_rate: rate, tenure_months: months } = request.new_loan;
    parts.push(`Loan of ${formatCurrencyFull(amount, currency)} at ${rate}% for ${months} months`);
  }
  return parts;
}

export function effectTone(effect: ScenarioEffect | null): StatusTone {
  if (effect === 'BETTER') return 'positive';
  if (effect === 'WORSE') return 'danger';
  return 'neutral';
}

export const EFFECT_LABELS: Record<ScenarioEffect, string> = {
  BETTER: 'Better',
  WORSE: 'Worse',
  NEUTRAL: 'No change',
};
