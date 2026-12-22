import type { ReactNode } from 'react';
import type {
  CreditPassport,
  EvidenceAvailability,
  IndicatorKind,
  PassportInvoices,
} from '../../api/creditPassport';
import { CashInflowOutflowChart } from '../../components/charts/CashInflowOutflowChart';
import { RevenueVsExpensesChart } from '../../components/charts/RevenueVsExpensesChart';
import { StatusBadge, type StatusTone } from '../../components/ui/StatusBadge';
import { formatCurrencyFull } from '../../utils/currency';
import { formatDate, formatEnumLabel } from '../../utils/format';
import { EvidenceList, FactorList, RiskItems } from '../financial-health/HealthSections';

const NOT_RECORDED = 'Not recorded';

interface PassportSectionProps {
  id: string;
  number: number;
  title: string;
  note?: string;
  children: ReactNode;
}

export function PassportSection({ id, number, title, note, children }: PassportSectionProps) {
  return (
    <section
      aria-labelledby={`passport-${id}`}
      className="space-y-4 border-t border-border px-5 py-6 sm:px-8 print:px-0"
    >
      <div className="flex break-inside-avoid break-after-avoid items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand text-xs font-semibold text-white"
        >
          {number}
        </span>
        <div>
          <h2 id={`passport-${id}`} className="text-base font-semibold text-ink">
            {title}
          </h2>
          {note && <p className="text-xs text-ink-subtle">{note}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-subtle">{label}</dt>
      <dd className="text-sm font-medium break-words text-ink">{children}</dd>
    </div>
  );
}

export function BusinessProfile({ passport }: { passport: CreditPassport }) {
  const profile = passport.business_profile;
  const location = [profile.city, profile.state, profile.country].filter(Boolean).join(', ');
  const taxIds = [profile.gstin_recorded && 'GSTIN', profile.pan_recorded && 'PAN'].filter(Boolean);
  const { percent, missing_fields: missing } = profile.completeness;
  return (
    <div className="space-y-4">
      <dl className="grid break-inside-avoid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3">
        <Fact label="Industry">{profile.industry}</Fact>
        <Fact label="Business type">{profile.business_type}</Fact>
        <Fact label="Registration">{profile.registration_type}</Fact>
        <Fact label="Tax IDs on file">{taxIds.join(' and ') || NOT_RECORDED}</Fact>
        <Fact label="Location">{location || NOT_RECORDED}</Fact>
        <Fact label="Established">
          {profile.establishment_date
            ? `${formatDate(profile.establishment_date)}${
                profile.years_operating !== null ? ` (${profile.years_operating} full years)` : ''
              }`
            : NOT_RECORDED}
        </Fact>
        <Fact label="Yearly turnover (stated by owner)">
          {profile.annual_turnover_range ?? NOT_RECORDED}
        </Fact>
        <Fact label="Employees">{profile.employee_count_range ?? NOT_RECORDED}</Fact>
        <Fact label="Profile completeness">{percent}%</Fact>
      </dl>
      {missing.length > 0 && (
        <p className="text-xs text-ink-muted">Missing from the profile: {missing.join(', ')}.</p>
      )}
    </div>
  );
}

function InvoiceTotals({
  title,
  totals,
  currency,
}: {
  title: string;
  totals: PassportInvoices | null;
  currency: string;
}) {
  return (
    <div className="break-inside-avoid space-y-3 rounded-lg border border-border p-4">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {totals === null ? (
        <p className="text-xs text-ink-muted">No invoices of this kind are recorded.</p>
      ) : (
        <>
          <dl className="space-y-1.5 text-xs">
            {[
              ['Outstanding', formatCurrencyFull(totals.outstanding, currency)],
              ['Overdue', formatCurrencyFull(totals.overdue, currency)],
              ['Open invoices', `${totals.open_invoice_count} of ${totals.invoice_count}`],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="font-medium tabular-nums text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-ink-muted">
            Payment status:{' '}
            {Object.entries(totals.status_counts)
              .filter(([, count]) => count > 0)
              .map(([status, count]) => `${formatEnumLabel(status)} ${count}`)
              .join(', ')}
          </p>
        </>
      )}
    </div>
  );
}

function LoanTotals({ passport }: { passport: CreditPassport }) {
  const loans = passport.financial_summary.loans;
  return (
    <div className="break-inside-avoid space-y-3 rounded-lg border border-border p-4">
      <h3 className="text-sm font-semibold text-ink">Loans</h3>
      {loans === null ? (
        <p className="text-xs text-ink-muted">
          No loans are recorded. This does not prove that the business has no debt.
        </p>
      ) : (
        <>
          <dl className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-muted">Outstanding</dt>
              <dd className="font-medium tabular-nums text-ink">
                {loans.outstanding === null
                  ? NOT_RECORDED
                  : formatCurrencyFull(loans.outstanding, passport.currency)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-muted">Open loans</dt>
              <dd className="font-medium tabular-nums text-ink">
                {loans.open_loan_count} of {loans.loan_count}
              </dd>
            </div>
          </dl>
          {loans.loans_without_balance > 0 && (
            <p className="text-xs text-ink-muted">
              Balance missing for {loans.loans_without_balance}, so the total may be low.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function MonthlyTable({ passport }: { passport: CreditPassport }) {
  const money = (value: string) => formatCurrencyFull(value, passport.currency);
  return (
    <details>
      <summary className="cursor-pointer text-xs font-medium text-brand">Monthly figures</summary>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Monthly figures">
        <table className="w-full text-right text-xs tabular-nums print:text-[9px]">
          <thead className="text-ink-subtle">
            <tr className="border-b border-border">
              {['Month', 'Revenue', 'Expenses', 'Cash in', 'Cash out', 'Net cash'].map((name) => (
                <th
                  key={name}
                  scope="col"
                  className="py-2 pl-3 font-medium first:pl-0 first:text-left"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {passport.financial_summary.monthly_series.map((row) => (
              <tr key={row.period} className="border-b border-border">
                <th scope="row" className="py-1.5 text-left font-medium">
                  {row.period}
                </th>
                <td className="pl-3">{money(row.revenue)}</td>
                <td className="pl-3">{money(row.expenses)}</td>
                <td className="pl-3">{money(row.inflow)}</td>
                <td className="pl-3">{money(row.outflow)}</td>
                <td className="pl-3">{money(row.net_cash_flow)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function FinancialPerformance({ passport }: { passport: CreditPassport }) {
  const { financial_summary: summary, currency } = passport;
  const totals = [
    ['Revenue', summary.revenue],
    ['Expenses', summary.expenses],
    ['Net cash movement', summary.net_cash_movement],
    ['Average monthly revenue', summary.average_monthly_revenue],
    ['Average monthly expenses', summary.average_monthly_expenses],
  ];
  const months = summary.monthly_series;
  return (
    <div className="space-y-5">
      <dl className="grid break-inside-avoid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3">
        {totals.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-ink-subtle">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums text-ink">
              {value === null ? NOT_RECORDED : formatCurrencyFull(value, currency)}
            </dd>
          </div>
        ))}
      </dl>
      {months.length === 0 ? (
        <p className="text-sm text-ink-muted">No transactions are recorded in this period.</p>
      ) : (
        <>
          {/* the monthly table has the same numbers and prints better than the charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 print:hidden">
            <figure className="min-w-0 space-y-2">
              <figcaption className="text-xs font-semibold text-ink">
                Revenue and expenses by month
              </figcaption>
              <div className="h-60" role="img" aria-label="Revenue and expenses by month">
                <RevenueVsExpensesChart
                  currency={currency}
                  data={months.map((row) => ({
                    period: row.period,
                    revenue: Number(row.revenue),
                    expenses: Number(row.expenses),
                  }))}
                />
              </div>
            </figure>
            <figure className="min-w-0 space-y-2">
              <figcaption className="text-xs font-semibold text-ink">
                Cash in and cash out by month
              </figcaption>
              <div className="h-60" role="img" aria-label="Cash in and cash out by month">
                <CashInflowOutflowChart
                  currency={currency}
                  data={months.map((row) => ({
                    period: row.period,
                    inflow: Number(row.inflow),
                    outflow: Number(row.outflow),
                    netCashFlow: Number(row.net_cash_flow),
                  }))}
                />
              </div>
            </figure>
          </div>
          <MonthlyTable passport={passport} />
        </>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 print:grid-cols-3">
        <InvoiceTotals
          title="Receivables (customers owe you)"
          totals={summary.receivables}
          currency={currency}
        />
        <InvoiceTotals
          title="Payables (you owe suppliers)"
          totals={summary.payables}
          currency={currency}
        />
        <LoanTotals passport={passport} />
      </div>
      <ul className="list-disc space-y-1 pl-4 text-xs text-ink-muted">
        {summary.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  );
}

const AVAILABILITY: Record<EvidenceAvailability, { tone: StatusTone; label: string }> = {
  AVAILABLE: { tone: 'positive', label: 'Available' },
  PARTIAL: { tone: 'warn', label: 'Partly available' },
  UNAVAILABLE: { tone: 'neutral', label: 'Unavailable' },
};

export function Evidence({ passport }: { passport: CreditPassport }) {
  return (
    <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {passport.evidence.map((item) => (
        <li
          key={item.key}
          className="break-inside-avoid space-y-2.5 rounded-lg border border-border p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
            <StatusBadge tone={AVAILABILITY[item.availability].tone}>
              {AVAILABILITY[item.availability].label}
            </StatusBadge>
          </div>
          <p className="text-[11px] text-ink-subtle">
            Source: {item.source}.{' '}
            {item.period.date_from
              ? `${formatDate(item.period.date_from)} to ${formatDate(item.period.date_to)}`
              : `As of ${formatDate(item.period.date_to)}`}
          </p>
          <p className="text-xs text-ink">{item.summary}</p>
          <EvidenceList items={item.figures} currency={passport.currency} />
          <p className="text-xs text-ink-muted">
            <strong>Why it matters:</strong> {item.relevance}
          </p>
        </li>
      ))}
    </ul>
  );
}

const RISK_GROUPS: Array<{ kind: IndicatorKind; title: string; note: string }> = [
  {
    kind: 'FINANCIAL_WEAKNESS',
    title: 'Financial weaknesses',
    note: 'Already visible in the recorded figures.',
  },
  {
    kind: 'POTENTIAL_RISK',
    title: 'Potential risks',
    note: 'May become a problem or need checking, not confirmed yet.',
  },
  {
    kind: 'MISSING_INFORMATION',
    title: 'Missing or unreliable information',
    note: 'About the records, not a sign that the business is weak.',
  },
];

export function StrengthsAndRisks({ passport }: { passport: CreditPassport }) {
  const health = passport.financial_health;
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-positive">Positive indicators</h3>
        <FactorList factors={health.positive_factors} emptyText="No check scored 70 or more yet." />
      </div>
      {health.risk_indicators.length === 0 && (
        <p className="text-sm text-ink-muted">
          No risk rule was triggered by the available records.
        </p>
      )}
      {RISK_GROUPS.map((group) => {
        const risks = health.risk_indicators.filter(
          (risk) => (passport.indicator_kinds[risk.code] ?? 'POTENTIAL_RISK') === group.kind,
        );
        if (risks.length === 0) return null;
        return (
          <div key={group.kind} className="space-y-3">
            <div className="break-inside-avoid break-after-avoid">
              <h3 className="break-after-avoid text-sm font-semibold text-ink">{group.title}</h3>
              <p className="text-xs text-ink-subtle">{group.note}</p>
            </div>
            <RiskItems risks={risks} currency={passport.currency} />
          </div>
        );
      })}
    </div>
  );
}
