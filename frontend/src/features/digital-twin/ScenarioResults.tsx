import { Banknote, Receipt, TrendingUp, Wallet } from 'lucide-react';
import type {
  ComparisonRow,
  HealthImpact,
  LoanResult,
  ScoreValue,
  SimulationRequest,
  SimulationResult,
  StressImpact,
} from '../../api/digitalTwin';
import { MetricCard } from '../../components/dashboard/MetricCard';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatCurrencyCompact, formatCurrencyFull } from '../../utils/currency';
import { stressLabel, stressTone } from '../business-stress/helpers';
import { Section } from '../business-stress/shared';
import { AdviceList } from './AdviceList';
import {
  describeScenario,
  EFFECT_LABELS,
  effectTone,
  signed,
  signedMoney,
} from './helpers';

export interface SimulationRun {
  request: SimulationRequest;
  result: SimulationResult;
}

const CARDS = [
  { key: 'revenue', label: 'Revenue', icon: <TrendingUp className="h-4 w-4" /> },
  { key: 'expenses', label: 'Expenses', icon: <Receipt className="h-4 w-4" /> },
  { key: 'operating_profit', label: 'Operating profit', icon: <Banknote className="h-4 w-4" /> },
];

function Cards({ result }: { result: SimulationResult }) {
  // loan money would make the cash flow look good, so it is left out here
  const cash = result.scenario.has_new_loan
    ? { key: 'net_cash_flow_without_loan', label: 'Net cash before loan' }
    : { key: 'net_cash_flow', label: 'Net cash flow' };
  const cards = [...CARDS, { ...cash, icon: <Wallet className="h-4 w-4" /> }];
  const change = (row: ComparisonRow) => {
    const from = `from ${formatCurrencyCompact(row.baseline, result.currency)}`;
    if (row.direction === 'SAME') return 'Same as the baseline';
    return row.difference_percent === null
      ? `${row.direction === 'UP' ? 'Up' : 'Down'} ${from}`
      : `${signed(row.difference_percent)} ${from}`;
  };
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ key, label, icon }) => {
        const row = result.comparison.find((r) => r.key === key);
        if (!row || row.scenario === null) return null;
        return (
          <MetricCard
            key={key}
            label={label}
            icon={icon}
            tone={effectTone(row.effect)}
            value={formatCurrencyCompact(row.scenario, result.currency)}
            deltaLabel={change(row)}
            deltaTone={
              row.effect === 'BETTER' ? 'positive' : row.effect === 'WORSE' ? 'danger' : 'neutral'
            }
          />
        );
      })}
    </div>
  );
}

