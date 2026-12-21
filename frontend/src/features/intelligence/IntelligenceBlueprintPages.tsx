import {
  Cpu,
  HeartPulse,
  LifeBuoy,
  Radar,
  SearchCheck,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { FinancialHealthBreakdownChart } from '../../components/charts/FinancialHealthBreakdownChart';
import { ForecastScenarioChart } from '../../components/charts/ForecastScenarioChart';
import { ChartCard } from '../../components/charts/ChartCard';

interface BlueprintSection {
  title: string;
  subtitle: string;
  targetPhase: string;
  plannedEndpoint: string;
  capabilities: string[];
  icon: typeof ShieldCheck;
  showHealthChartSlot?: boolean;
  showForecastChartSlot?: boolean;
}

function IntelligenceBlueprint({
  title,
  subtitle,
  targetPhase,
  plannedEndpoint,
  capabilities,
  icon: Icon,
  showHealthChartSlot,
  showForecastChartSlot,
}: BlueprintSection) {
  return (
    <div className="space-y-6">
      <PageHeader
        badge={<StatusBadge tone="neutral">{targetPhase} · Awaiting Backend Engine</StatusBadge>}
        title={title}
        subtitle={subtitle}
      />

      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-ink">Planned Module Capabilities</h2>
            <p className="font-mono text-xs text-ink-subtle">
              Required backend contract: {plannedEndpoint}
            </p>
          </div>
        </CardHeader>
        <CardBody>
          <ul className="grid grid-cols-1 gap-2.5 text-xs text-ink-muted sm:grid-cols-2">
            {capabilities.map((cap) => (
              <li
                key={cap}
                className="flex items-center gap-2 rounded-lg border border-border bg-canvas/60 px-3.5 py-2.5"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      {showHealthChartSlot && (
        <ChartCard
          title="Health Dimension Breakdown (Preview Slot)"
          subtitle="Renders server-computed liquidity, profitability, solvency, and efficiency scores"
          isEmpty
          emptyTitle="Pending Financial Health Engine"
          emptyBody="No invented scores are displayed prior to backend assessment calculation."
        >
          <FinancialHealthBreakdownChart data={[]} />
        </ChartCard>
      )}

      {showForecastChartSlot && (
        <ChartCard
          title="Forecast & What-If Scenario Comparison (Preview Slot)"
          subtitle="Supports historical cash, forecast uncertainty bands, scenario deltas, and zero-cash line"
          isEmpty
          emptyTitle="Pending Forecasting & Simulation Engine"
          emptyBody="Simulations and forecasts execute exclusively on backend Decimal models."
        >
          <ForecastScenarioChart data={[]} />
        </ChartCard>
      )}

      <EmptyState
        icon={<Icon className="h-5 w-5" />}
        title={`${title} — Pending Assessment`}
        body="This workspace layout is ready for integration. Authoritative financial scores, predictions, and recommendations will populate once the backend intelligence engine is implemented in the next phases."
      />
    </div>
  );
}

export function CreditPassportPage() {
  return (
    <IntelligenceBlueprint
      title="Explainable Credit Passport"
      subtitle="Transparent credit-readiness dossier combining financial health, supporting evidence, risk factors, and improvement roadmap."
      targetPhase="Phase 6"
      plannedEndpoint="GET /api/v1/businesses/{id}/credit-passports/latest/"
      icon={ShieldCheck}
      showHealthChartSlot
      capabilities={[
        'Credit readiness score & readiness band (no fabricated lender approval claims)',
        'Financial health score & data confidence score',
        'Weighted risk factors with supporting transaction/invoice evidence links',
        'Score breakdown, improvement roadmap, and historical assessment versions',
      ]}
    />
  );
}

export function CashflowRescuePage() {
  return (
    <IntelligenceBlueprint
      title="Cashflow Rescue Engine"
      subtitle="Prioritized liquidity recovery actions based on overdue receivables, trapped working capital, and upcoming outflows."
      targetPhase="Phase 7"
      plannedEndpoint="POST /api/v1/businesses/{id}/rescue-plans/"
      icon={LifeBuoy}
      capabilities={[
        'Overdue receivables prioritization by recoverable cash & counterparty',
        'Trapped working capital identification (DSO / DPO / slow stock)',
        'Actionable payment follow-up sequences & runway impact estimates',
        'Linked directly to verified invoices and customer records',
      ]}
    />
  );
}

export function StressRadarPage() {
  return (
    <IntelligenceBlueprint
      title="Business Stress Radar"
      subtitle="Early-warning liquidity, concentration, margin, and debt-service risk signals grounded in verified evidence."
      targetPhase="Phase 5"
      plannedEndpoint="GET /api/v1/businesses/{id}/stress-radar/signals/"
      icon={Radar}
      capabilities={[
        'Early-warning indicators (runway drop, EMI coverage erosion, customer concentration)',
        'Severity classification (Info, Watch, Warning, Critical)',
        'Direct links to supporting transactions, invoices, and loans',
        'Recommended preventive actions & alert acknowledgement tracking',
      ]}
    />
  );
}

export function DigitalTwinPage() {
  return (
    <IntelligenceBlueprint
      title="Business Digital Twin & What-If Simulator"
      subtitle="Deterministic parameterized business state model for testing decisions without mutating live financial records."
      targetPhase="Phase 7"
      plannedEndpoint="POST /api/v1/businesses/{id}/simulations/"
      icon={Cpu}
      showForecastChartSlot
      capabilities={[
        'Interactive scenario controls (revenue shock, price change, cost shift)',
        'Baseline versus simulated cash flow & zero-cash runway comparison',
        'Payment delay & receivable collection speed simulations',
        'New borrowing / EMI affordability simulations',
      ]}
    />
  );
}

export function FinancialHealthPage() {
  return (
    <IntelligenceBlueprint
      title="Financial Health Assessment"
      subtitle="Historical liquidity, profitability, solvency, and working-capital efficiency diagnostics."
      targetPhase="Phase 4"
      plannedEndpoint="GET /api/v1/businesses/{id}/health-assessments/latest/"
      icon={HeartPulse}
      showHealthChartSlot
      capabilities={[
        'Overall financial health score with data completeness score',
        'Sub-scores across liquidity, profitability, solvency, and efficiency',
        'Snapshot history for period-over-period improvement tracking',
        'Zero client-side math — all ratios computed in backend domain engines',
      ]}
    />
  );
}

export function CashFlowPage() {
  return (
    <IntelligenceBlueprint
      title="Cash Flow Analytics & Forecasting"
      subtitle="Verified historical cash inflows/outflows and 30/60/90/180-day projections with uncertainty bands."
      targetPhase="Phase 4"
      plannedEndpoint="GET /api/v1/businesses/{id}/cash-flow/forecasts/"
      icon={TrendingUp}
      showForecastChartSlot
      capabilities={[
        'Server-aggregated historical cash flow with verified opening balance',
        '30 / 60 / 90 / 180-day deterministic & model-assisted projections',
        'Upper/lower confidence bands and zero-cash runway alerts',
        'Integration with scheduled loan EMIs and invoice due dates',
      ]}
    />
  );
}

export function LenderInvestigationPage() {
  return (
    <IntelligenceBlueprint
      title="Lender Investigation Dashboard"
      subtitle="Consent-gated institutional review workspace for inspecting authorized MSME dossiers and requesting evidence."
      targetPhase="Phase 8"
      plannedEndpoint="GET /api/v1/lender/cases/"
      icon={SearchCheck}
      capabilities={[
        'Explicitly authorized businesses via active BusinessAccessGrant scopes',
        'Supporting financial evidence & reconciliation verification summary',
        'Explainable Credit Passport & default risk indicator inspection',
        'Private lender investigation notes and evidence requests',
      ]}
    />
  );
}
