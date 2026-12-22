"""Rule-based growth advice. Pure Python, at most one item for each area.

It reads the results of the health, stress and rescue engines, so it has no scores of its own.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from domain.engines import stress_config as stress
from domain.engines.digital_twin import LINE_LABELS, TwinMonth, cover_level
from domain.engines.health import Evidence, HealthInputs, HealthResult, open_loans
from domain.engines.rescue import RescueInputs, cost_ratio, rising_categories
from domain.engines.stress_radar import HUNDRED, ZERO, RadarResult, percent

ENGINE_VERSION = "growth-advisor-1.0.0"

OPPORTUNITY = "OPPORTUNITY"
WARNING = "WARNING"

REVENUE = "REVENUE_GROWTH"
EXPENSES = "EXPENSE_OPTIMISATION"
COLLECTIONS = "CUSTOMER_COLLECTION"
WORKING_CAPITAL = "WORKING_CAPITAL"
INVENTORY = "INVENTORY_EFFICIENCY"
DEBT = "DEBT_MANAGEMENT"
PROFIT = "PROFITABILITY"
CASH = "CASH_FLOW_STABILITY"

SCENARIO_AREAS = (COLLECTIONS, WORKING_CAPITAL, DEBT, PROFIT, CASH)

PRIORITIES = stress.PRIORITIES
BY_SEVERITY = {
    stress.CRITICAL: "CRITICAL",
    stress.HIGH: "HIGH",
    stress.MODERATE: "MEDIUM",
    stress.LOW: "LOW",
}
CONFIDENCE_STEPS = ("LOW", "MEDIUM", "HIGH")

# values picked by judgement, like the other engine settings
RISE_PERCENT = Decimal("10")
STRONG_CATEGORY_SHARE = Decimal("20")
THIN_MARGIN = Decimal("10")
DEEP_LOSS = Decimal("-10")
HIGH_COST_RATIO = Decimal("80")


@dataclass(frozen=True)
class SalesChange:
    name: str
    recent: Decimal
    previous: Decimal


@dataclass(frozen=True)
class GrowthInputs:
    health: HealthInputs
    health_result: HealthResult
    rescue: RescueInputs
    radar: RadarResult
    # last 3 complete months, empty when one of them has no records
    months: tuple[TwinMonth, ...] = ()
    # empty when the last 6 complete months cannot be compared
    sales_categories: tuple[SalesChange, ...] = ()
    customers: tuple[SalesChange, ...] = ()


@dataclass(frozen=True)
class Advice:
    code: str
    area: str
    kind: str
    title: str
    description: str
    reason: str
    direction: str
    priority: str
    action: str
    confidence: str
    metric: Evidence
    evidence: tuple[Evidence, ...]


def _money(label: str, value: Decimal) -> Evidence:
    return Evidence(label, value, "money")


def _by_share(share: Decimal | None, high: int, medium: int) -> str:
    if share is None:
        return "LOW"
    return "HIGH" if share >= high else "MEDIUM" if share >= medium else "LOW"


def _revenue(data: GrowthInputs) -> Advice | None:
    total = sum((c.recent for c in data.sales_categories), ZERO)
    active = [c for c in data.sales_categories if c.recent > ZERO]
    rising = [
        c
        for c in active
        if c.previous > ZERO
        and percent(c.recent - c.previous, c.previous) >= RISE_PERCENT
        and percent(c.recent, total) >= STRONG_CATEGORY_SHARE
    ]
    # with a single category there is nothing to choose between
    if len(active) > 1 and rising:
        best = max(rising, key=lambda c: (c.recent - c.previous, c.name))
        growth = percent(best.recent - best.previous, best.previous)
        name = best.name.replace("_", " ").lower()
        return Advice(
            "FOCUS_STRONG_CATEGORY",
            REVENUE,
            OPPORTUNITY,
            f"Put more effort into {name}",
            "This income category is growing and already brings in a good part of the sales.",
            f"It grew {growth}% compared with the 3 months before.",
            "Revenue may go up if the demand continues.",
            "MEDIUM",
            "Check the margin and capacity first, then offer more of it to existing customers.",
            "MEDIUM",
            Evidence("Growth of this category", growth, "percent"),
            (_money("Last 3 months", best.recent), _money("3 months before", best.previous)),
        )

    quiet = [c for c in data.customers if c.previous > ZERO and c.recent == ZERO]
    if quiet:
        lost = sum((c.previous for c in quiet), ZERO)
        before = sum((c.previous for c in data.customers), ZERO)
        share = percent(lost, before)
        largest = max(quiet, key=lambda c: (c.previous, c.name))
        return Advice(
            "WIN_BACK_CUSTOMERS",
            REVENUE,
            OPPORTUNITY,
            "Contact customers who have gone quiet",
            "These customers paid in the 3 months before but not in the last 3 months.",
            f"They brought in {share}% of the customer receipts in the earlier 3 months.",
            "Revenue may go up if some of them order again.",
            _by_share(share, 40, 15),
            "Call them, starting with the largest. Check first if they have unpaid invoices.",
            # no receipt can also mean a late payer
            "MEDIUM",
            Evidence("Customers without a recent payment", len(quiet), "count"),
            (
                _money("Received from them in the earlier 3 months", lost),
                Evidence("Largest of them", largest.name, "text"),
            ),
        )

    growing = [
        c
        for c in data.customers
        if c.previous > ZERO and percent(c.recent - c.previous, c.previous) >= RISE_PERCENT
    ]
    if growing:
        best = max(growing, key=lambda c: (c.recent - c.previous, c.name))
        growth = percent(best.recent - best.previous, best.previous)
        return Advice(
            "GROW_WITH_CUSTOMERS",
            REVENUE,
            OPPORTUNITY,
            f"Build on the growth with {best.name}",
            "This customer paid more than before, which may show rising demand.",
            f"Receipts from this customer rose {growth}%.",
            "Revenue may go up if the demand continues.",
            "LOW",
            "Ask about upcoming needs and agree payment terms before taking larger orders.",
            "MEDIUM",
            Evidence("Rise in receipts", growth, "percent"),
            (_money("Last 3 months", best.recent), _money("3 months before", best.previous)),
        )
    return None


def _expenses(data: GrowthInputs) -> Advice | None:
    rising = rising_categories(data.rescue)
    if rising:
        top = rising[0]
        rise = top.recent - top.previous
        name = top.category.replace("_", " ").lower()
        growth = percent(rise, top.previous)
        return Advice(
            "REVIEW_RISING_COST",
            EXPENSES,
            WARNING,
            f"Find out why spending on {name} went up",
            "This cost rose more than the others in the last 3 months.",
            "There was no spending on it in the 3 months before."
            if growth is None
            else f"It rose {growth}% compared with the 3 months before.",
            "Expenses may go down if the rise was not needed.",
            "MEDIUM",
            "Open the transactions of this category and compare prices with another supplier.",
            "MEDIUM",
            _money("Rise in 3 months", rise),
            (_money("Last 3 months", top.recent), _money("3 months before", top.previous)),
        )

    ratio = cost_ratio(data.rescue.radar)
    if not data.months or ratio is None or ratio < HIGH_COST_RATIO:
        return None
    totals = {
        line: sum((m.costs[line] for m in data.months), ZERO) for line in data.months[0].costs
    }
    line = max(totals, key=lambda key: (totals[key], key))
    share = percent(totals[line], sum(totals.values(), ZERO))
    if share is None:
        return None
    return Advice(
        "REVIEW_LARGEST_COST",
        EXPENSES,
        OPPORTUNITY,
        f"Review the largest cost: {LINE_LABELS[line].lower()}",
        "Even a small change in the largest cost matters more than cutting small ones.",
        f"It makes up {share}% of operating expenses, and all expenses are {ratio}% of revenue.",
        "Expenses may go down.",
        "MEDIUM",
        "Check what this cost brings in and which part of it can be changed. The records do not "
        "show what is essential.",
        "MEDIUM",
        Evidence("Expenses compared with revenue", ratio, "percent"),
        (_money(f"{LINE_LABELS[line]}, last 3 months", totals[line]),),
    )


def _collections(data: GrowthInputs) -> Advice | None:
    side = data.health.receivables
    if side.overdue <= ZERO:
        return None
    severity = data.radar.by_key[stress.OVERDUE_RECEIVABLES].severity
    serious = severity in (stress.HIGH, stress.CRITICAL)
    delay = data.radar.by_key[stress.PAYMENT_DELAYS].value
    return Advice(
        "COLLECT_OVERDUE_INVOICES",
        COLLECTIONS,
        WARNING if serious else OPPORTUNITY,
        "Collect overdue customer invoices and tighten payment terms",
        "The goods or services are already delivered, so this is the closest source of cash.",
        f"{percent(side.overdue, side.outstanding)}% of what customers owe is past its due date.",
        "Cash in may go up and receivables may go down.",
        BY_SEVERITY.get(severity, "MEDIUM"),
        "Work through the list in Cashflow Rescue and ask for part payment on new orders.",
        "HIGH",
        _money("Overdue customer invoices", side.overdue),
        (
            _money("All unpaid customer invoices", side.outstanding),
            *(() if delay is None else (Evidence("Average days late", delay, "days"),)),
        ),
    )


def _working_capital(data: GrowthInputs) -> Advice | None:
    item = data.radar.by_key[stress.WORKING_CAPITAL]
    if item.severity not in (stress.MODERATE, stress.HIGH, stress.CRITICAL):
        return None
    return Advice(
        "BALANCE_PAYMENT_DATES",
        WORKING_CAPITAL,
        WARNING,
        "Bring supplier and customer payment dates closer together",
        "Supplier bills are larger than the customer payments that are likely to come in.",
        item.explanation,
        "Pressure on working capital may go down.",
        BY_SEVERITY[item.severity],
        "Ask suppliers for longer terms and invoice customers as soon as work is delivered.",
        "MEDIUM",
        Evidence("Supplier share of open bills and invoices", item.value, "percent"),
        item.evidence,
    )


def _inventory(data: GrowthInputs) -> Advice | None:
    items = data.rescue.slow_items
    value = sum((i.value for i in items), ZERO)
    recent = data.rescue.radar.recent
    share = None if recent is None else percent(value, recent.expenses / 3)
    if value <= ZERO or (share is not None and share < stress.MATERIAL_SHARE * HUNDRED):
        return None
    largest = max(items, key=lambda i: (i.value, i.name))
    return Advice(
        "FREE_UP_SLOW_STOCK",
        INVENTORY,
        OPPORTUNITY,
        "Free up money tied in slow stock",
        "Items without a sale in the last 90 days take up space and money.",
        "The value of this stock cannot be stated against monthly expenses."
        if share is None
        else f"Its cost equals {share}% of average monthly expenses.",
        "Inventory cost may go down and some cash may come in.",
        _by_share(share, 100, 25),
        "Stop reordering these items and consider a discount or a bundle.",
        "MEDIUM",
        _money("Slow stock at cost", value),
        (
            Evidence("Items", len(items), "count"),
            Evidence("Largest item", largest.name, "text"),
            _money("Its value at cost", largest.value),
        ),
    )


def _debt(data: GrowthInputs) -> Advice | None:
    behind = [loan for loan in data.rescue.loans if loan.behind]
    metric = data.health_result.metrics["debt_service_cover"]
    cover = metric.value
    if behind or cover_level(cover) == stress.HIGH:
        return Advice(
            "REDUCE_DEBT_PRESSURE",
            DEBT,
            WARNING,
            "Sort out current loans before borrowing more",
            "A new loan would add instalments the business may not be able to pay.",
            f"{len(behind)} open loans are overdue or past a payment date."
            if behind
            else metric.detail,
            "Debt pressure may go down.",
            "HIGH",
            "Ask the lender about new terms and test any new loan in the simulation first.",
            "HIGH" if behind else "MEDIUM",
            Evidence("Loans behind", len(behind), "count")
            if behind
            else Evidence("Profit compared with instalments", cover, "times"),
            metric.evidence,
        )
    profit = data.health_result.metrics["operating_margin"]
    margin = profit.value
    no_debt = not open_loans(data.health) and margin is not None and margin >= THIN_MARGIN
    if no_debt or cover_level(cover) == stress.LOW:
        return Advice(
            "EVALUATE_BORROWING",
            DEBT,
            OPPORTUNITY,
            "Check if a loan for growth would be affordable",
            "The records show an operating profit after current instalments. This is not a loan "
            "approval and a lender decides with its own checks.",
            "No open loan is recorded and the business makes an operating profit."
            if no_debt
            else metric.detail,
            "Revenue may go up if the money is used well, and debt goes up in any case.",
            "LOW",
            "Enter the amount, rate and tenure in the simulation and look at the instalment.",
            "MEDIUM",
            Evidence("Operating margin", margin, "percent")
            if no_debt
            else Evidence("Profit compared with instalments", cover, "times"),
            profit.evidence if no_debt else metric.evidence,
        )
    return None


def _profit(data: GrowthInputs) -> Advice | None:
    metric = data.health_result.metrics["operating_margin"]
    margin = metric.value
    if margin is None or margin >= THIN_MARGIN:
        return None
    loss = margin < ZERO
    return Advice(
        "CLOSE_LOSS" if loss else "IMPROVE_MARGIN",
        PROFIT,
        WARNING if loss else OPPORTUNITY,
        "Get operating costs below revenue" if loss else "Improve a thin operating margin",
        "Growth does not help while each month costs more than it brings in."
        if loss
        else "A small rise in costs would remove the profit.",
        metric.detail,
        "Operating profit may go up.",
        "MEDIUM" if not loss else "CRITICAL" if margin < DEEP_LOSS else "HIGH",
        "Compare the price and cost of each product or service, then test price and cost changes "
        "in the simulation.",
        "HIGH",
        Evidence("Operating margin", margin, "percent"),
        metric.evidence,
    )


def _cash(data: GrowthInputs) -> Advice | None:
    actual = data.radar.by_key[stress.NEGATIVE_CASH_FLOW]
    forecast = data.radar.by_key[stress.FORECAST_SHORTFALL]
    known = [i for i in (actual, forecast) if i.severity is not None]
    if not known:
        return None
    worst = max(known, key=lambda i: stress.SEVERITIES.index(i.severity))
    if worst.severity in (stress.MODERATE, stress.HIGH, stress.CRITICAL):
        return Advice(
            "STABILISE_CASH_FLOW",
            CASH,
            WARNING,
            "Stop the monthly cash shortfall first",
            "More money goes out than comes in. New spending would make the gap bigger.",
            worst.explanation,
            "Net cash flow may go up.",
            BY_SEVERITY[worst.severity],
            "Use Cashflow Rescue for the urgent steps before starting growth plans.",
            "MEDIUM" if worst is forecast else "HIGH",
            Evidence("Money out not covered", worst.value, "percent"),
            worst.evidence,
        )
    recent = data.rescue.radar.recent
    if recent is None or recent.inflow <= recent.outflow or worst.severity != stress.HEALTHY:
        return None
    return Advice(
        "BUILD_RESERVE",
        CASH,
        OPPORTUNITY,
        "Put part of the surplus aside",
        "More money came in than went out, which is a good time to build a reserve.",
        "A reserve covers late payments without borrowing.",
        "Cash flow may become more stable.",
        "LOW",
        "Decide on a fixed share of the monthly surplus and keep it in a separate account.",
        "MEDIUM",
        _money("Net cash in the last 3 months", recent.inflow - recent.outflow),
        actual.evidence,
    )


def advise(data: GrowthInputs) -> tuple[Advice, ...]:
    rules = (
        _revenue,
        _expenses,
        _collections,
        _working_capital,
        _inventory,
        _debt,
        _profit,
        _cash,
    )
    found = [item for item in (rule(data) for rule in rules) if item is not None]
    quality = data.health.quality.score
    if quality is not None and quality < stress.MINIMUM_QUALITY_SCORE:
        found = [
            Advice(
                **{
                    **item.__dict__,
                    "confidence": CONFIDENCE_STEPS[
                        max(CONFIDENCE_STEPS.index(item.confidence) - 1, 0)
                    ],
                }
            )
            for item in found
        ]
    return tuple(sorted(found, key=lambda i: (PRIORITIES.index(i.priority), i.area)))


def changed_advice(
    before: tuple[Advice, ...], after: tuple[Advice, ...]
) -> tuple[Advice, ...]:
    """Advice that is new in a scenario or more urgent than today.

    Stock, customers and single cost categories are not part of a scenario, so they are left out.
    """
    known = {item.code: PRIORITIES.index(item.priority) for item in before}
    return tuple(
        item
        for item in after
        if item.area in SCENARIO_AREAS
        and (item.code not in known or PRIORITIES.index(item.priority) < known[item.code])
    )
