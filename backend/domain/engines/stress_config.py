"""Rules, weights and bands for the stress radar and the rescue priorities.

The values are starting points picked by judgement, like in health_config.py. Where the cash
flow page already has a cut-off for the same thing, that cut-off is used here too.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

D = Decimal

HEALTHY = "HEALTHY"
LOW = "LOW"
MODERATE = "MODERATE"
HIGH = "HIGH"
CRITICAL = "CRITICAL"

# from best to worst
SEVERITIES = (HEALTHY, LOW, MODERATE, HIGH, CRITICAL)
SEVERITY_POINTS = {
    HEALTHY: D("0"),
    LOW: D("25"),
    MODERATE: D("50"),
    HIGH: D("75"),
    CRITICAL: D("100"),
}


@dataclass(frozen=True)
class IndicatorRule:
    """A value at or above a threshold gets that severity. Below the first one is healthy."""

    key: str
    title: str
    weight: Decimal
    unit: str
    thresholds: tuple[Decimal, Decimal, Decimal, Decimal] | None
    measures: str
    action: str


REVENUE_DECLINE = "REVENUE_DECLINE"
EXPENSE_GROWTH = "EXPENSE_GROWTH"
NEGATIVE_CASH_FLOW = "NEGATIVE_CASH_FLOW"
CASH_RESERVES = "CASH_RESERVES"
OVERDUE_RECEIVABLES = "OVERDUE_RECEIVABLES"
PAYABLE_PRESSURE = "PAYABLE_PRESSURE"
PAYMENT_DELAYS = "PAYMENT_DELAYS"
CUSTOMER_CONCENTRATION = "CUSTOMER_CONCENTRATION"
WORKING_CAPITAL = "WORKING_CAPITAL"
FORECAST_SHORTFALL = "FORECAST_SHORTFALL"


def _levels(*values: str) -> tuple[Decimal, ...]:
    return tuple(D(v) for v in values)


INDICATORS = (
    IndicatorRule(
        REVENUE_DECLINE,
        "Revenue decline",
        D("12"),
        "percent",
        _levels("5", "10", "20", "40"),
        "Change in revenue, last 3 complete months against the 3 months before. The levels are "
        "for a fall",
        "Check which customers or products sold less and contact regular customers who stopped "
        "ordering.",
    ),
    IndicatorRule(
        EXPENSE_GROWTH,
        "Expense growth",
        D("8"),
        "percent",
        _levels("5", "10", "20", "40"),
        "Change in expenses, last 3 complete months against the 3 months before. The levels are "
        "for a rise, and it is healthy when revenue grew at least as fast",
        "Look at the expense categories that grew the most and question each increase.",
    ),
    IndicatorRule(
        NEGATIVE_CASH_FLOW,
        "Negative cash flow",
        D("18"),
        "percent",
        _levels("1", "10", "25", "50"),
        "Share of money out that was not covered by money in, last 3 complete months",
        "Collect overdue invoices first and hold back payments that can wait.",
    ),
    IndicatorRule(
        CASH_RESERVES,
        "Declining cash reserves",
        D("8"),
        "money",
        None,
        "Needs a verified bank balance, which is not stored",
        "Check the bank balance yourself before making large payments.",
    ),
    IndicatorRule(
        OVERDUE_RECEIVABLES,
        "Overdue receivables",
        D("12"),
        "percent",
        _levels("10", "25", "50", "100"),
        "Overdue customer invoices as a share of money received in the last 3 complete months. "
        "One level worse if they grew 25% or more in 90 days",
        "Follow up on the largest and oldest overdue invoices this week.",
    ),
    IndicatorRule(
        PAYABLE_PRESSURE,
        "Supplier payables",
        D("10"),
        "percent",
        _levels("25", "50", "100", "200"),
        "Unpaid supplier bills as a share of money received in the last 3 complete months. "
        "One level worse if they grew 25% or more in 90 days",
        "List supplier bills by due date and agree dates for the ones you cannot pay on time.",
    ),
    IndicatorRule(
        PAYMENT_DELAYS,
        "Customer payment delays",
        D("8"),
        "days",
        _levels("7", "15", "30", "60"),
        "Average days late, weighted by amount. Counts payments received in the last 90 days "
        "and invoices that are still overdue",
        "Send reminders before the due date and ask for part payment on new orders.",
    ),
    IndicatorRule(
        CUSTOMER_CONCENTRATION,
        "Customer concentration",
        D("6"),
        "percent",
        _levels("25", "40", "60", "80"),
        "Largest customer's share of receipts linked to customers, last 12 complete months",
        "Avoid giving this customer more credit and work on orders from other customers.",
    ),
    IndicatorRule(
        WORKING_CAPITAL,
        "Working capital pressure",
        D("8"),
        "percent",
        _levels("40", "50", "65", "80"),
        "Supplier bills / (supplier bills + customer invoices not more than 90 days overdue). "
        "Above 50% means more is owed than is likely to come in",
        "Match supplier payment dates with the dates customers are expected to pay.",
    ),
    IndicatorRule(
        FORECAST_SHORTFALL,
        "Forecasted cash shortfall",
        D("10"),
        "percent",
        _levels("1", "10", "25", "50"),
        "Share of projected money out not covered by projected money in, next 3 months. At most "
        "High when the forecast has low confidence",
        "Plan now for the months with a shortfall, by collecting early or moving payments.",
    ),
)
RULES = {rule.key: rule for rule in INDICATORS}

# minimum score for each overall category, a higher score is worse
CATEGORY_MINIMUMS = (
    (CRITICAL, D("75")),
    (HIGH, D("50")),
    (MODERATE, D("30")),
    (LOW, D("10")),
    (HEALTHY, D("0")),
)
# share of the total weight that must be assessed to give an overall score
MINIMUM_COVERAGE = D("0.50")
GROWTH_STEP_PERCENT = D("25")
# an average can hide serious warnings, so these set the mildest category allowed
CRITICAL_FLOORS = ((3, HIGH), (1, MODERATE))

if sum(rule.weight for rule in INDICATORS) != D("100"):
    raise ValueError("Stress indicator weights must add up to 100.")

# rescue priorities
PRIORITY_WEIGHTS = {"timing": D("45"), "amount": D("35"), "cash_pressure": D("20")}
MEDIUM = "MEDIUM"
PRIORITY_MINIMUMS = ((CRITICAL, D("75")), (HIGH, D("55")), (MEDIUM, D("35")), (LOW, D("0")))
PRIORITIES = tuple(name for name, _ in PRIORITY_MINIMUMS)
CONFIDENCE_FACTORS = {"HIGH": D("1"), "MEDIUM": D("0.9"), "LOW": D("0.8")}
# below this data quality score every confidence goes down one step
MINIMUM_QUALITY_SCORE = D("70")
OBLIGATION_THRESHOLDS = _levels("50", "75", "100", "150")
COST_RATIO_THRESHOLDS = _levels("80", "90", "100", "130")
RECEIVABLE_GROWTH_THRESHOLDS = _levels("10", "25", "50", "100")
EXPENSE_RISE_PERCENT = D("25")
# a rise or a stock value must be at least this share of monthly expenses to be worth showing
MATERIAL_SHARE = D("0.02")
MAX_CUSTOMERS = 5
MAX_SUPPLIERS = 3
MAX_CATEGORIES = 3
MAX_RELATED = 10