function ComparisonTable({
  result,
  kept,
}: {
  result: SimulationResult;
  kept: SimulationRun | null;
}) {
  const money = (value: string | null) =>
    value === null ? 'Not recorded' : formatCurrencyFull(value, result.currency);
  const keptRows = new Map(kept?.result.comparison.map((r) => [r.key, r]));
  const difference = (row: ComparisonRow) => {
    if (row.difference === null) return 'Not available';
    if (row.direction === 'SAME') return 'No change';
    const share = row.difference_percent === null ? '' : ` (${signed(row.difference_percent)})`;
    return `${signedMoney(row.difference, result.currency)}${share}`;
  };
  return (
    <Section
      title="Compared with the Baseline"
      subtitle={`Totals for ${result.horizon_months} months`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-xs tabular-nums">
          <thead className="text-ink-subtle">
            <tr>
              <th scope="col" className="py-2 text-left font-medium">
                Figure
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Baseline
              </th>
              {kept && (
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Kept scenario
                </th>
              )}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                This scenario
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Difference
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Effect
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-ink">
            {result.comparison.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="py-2 text-left font-medium">
                  {row.label}
                  {row.basis === 'TODAYS_BALANCE' && (
                    <span className="block font-normal text-ink-subtle">
                      Today&apos;s balance, not a forecast
                    </span>
                  )}
                </th>
                <td className="px-3 py-2 text-right whitespace-nowrap">{money(row.baseline)}</td>
                {kept && (
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {money(keptRows.get(row.key)?.scenario ?? null)}
                  </td>
                )}
                <td className="px-3 py-2 text-right font-medium whitespace-nowrap">{money(row.scenario)}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{difference(row)}</td>
                <td className="py-2 text-right">
                  {row.effect ? (
                    <StatusBadge tone={effectTone(row.effect)}>
                      {row.effect === 'NEUTRAL' && row.direction !== 'SAME'
                        ? 'Changed'
                        : EFFECT_LABELS[row.effect]}
                    </StatusBadge>
                  ) : (
                    'Not available'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.projection && Number(result.projection.scenario.received_after_period) > 0 && (
        <p className="mt-3 text-xs text-ink-muted">
          {money(result.projection.scenario.received_after_period)} arrives after these months. It
          is late, not lost.
        </p>
      )}
      <p className="mt-3 text-xs text-ink-muted">{result.confidence_reason}</p>
    </Section>
  );
}

function Causes({ result }: { result: SimulationResult }) {
  if (result.contributions.length === 0) return null;
  return (
    <Section title="What Causes the Change" subtitle="Effect on net cash flow, each counted once">
      <ul className="divide-y divide-border text-xs">
        {result.contributions.map((item) => (
          <li key={item.key} className="flex items-start justify-between gap-4 py-2.5">
            <div>
              <p className="font-medium text-ink">{item.label}</p>
              <p className="text-ink-muted">{item.explanation}</p>
            </div>
            <span className="font-medium whitespace-nowrap tabular-nums text-ink">
              {signedMoney(item.net_cash_effect, result.currency)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function LoanCard({ loan, currency }: { loan: LoanResult; currency: string }) {
  const money = (value: string) => formatCurrencyFull(value, currency);
  const facts: Array<[string, string]> = [
    ['Monthly instalment (EMI)', money(loan.emi)],
    ['Total interest', money(loan.total_interest)],
    ['Total to repay', money(loan.total_repayment)],
  ];
  if (loan.repaid_in_period !== null) {
    facts.push(['Paid back in these months', money(loan.repaid_in_period)]);
  }
  return (
    <Section title="Loan Estimate" subtitle={loan.note}>
      <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-ink-subtle">{label}</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-ink-muted">
        {loan.debt_cover === null ? (
          'Not enough data to compare the instalments with the profit.'
        ) : (
          <>
            <StatusBadge tone={stressTone(loan.debt_pressure)} className="mr-2">
              {stressLabel(loan.debt_pressure)} debt pressure
            </StatusBadge>
            {loan.debt_cover < 0
              ? 'There is no operating profit to pay the instalments from.'
              : `The operating profit is ${loan.debt_cover} times all loan instalments.`}
          </>
        )}
      </p>
    </Section>
  );
}

function ScoreChange({
  before,
  after,
  difference,
  higherIsBetter,
}: {
  before: ScoreValue;
  after: ScoreValue;
  difference: number | null;
  higherIsBetter: boolean;
}) {
  if (before.score === null || after.score === null) {
    return <p className="text-xs text-ink-muted">Not enough data for a score.</p>;
  }
  const effect = !difference
    ? 'NEUTRAL'
    : difference > 0 === higherIsBetter
      ? 'BETTER'
      : 'WORSE';
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
      <p>
        <span className="block text-ink-subtle">Now</span>
        <span className="text-lg font-semibold text-ink">{before.score}</span>{' '}
        <span className="text-ink-muted">{before.category.label}</span>
      </p>
      <p>
        <span className="block text-ink-subtle">Simulated</span>
        <span className="text-lg font-semibold text-ink">{after.score}</span>{' '}
        <span className="text-ink-muted">{after.category.label}</span>
      </p>
      <StatusBadge tone={difference === null ? 'neutral' : effectTone(effect)}>
        {difference === null
          ? 'Not comparable'
          : difference === 0
            ? 'No change'
            : `${difference > 0 ? '+' : ''}${difference} points, ${EFFECT_LABELS[effect].toLowerCase()}`}
      </StatusBadge>
    </div>
  );
}

function HealthCard({ impact }: { impact: HealthImpact }) {
  return (
    <Section title="Effect on Financial Health" subtitle="Simulated, not a credit assessment">
      <div className="space-y-3 text-xs text-ink-muted">
        <ScoreChange
          before={impact.baseline}
          after={impact.scenario}
          difference={impact.difference}
          higherIsBetter
        />
        {impact.note && <p>{impact.note}</p>}
        <ul className="space-y-2">
          {impact.drivers.map((driver) => (
            <li key={driver.key}>
              <span className="font-medium text-ink">
                {driver.title}: {EFFECT_LABELS[driver.effect].toLowerCase()}.
              </span>{' '}
              {driver.explanation}
            </li>
          ))}
        </ul>
        <p className="text-ink-subtle">{impact.method}</p>
      </div>
    </Section>
  );
}

function StressCard({ impact }: { impact: StressImpact }) {
  return (
    <Section title="Effect on Business Stress" subtitle="Simulated, a higher score is worse">
      <div className="space-y-3 text-xs text-ink-muted">
        <ScoreChange
          before={impact.baseline}
          after={impact.scenario}
          difference={impact.difference}
          higherIsBetter={false}
        />
        {impact.changed_indicators.length === 0 ? (
          <p>No stress indicator changes its level.</p>
        ) : (
          <ul className="space-y-2">
            {impact.changed_indicators.map((item) => (
              <li key={item.key}>
                <span className="font-medium text-ink">
                  {item.new_warning && 'New warning: '}
                  {item.title}, from {stressLabel(item.baseline_severity).toLowerCase()} to{' '}
                  {stressLabel(item.scenario_severity).toLowerCase()} (
                  {EFFECT_LABELS[item.effect].toLowerCase()}).
                </span>{' '}
                {item.explanation}
              </li>
            ))}
          </ul>
        )}
        <p className="text-ink-subtle">{impact.method}</p>
      </div>
    </Section>
  );
}

interface ScenarioResultsProps {
  run: SimulationRun;
  kept: SimulationRun | null;
  isStale: boolean;
  onKeep: () => void;
  onForget: () => void;
}

export function ScenarioResults({ run, kept, isStale, onKeep, onForget }: ScenarioResultsProps) {
  const { result, request } = run;
  const parts = describeScenario(request, result.currency);
  // totals of 3 and 12 months must not stand next to each other
  const comparable = kept !== null && kept.result.horizon_months === result.horizon_months;
  return (
    <section aria-label="Simulation results" className="space-y-6">
      <Section
        title="Your Scenario"
        subtitle="Hypothetical results, nothing is saved"
        actions={
          kept ? (
            <Button size="sm" onClick={onForget}>
              Remove kept scenario
            </Button>
          ) : (
            <Button size="sm" onClick={onKeep} disabled={result.comparison.length === 0}>
              Keep to compare
            </Button>
          )
        }
      >
        <div className="space-y-3 text-xs text-ink-muted">
          <p className="flex flex-wrap gap-2">
            {parts.length === 0
              ? 'No change entered. The results are the same as the baseline.'
              : parts.map((part) => (
                  <StatusBadge key={part} tone="brand" className="whitespace-normal">
                    {part}
                  </StatusBadge>
                ))}
          </p>
          {kept && (
            <p>
              Kept scenario: {describeScenario(kept.request, result.currency).join(', ') || 'no change'}
              {!comparable && '. It covers another number of months, so it is not shown below.'}
            </p>
          )}
          {isStale && (
            <p role="status" className="font-medium text-warn">
              You changed the settings. Run the simulation again to update the results.
            </p>
          )}
          {result.not_applied.map((note) => (
            <p key={note} className="text-warn">
              {note}
            </p>
          ))}
          {result.status === 'INSUFFICIENT_DATA' && (
            <p className="text-warn">The months ahead cannot be simulated. {result.reason}</p>
          )}
        </div>
      </Section>

      {result.comparison.length > 0 && <Cards result={result} />}

      {result.warnings.length > 0 && (
        <Section title="Warnings in This Scenario">
          <ul className="space-y-3 text-xs">
            {result.warnings.map((warning) => (
              <li key={warning.code}>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={stressTone(warning.severity)}>
                    {stressLabel(warning.severity)}
                  </StatusBadge>
                  <span className="font-medium text-ink">{warning.title}</span>
                </div>
                <p className="mt-1 text-ink-muted">{warning.explanation}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {result.comparison.length > 0 && (
        <ComparisonTable result={result} kept={comparable ? kept : null} />
      )}
      <Causes result={result} />
      {result.loan && <LoanCard loan={result.loan} currency={result.currency} />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <HealthCard impact={result.score_impact.financial_health} />
        <StressCard impact={result.score_impact.business_stress} />
      </div>
      {result.advice.length > 0 && (
        <Section
          title="Advice for This Scenario"
          subtitle="Only what is new or more urgent than today"
        >
          <AdviceList items={result.advice} currency={result.currency} />
        </Section>
      )}
    </section>
  );
}
