import { useState } from 'react';
import type { ProjectedMonth, Projection } from '../../api/digitalTwin';
import { ScenarioComparisonChart } from '../../components/charts/ScenarioComparisonChart';
import { INPUT_CLASSES } from '../../components/ui/FormField';
import { formatCurrencyFull } from '../../utils/currency';
import { Section } from '../business-stress/shared';

type Measure = Exclude<keyof ProjectedMonth, 'period'>;

const MEASURES: Array<{ key: Measure; label: string }> = [
  { key: 'net_cash_flow', label: 'Net cash flow' },
  { key: 'cumulative_net_cash_flow', label: 'Net cash flow added up' },
  { key: 'revenue', label: 'Revenue' },
  { key: 'expenses', label: 'Operating expenses' },
  { key: 'operating_profit', label: 'Operating profit' },
  { key: 'cash_inflow', label: 'Cash in' },
  { key: 'cash_outflow', label: 'Cash out' },
];

export function ProjectionSection({
  baseline,
  scenario,
  currency,
}: {
  baseline: Projection;
  scenario: Projection | null;
  currency: string;
}) {
  const [measure, setMeasure] = useState<Measure>('net_cash_flow');
  const label = MEASURES.find((m) => m.key === measure)!.label;
  const rows = baseline.months.map((month, index) => ({
    period: month.period,
    baseline: month[measure],
    scenario: scenario?.months[index]?.[measure],
  }));

  return (
    <Section
      title={scenario ? 'Baseline and Scenario by Month' : 'Baseline by Month'}
      subtitle="Estimates, not recorded figures. No bank balance is included."
      actions={
        <select
          aria-label="Figure to show"
          className={`${INPUT_CLASSES} max-w-56`}
          value={measure}
          onChange={(e) => setMeasure(e.target.value as Measure)}
        >
          {MEASURES.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
      }
    >
      <div className="h-72 w-full" role="img" aria-label={`${label} by month`}>
        <ScenarioComparisonChart
          data={rows.map((row) => ({
            period: row.period,
            baseline: Number(row.baseline),
            scenario: row.scenario === undefined ? undefined : Number(row.scenario),
          }))}
          currency={currency}
          showScenario={scenario !== null}
        />
      </div>
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer font-medium text-ink">Show as a table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full tabular-nums">
            <caption className="sr-only">{label} by month</caption>
            <thead className="text-ink-subtle">
              <tr>
                <th scope="col" className="py-1.5 text-left font-medium">
                  Month
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Baseline
                </th>
                {scenario && (
                  <th scope="col" className="py-1.5 text-right font-medium">
                    Scenario
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-ink">
              {rows.map((row) => (
                <tr key={row.period}>
                  <td className="py-1.5">{row.period}</td>
                  <td className="py-1.5 text-right whitespace-nowrap">{formatCurrencyFull(row.baseline, currency)}</td>
                  {scenario && (
                    <td className="py-1.5 text-right whitespace-nowrap">
                      {formatCurrencyFull(row.scenario, currency)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Section>
  );
}
