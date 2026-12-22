import { Play, RotateCcw } from 'lucide-react';
import type { FormEvent } from 'react';
import type { TwinBaseline } from '../../api/digitalTwin';
import { Button } from '../../components/ui/Button';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { formatCurrencyFull } from '../../utils/currency';
import { Section } from '../business-stress/shared';
import { LIMITS, LINE_FIELDS, validateForm, type ScenarioForm } from './helpers';

interface ScenarioPanelProps {
  baseline: TwinBaseline;
  form: ScenarioForm;
  onChange: (changes: Partial<ScenarioForm>) => void;
  onRun: () => void;
  onReset: () => void;
  isRunning: boolean;
  hasResult: boolean;
}

interface NumberFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  limit: { min: number; max: number };
  hint?: string;
  error?: string;
  slider?: boolean;
  placeholder?: string;
  disabled?: boolean;
}

function NumberField({
  id,
  label,
  value,
  onChange,
  limit,
  hint,
  error,
  slider = false,
  placeholder,
  disabled,
}: NumberFieldProps) {
  const number = Number(value);
  return (
    <FormField id={id} label={label} hint={hint} error={error}>
      <div className="flex items-center gap-3">
        {slider && (
          <input
            type="range"
            aria-label={`${label} slider`}
            className="h-10 min-w-0 flex-1 accent-brand"
            min={limit.min}
            max={limit.max}
            step={1}
            value={Number.isFinite(number) ? number : 0}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={slider ? `${INPUT_CLASSES} max-w-24 text-right` : INPUT_CLASSES}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </FormField>
  );
}

export function ScenarioPanel({
  baseline,
  form,
  onChange,
  onRun,
  onReset,
  isRunning,
  hasResult,
}: ScenarioPanelProps) {
  const errors = validateForm(form);
  const invalid = Object.keys(errors).length > 0;
  const lines = new Map(baseline.cost_lines.map((line) => [line.key, line]));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!invalid && !isRunning) onRun();
  };

  return (
    <Section title="Try a Scenario" subtitle="Nothing you enter here changes your records">
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <NumberField
            id="twin-revenue"
            label="Revenue change (%)"
            value={form.revenue}
            onChange={(revenue) => onChange({ revenue })}
            limit={LIMITS.percent}
            hint="Material purchases follow this change. Other costs stay fixed."
            error={errors.revenue}
            slider
          />
          <NumberField
            id="twin-expenses"
            label="Operating cost change (%)"
            value={form.expenses}
            onChange={(expenses) => onChange({ expenses })}
            limit={LIMITS.percent}
            hint="For all operating costs. Loan repayments are not changed."
            error={errors.expenses}
            slider
          />
          <NumberField
            id="twin-delay"
            label="Customers pay later by (days)"
            value={form.delay}
            onChange={(delay) => onChange({ delay })}
            limit={LIMITS.delay}
            hint={
              baseline.payment_delay_available
                ? 'The money comes in later. It is not lost revenue.'
                : 'No customer payments against invoices are recorded, so this has no effect.'
            }
            error={errors.delay}
            slider
            disabled={!baseline.payment_delay_available}
          />
          <FormField
            id="twin-horizon"
            label="Months to look ahead"
            hint={
              baseline.horizon_options.find((o) => o.months === 12 && !o.available)?.reason ||
              'A longer period is less reliable.'
            }
          >
            <select
              id="twin-horizon"
              className={INPUT_CLASSES}
              value={form.horizon}
              onChange={(e) =>
                onChange({ horizon: Number(e.target.value) as ScenarioForm['horizon'] })
              }
            >
              {baseline.horizon_options.map((option) => (
                <option key={option.months} value={option.months} disabled={!option.available}>
                  {option.months} months{option.available ? '' : ' (not enough data)'}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        <details className="rounded-lg border border-border px-4 py-3">
          <summary className="cursor-pointer text-xs font-medium text-ink">
            Change single costs
          </summary>
          <p className="mt-2 text-xs text-ink-subtle">
            A value here replaces the general cost change for that line. It is not added on top.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {LINE_FIELDS.map(({ key, label }) => {
              const line = lines.get(key);
              return (
                <NumberField
                  key={key}
                  id={`twin-${key}`}
                  label={`${label} (%)`}
                  value={form.lines[key]}
                  onChange={(value) => onChange({ lines: { ...form.lines, [key]: value } })}
                  limit={LIMITS.percent}
                  placeholder="Same as above"
                  disabled={!line?.available}
                  hint={
                    line?.available
                      ? `Now ${formatCurrencyFull(line.monthly_average, baseline.currency)} a month`
                      : 'Not recorded'
                  }
                  error={errors[key]}
                />
              );
            })}
          </div>
        </details>

        <div className="rounded-lg border border-border px-4 py-3">
          <label className="flex items-center gap-2 text-xs font-medium text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand"
              checked={form.withLoan}
              onChange={(e) => onChange({ withLoan: e.target.checked })}
            />
            Add a new loan (hypothetical, repaid monthly)
          </label>
          {form.withLoan && (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <NumberField
                id="twin-amount"
                label={`Loan amount (${baseline.currency})`}
                value={form.amount}
                onChange={(amount) => onChange({ amount })}
                limit={LIMITS.amount}
                error={errors.amount}
              />
              <NumberField
                id="twin-rate"
                label="Interest rate (% a year)"
                value={form.rate}
                onChange={(rate) => onChange({ rate })}
                limit={LIMITS.rate}
                error={errors.rate}
              />
              <NumberField
                id="twin-tenure"
                label="Tenure (months)"
                value={form.tenure}
                onChange={(tenure) => onChange({ tenure })}
                limit={LIMITS.tenure}
                error={errors.tenure}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={invalid || isRunning}>
            <Play className="h-4 w-4" />
            {isRunning ? 'Calculating' : hasResult ? 'Update simulation' : 'Run simulation'}
          </Button>
          <Button onClick={onReset} disabled={isRunning}>
            <RotateCcw className="h-4 w-4" />
            Reset to baseline
          </Button>
          {invalid && <p className="text-xs text-danger">Correct the marked values first.</p>}
        </div>

        <details className="text-xs text-ink-muted">
          <summary className="cursor-pointer font-medium text-ink">How this is calculated</summary>
          <ul className="mt-2 list-disc space-y-1.5 pl-4">
            {baseline.assumptions.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </details>
      </form>
    </Section>
  );
}
