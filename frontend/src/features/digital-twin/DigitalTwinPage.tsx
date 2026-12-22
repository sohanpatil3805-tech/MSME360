import { Banknote, Cpu, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { useState } from 'react';
import type { TwinBaseline } from '../../api/digitalTwin';
import { MetricCard } from '../../components/dashboard/MetricCard';
import { ErrorState } from '../../components/ui/ErrorState';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useBusiness } from '../../hooks/useBusiness';
import {
  useGrowthAdviceQuery,
  useSimulationMutation,
  useTwinBaselineQuery,
} from '../../hooks/useQueries';
import { formatCurrencyFull } from '../../utils/currency';
import { formatEnumLabel } from '../../utils/format';
import { Section, StressPage } from '../business-stress/shared';
import { GrowthAdvisor } from './AdviceList';
import { EMPTY_FORM, toRequest, type ScenarioForm } from './helpers';
import { ProjectionSection } from './ProjectionSection';
import { ScenarioPanel } from './ScenarioPanel';
import { ScenarioResults, type SimulationRun } from './ScenarioResults';

function Overview({ baseline }: { baseline: TwinBaseline }) {
  const average = baseline.recent_monthly_average;
  const money = (value: string | null) =>
    value === null ? 'Not recorded' : formatCurrencyFull(value, baseline.currency);
  const { financial_health: health, business_stress: stress } = baseline.current_scores;
  const facts: Array<[string, string]> = [
    ['Customers owe you', money(baseline.balances.receivables)],
    ['You owe suppliers', money(baseline.balances.payables)],
    ['Loan instalments a month', money(baseline.balances.monthly_loan_repayments)],
    ['Bank balance', 'Not stored'],
    [
      'Financial health',
      health.score === null ? 'Not enough data' : `${health.score}, ${health.category.label}`,
    ],
    [
      'Business stress',
      stress.score === null ? 'Not enough data' : `${stress.score}, ${stress.category.label}`,
    ],
  ];
  return (
    <section aria-label="Business today" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Revenue a month"
          icon={<TrendingUp className="h-4 w-4" />}
          value={money(average.revenue)}
          sublabel="Recorded, last 3 months"
        />
        <MetricCard
          label="Expenses a month"
          icon={<Receipt className="h-4 w-4" />}
          value={money(average.expenses)}
          sublabel="Recorded, without loan repayments"
        />
        <MetricCard
          label="Profit a month"
          icon={<Banknote className="h-4 w-4" />}
          value={money(average.operating_profit)}
          sublabel="Recorded, before loan repayments"
        />
        <MetricCard
          label="Net cash flow a month"
          icon={<Wallet className="h-4 w-4" />}
          value={money(average.net_cash_flow)}
          sublabel="Recorded, after loan repayments"
        />
      </div>
      <Section
        title="Business Today"
        actions={
          <StatusBadge tone={baseline.status === 'READY' ? 'brand' : 'warn'}>
            {baseline.status === 'READY'
              ? `${formatEnumLabel(baseline.confidence)} forecast confidence`
              : 'No forecast possible'}
          </StatusBadge>
        }
      >
        <dl className="grid grid-cols-2 gap-4 text-xs lg:grid-cols-3 xl:grid-cols-6">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-ink-subtle">{label}</dt>
              <dd className="font-medium text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        {baseline.reason && (
          <p className="mt-4 text-xs text-warn">
            {baseline.reason} A loan instalment can still be calculated.
          </p>
        )}
        <details className="mt-4 text-xs text-ink-muted">
          <summary className="cursor-pointer font-medium text-ink">Which data is available</summary>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {baseline.data_availability.map((item) => (
              <li key={item.key} className="flex items-start gap-2">
                <StatusBadge tone={item.available ? 'positive' : 'neutral'}>
                  {item.available ? 'Yes' : 'No'}
                </StatusBadge>
                <span>
                  <span className="font-medium text-ink">{item.label}.</span> {item.detail}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </Section>
    </section>
  );
}

function Workspace({ businessId }: { businessId: string | null }) {
  const [form, setForm] = useState<ScenarioForm>(EMPTY_FORM);
  const [run, setRun] = useState<SimulationRun | null>(null);
  const [kept, setKept] = useState<SimulationRun | null>(null);
  const baselineQuery = useTwinBaselineQuery(businessId, form.horizon);
  const adviceQuery = useGrowthAdviceQuery(businessId);
  const simulation = useSimulationMutation(businessId);

  const start = () => {
    const request = toRequest(form);
    simulation.mutate(request, { onSuccess: (result) => setRun({ request, result }) });
  };
  const reset = () => {
    setForm(EMPTY_FORM);
    setRun(null);
    setKept(null);
    simulation.reset();
  };
  const isStale = run !== null && JSON.stringify(run.request) !== JSON.stringify(toRequest(form));

  return (
    <StressPage
      title="Business Digital Twin"
      subtitle="Test a decision on a copy of your business before you make it. Your records stay as they are."
      icon={<Cpu className="h-5 w-5" />}
      query={baselineQuery}
    >
      {(baseline) => {
        // after a change of the horizon the old result still belongs to the old months
        const projection = run ? run.result.projection : null;
        return (
          <>
            <Overview baseline={baseline} />
            <ScenarioPanel
              baseline={baseline}
              form={form}
              onChange={(changes) => setForm((current) => ({ ...current, ...changes }))}
              onRun={start}
              onReset={reset}
              isRunning={simulation.isPending}
              hasResult={run !== null}
            />
            {simulation.error && (
              <ErrorState
                error={simulation.error}
                title="The simulation could not be calculated"
                onRetry={start}
              />
            )}
            {run && (
              <ScenarioResults
                run={run}
                kept={kept}
                isStale={isStale}
                onKeep={() => setKept(run)}
                onForget={() => setKept(null)}
              />
            )}
            {projection ? (
              <ProjectionSection
                baseline={projection.baseline}
                scenario={projection.scenario}
                currency={baseline.currency}
              />
            ) : (
              baseline.projection && (
                <ProjectionSection
                  baseline={baseline.projection}
                  scenario={null}
                  currency={baseline.currency}
                />
              )
            )}
            <GrowthAdvisor query={adviceQuery} />
          </>
        );
      }}
    </StressPage>
  );
}

export function DigitalTwinPage() {
  const { selectedBusinessId } = useBusiness();
  // the key drops the form and the results when another business is selected
  return <Workspace key={selectedBusinessId ?? 'none'} businessId={selectedBusinessId} />;
}
