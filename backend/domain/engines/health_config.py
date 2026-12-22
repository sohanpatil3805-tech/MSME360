"""Weights, thresholds and bands for the financial health assessment.

Everything that can be tuned lives here. The values are starting points picked by
judgement. They have not been validated against real lending or default data.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

D = Decimal


@dataclass(frozen=True)
class MetricRule:
    """zero_at gives a score of 0, full_at gives 100, linear in between."""

    key: str
    title: str
    weight: Decimal
    zero_at: Decimal
    full_at: Decimal
    unit: str
    formula: str


@dataclass(frozen=True)
class ComponentRule:
    key: str
    title: str
    weight: Decimal
    metrics: tuple[MetricRule, ...]


@dataclass(frozen=True)
class Band:
    key: str
    label: str
    minimum: Decimal


@dataclass(frozen=True)
class HealthConfig:
    version: str
    components: tuple[ComponentRule, ...]
    bands: tuple[Band, ...]
    window_months: int = 12
    # trend and stability checks need this many recorded months
    min_months: int = 3
    # comparing two halves of the history needs more
    min_months_for_trend: int = 6
    recent_months: int = 3
    # share of a component's metric weight that must be available to score it
    min_component_evidence: Decimal = D("0.35")
    # share of the non-reliability weight that must be scored to give an overall score
    min_overall_evidence: Decimal = D("0.50")
    positive_from: Decimal = D("70")
    negative_below: Decimal = D("50")
    recommend_below: Decimal = D("60")

    def __post_init__(self):
        if sum(c.weight for c in self.components) != D("1"):
            raise ValueError("Component weights must add up to 1.")
        for component in self.components:
            if sum(m.weight for m in component.metrics) != D("1"):
                raise ValueError(f"Metric weights in {component.key} must add up to 1.")
            for metric in component.metrics:
                if metric.zero_at == metric.full_at:
                    raise ValueError(f"{metric.key} needs two different thresholds.")
        minimums = [b.minimum for b in self.bands]
        if minimums != sorted(minimums, reverse=True) or minimums[-1] != D("0"):
            raise ValueError("Bands must go from high to low and end at 0.")


CASH_FLOW = "cash_flow"
REVENUE = "revenue_stability"
PROFIT = "profitability"
DEBT = "debt_burden"
INVOICES = "receivables_payables"
RELIABILITY = "data_reliability"

DEFAULT_CONFIG = HealthConfig(
    version="1.0.0",
    components=(
        ComponentRule(
            CASH_FLOW,
            "Cash Flow Health",
            D("0.25"),
            (
                MetricRule(
                    "operating_cash_coverage",
                    "Operating cash coverage",
                    D("0.35"),
                    D("0.80"),
                    D("1.20"),
                    "ratio",
                    "operating inflows / operating outflows (loan repayments included in outflows)",
                ),
                MetricRule(
                    "positive_cash_months",
                    "Months with positive net cash",
                    D("0.20"),
                    D("25"),
                    D("85"),
                    "percent",
                    "months where total inflow >= total outflow / recorded months * 100",
                ),
                MetricRule(
                    "cash_flow_volatility",
                    "Operating cash flow volatility",
                    D("0.15"),
                    D("60"),
                    D("10"),
                    "percent",
                    "std deviation of monthly operating cash flow / average monthly revenue * 100",
                ),
                MetricRule(
                    "short_term_cover",
                    "Short-term obligation cover",
                    D("0.30"),
                    D("0.70"),
                    D("1.50"),
                    "ratio",
                    "recent average monthly operating inflow / (supplier bills overdue or due in "
                    "30 days + monthly loan instalments + recent average running costs)",
                ),
            ),
        ),
        ComponentRule(
            REVENUE,
            "Revenue Stability",
            D("0.20"),
            (
                MetricRule(
                    "revenue_volatility",
                    "Month-to-month revenue volatility",
                    D("0.40"),
                    D("80"),
                    D("15"),
                    "percent",
                    "std deviation of monthly revenue / average monthly revenue * 100",
                ),
                MetricRule(
                    "revenue_growth",
                    "Revenue growth",
                    D("0.35"),
                    D("-25"),
                    D("10"),
                    "percent",
                    "(average of later months - average of earlier months) / earlier average * 100",
                ),
                MetricRule(
                    "revenue_months",
                    "Months with revenue",
                    D("0.25"),
                    D("50"),
                    D("100"),
                    "percent",
                    "months with revenue / recorded months * 100",
                ),
            ),
        ),
        ComponentRule(
            PROFIT,
            "Profitability",
            D("0.20"),
            (
                MetricRule(
                    "operating_margin",
                    "Operating margin before loan repayments",
                    D("0.50"),
                    D("-10"),
                    D("20"),
                    "percent",
                    "(revenue - expenses excluding loan repayments) / revenue * 100",
                ),
                MetricRule(
                    "expense_pressure",
                    "Change in expense ratio",
                    D("0.25"),
                    D("10"),
                    D("-5"),
                    "points",
                    "later expense-to-revenue ratio - earlier expense-to-revenue ratio",
                ),
                MetricRule(
                    "profitable_months",
                    "Profitable months",
                    D("0.25"),
                    D("30"),
                    D("90"),
                    "percent",
                    "months where revenue >= expenses excluding loan repayments / recorded months"
                    " * 100",
                ),
            ),
        ),
        ComponentRule(
            DEBT,
            "Debt and Liability Burden",
            D("0.15"),
            (
                MetricRule(
                    "debt_service_cover",
                    "Debt service cover",
                    D("0.45"),
                    D("0.80"),
                    D("2.00"),
                    "ratio",
                    "average monthly operating surplus before loan repayments / monthly repayment",
                ),
                MetricRule(
                    "debt_to_revenue",
                    "Outstanding debt against yearly revenue",
                    D("0.30"),
                    D("80"),
                    D("10"),
                    "percent",
                    "outstanding loan balance / (average monthly revenue * 12) * 100",
                ),
                MetricRule(
                    "loans_in_trouble",
                    "Loans overdue or defaulted",
                    D("0.25"),
                    D("50"),
                    D("0"),
                    "percent",
                    "open loans marked overdue or defaulted / open loans with a known status * 100",
                ),
            ),
        ),
        ComponentRule(
            INVOICES,
            "Receivables and Payables",
            D("0.10"),
            (
                MetricRule(
                    "overdue_receivables",
                    "Overdue share of receivables",
                    D("0.35"),
                    D("60"),
                    D("0"),
                    "percent",
                    "overdue customer balance / open customer balance * 100",
                ),
                MetricRule(
                    "collection_delay",
                    "Average customer payment delay",
                    D("0.25"),
                    D("45"),
                    D("0"),
                    "days",
                    "amount-weighted days between invoice due date and customer payment date",
                ),
                MetricRule(
                    "overdue_payables",
                    "Overdue share of payables",
                    D("0.25"),
                    D("60"),
                    D("0"),
                    "percent",
                    "overdue supplier balance / open supplier balance * 100",
                ),
                MetricRule(
                    "payables_load",
                    "Payables against monthly outflow",
                    D("0.15"),
                    D("2.50"),
                    D("0.50"),
                    "months",
                    "open supplier balance / average monthly operating outflow",
                ),
            ),
        ),
        ComponentRule(
            RELIABILITY,
            "Financial Data Reliability",
            D("0.10"),
            (
                MetricRule(
                    "record_quality",
                    "Record quality score",
                    D("0.45"),
                    D("40"),
                    D("95"),
                    "percent",
                    "overall score from the data quality module",
                ),
                MetricRule(
                    "history_length",
                    "Months of history",
                    D("0.35"),
                    D("0"),
                    D("12"),
                    "months",
                    "complete months in the assessment period that have transactions",
                ),
                MetricRule(
                    "record_coverage",
                    "Core record types available",
                    D("0.20"),
                    D("0"),
                    D("100"),
                    "percent",
                    "transactions, customer invoices and supplier invoices present / 3 * 100",
                ),
            ),
        ),
    ),
    bands=(
        Band("STRONG", "Strong", D("85")),
        Band("HEALTHY", "Healthy", D("70")),
        Band("NEEDS_ATTENTION", "Needs attention", D("45")),
        Band("AT_RISK", "At risk", D("0")),
    ),
)
