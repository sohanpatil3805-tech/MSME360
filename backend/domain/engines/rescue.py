"""Cash recovery suggestions with a fixed priority formula. Pure Python, no AI model.

Every suggestion comes from a stored record or a measured change. An amount is what the
record says, not a promise that the money will be recovered.
"""

from __future__ import annotations

import hashlib
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal

from domain.engines import stress_config as config
from domain.engines.health import Evidence
from domain.engines.stress_config import SEVERITY_POINTS
from domain.engines.stress_radar import (
    HUNDRED,
    INSUFFICIENT_DATA,
    UNAVAILABLE,
    ZERO,
    RadarInputs,
    RadarResult,
    one_decimal,
    percent,
    severity_for,
)

ENGINE_VERSION = "cashflow-rescue-1.0.0"

DETECTED = "DETECTED"
NOT_DETECTED = "NOT_DETECTED"

COLLECTIONS = "COLLECTIONS"
PAYMENTS = "PAYMENTS"
COSTS = "COSTS"
INVENTORY = "INVENTORY"
CATEGORIES = (COLLECTIONS, PAYMENTS, COSTS, INVENTORY)

UNASSIGNED = "unassigned"
NOT_GUARANTEED = "This is not guaranteed."


@dataclass(frozen=True)
class OpenInvoice:
    id: str
    number: str
    party_id: str
    party_name: str
    due_date: date
    days_overdue: int
    outstanding: Decimal
    disputed: bool = False


@dataclass(frozen=True)
class LoanDue:
    id: str
    lender: str
    amount: Decimal | None
    next_date: date | None
    # total of the instalments due in the next 30 days, including a missed one
    due_soon: Decimal
    behind: bool


@dataclass(frozen=True)
class CategoryChange:
    category: str
    recent: Decimal
    previous: Decimal


@dataclass(frozen=True)
class SlowItem:
    id: str
    name: str
    value: Decimal
    last_sale: date | None


@dataclass(frozen=True)
class RescueInputs:
    as_of: date
    radar: RadarInputs
    receivables: tuple[OpenInvoice, ...] = ()
    payables: tuple[OpenInvoice, ...] = ()
    loans: tuple[LoanDue, ...] = ()
    categories: tuple[CategoryChange, ...] = ()
    slow_items: tuple[SlowItem, ...] = ()
    top_expenses: tuple[tuple[str, Decimal], ...] = ()
    quality_score: Decimal | None = None


@dataclass(frozen=True)
class Related:
    kind: str
    id: str
    label: str
    amount: Decimal | None = None
    detail: str = ""


@dataclass(frozen=True)
class Factor:
    key: str
    label: str
    score: Decimal
    weight: Decimal
    detail: str


@dataclass(frozen=True)
class Recommendation:
    id: str
    code: str
    category: str
    title: str
    description: str
    reason: str
    impact: str
    action: str
    confidence: str
    amount: Decimal | None = None
    due_date: date | None = None
    evidence: tuple[Evidence, ...] = ()
    related: tuple[Related, ...] = ()
    related_total: int = 0
    timing: tuple[Decimal, str] = (ZERO, "")
    # for grouped small invoices, so that adding them up does not push the group to the top
    scored_amount: Decimal | None = None
    factors: tuple[Factor, ...] = ()
    priority_score: Decimal = ZERO
    priority: str = config.LOW


@dataclass(frozen=True)
class Risk:
    code: str
    title: str
    status: str
    explanation: str
    severity: str | None = None
    evidence: tuple[Evidence, ...] = ()


@dataclass(frozen=True)
class Obligations:
    overdue_bills: Decimal
    bills_due_soon: Decimal
    loans_due_soon: Decimal
    # share of an average month's money in, None without recent transactions
    share_of_inflow: Decimal | None
    severity: str | None

    @property
    def total(self) -> Decimal:
        return self.overdue_bills + self.bills_due_soon + self.loans_due_soon


@dataclass(frozen=True)
class RescueResult:
    obligations: Obligations
    risks: tuple[Risk, ...]
    recommendations: tuple[Recommendation, ...]


def _money(label: str, value: Decimal) -> Evidence:
    return Evidence(label, value, "money")


def _total(invoices: Iterable[OpenInvoice]) -> Decimal:
    return sum((i.outstanding for i in invoices), ZERO)


def _overdue(invoices: Iterable[OpenInvoice]) -> list[OpenInvoice]:
    return [i for i in invoices if i.days_overdue > 0]


def _due_soon(invoices: Iterable[OpenInvoice]) -> list[OpenInvoice]:
    return [i for i in invoices if -30 <= i.days_overdue <= 0]


def _average_days(invoices: list[OpenInvoice]) -> int:
    weighted = sum((i.outstanding * i.days_overdue for i in invoices), ZERO)
    return int((weighted / _total(invoices)).to_integral_value())


def _plural(count: int, word: str) -> str:
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


def timing_overdue(days: int) -> tuple[Decimal, str]:
    score = min(HUNDRED, Decimal(50) + Decimal(days) * 50 / 180)
    return one_decimal(score), f"{_plural(days, 'day')} overdue on average"


def timing_due(days: int) -> tuple[Decimal, str]:
    return Decimal(50 - days), f"Due in {_plural(days, 'day')}"


def timing_level(severity: str) -> tuple[Decimal, str]:
    score = {config.CRITICAL: 80, config.HIGH: 60, config.MODERATE: 40}.get(severity, 20)
    return Decimal(score), f"No due date, based on a {severity.lower()} warning"


def _related(invoices: list[OpenInvoice]) -> tuple[Related, ...]:
    ordered = sorted(invoices, key=lambda i: (-i.outstanding, i.number))
    return tuple(
        Related(
            "invoice",
            i.id,
            i.number,
            i.outstanding,
            f"{_plural(i.days_overdue, 'day')} overdue"
            if i.days_overdue > 0
            else f"Due {i.due_date.isoformat()}",
        )
        for i in ordered[: config.MAX_RELATED]
    )


def _by_party(invoices: list[OpenInvoice]) -> list[list[OpenInvoice]]:
    groups: dict[str, list[OpenInvoice]] = defaultdict(list)
    for invoice in invoices:
        groups[invoice.party_id].append(invoice)
    return sorted(groups.values(), key=lambda g: (-_total(g), g[0].party_id))


def _invoice_evidence(invoices: list[OpenInvoice], label: str) -> tuple[Evidence, ...]:
    return (
        _money(label, _total(invoices)),
        Evidence("Invoices", len(invoices), "count"),
        Evidence("Average days overdue", _average_days(invoices), "days"),
        Evidence("Oldest, days overdue", max(i.days_overdue for i in invoices), "days"),
    )


def _collections(data: RescueInputs) -> list[Recommendation]:
    overdue = _overdue(data.receivables)
    disputed = [i for i in overdue if i.disputed]
    groups = _by_party([i for i in overdue if not i.disputed])
    named = [g for g in groups if g[0].party_id != UNASSIGNED][: config.MAX_CUSTOMERS]
    shown = {g[0].party_id for g in named}
    others = [i for g in groups if g[0].party_id not in shown for i in g]

    items = []
    for group in named:
        name = group[0].party_name
        repeated = len(group) > 1
        items.append(
            Recommendation(
                id=f"collect-{group[0].party_id}",
                code="COLLECT_FROM_CUSTOMER",
                category=COLLECTIONS,
                title=f"Collect overdue payment from {name}",
                description=(
                    f"{name} has {_plural(len(group), 'overdue invoice')} that you can follow up "
                    "together."
                ),
                reason=(
                    "This customer is late on more than one invoice, which looks like a pattern."
                    if repeated
                    else "The due date has passed and the invoice is not fully paid."
                ),
                impact=f"Up to the overdue amount if the customer pays in full. {NOT_GUARANTEED}",
                action=(
                    "Call the customer, agree a written payment plan with dates and pause new "
                    "credit until the first payment arrives."
                    if repeated
                    else "Call the customer, confirm the invoice was received and get a payment "
                    "date."
                ),
                confidence="HIGH",
                amount=_total(group),
                due_date=min(i.due_date for i in group),
                evidence=_invoice_evidence(group, "Overdue amount"),
                related=(Related("customer", group[0].party_id, name), *_related(group)),
                related_total=len(group) + 1,
                timing=timing_overdue(_average_days(group)),
            )
        )
    if others:
        items.append(
            Recommendation(
                id="collect-others",
                code="COLLECT_OTHER_INVOICES",
                category=COLLECTIONS,
                title=f"Follow up on {_plural(len(others), 'other overdue invoice')}",
                description="Smaller overdue balances and invoices without a linked customer.",
                reason="The due dates have passed and these invoices are not fully paid.",
                impact=f"Up to the overdue amount if all are paid in full. {NOT_GUARANTEED}",
                action="Send a payment reminder for each invoice, starting with the largest.",
                confidence="HIGH",
                amount=_total(others),
                due_date=min(i.due_date for i in others),
                evidence=_invoice_evidence(others, "Overdue amount"),
                related=_related(others),
                related_total=len(others),
                timing=timing_overdue(_average_days(others)),
                scored_amount=max(i.outstanding for i in others),
            )
        )
    if disputed:
        items.append(
            Recommendation(
                id="resolve-disputes",
                code="RESOLVE_DISPUTES",
                category=COLLECTIONS,
                title=f"Settle {_plural(len(disputed), 'disputed invoice')}",
                description="These invoices are overdue and marked as disputed.",
                reason="A reminder will not help until the customer's objection is settled.",
                impact=f"Part or all of the amount, depending on the outcome. {NOT_GUARANTEED}",
                action="Find out what the customer disagrees with and correct or confirm the bill.",
                confidence="MEDIUM",
                amount=_total(disputed),
                due_date=min(i.due_date for i in disputed),
                evidence=_invoice_evidence(disputed, "Disputed amount"),
                related=_related(disputed),
                related_total=len(disputed),
                timing=timing_overdue(_average_days(disputed)),
            )
        )
    return items


def _collection_terms(radar: RadarResult) -> list[Recommendation]:
    delay = radar.by_key[config.PAYMENT_DELAYS]
    if delay.severity not in (config.MODERATE, config.HIGH, config.CRITICAL):
        return []
    return [
        Recommendation(
            id="improve-collection-terms",
            code="IMPROVE_COLLECTION_TERMS",
            category=COLLECTIONS,
            title="Shorten the time customers take to pay",
            description="Late payment is common across customers, not only on one invoice.",
            reason=delay.explanation,
            impact="Future invoices may be paid sooner. The amount cannot be worked out yet.",
            action=delay.rule.action,
            # the effect cannot be measured, so it should not come before a real invoice
            confidence="LOW",
            evidence=(Evidence("Average days late", delay.value, "days"), *delay.evidence),
            timing=timing_level(delay.severity),
        )
    ]


def measure_obligations(data: RescueInputs) -> Obligations:
    overdue = _total(_overdue(data.payables))
    due_soon = _total(_due_soon(data.payables))
    loans = sum((loan.due_soon for loan in data.loans), ZERO)
    share = None
    severity = None
    if data.radar.recent is not None:
        share = percent(overdue + due_soon + loans, data.radar.recent.inflow / 3)
        if share is not None:
            severity = severity_for(share, config.OBLIGATION_THRESHOLDS)
    return Obligations(overdue, due_soon, loans, share, severity)


def _payments(data: RescueInputs, obligations: Obligations) -> list[Recommendation]:
    items = []
    short = obligations.severity in (config.HIGH, config.CRITICAL)
    groups = _by_party(_overdue(data.payables))
    named = [g for g in groups if g[0].party_id != UNASSIGNED][: config.MAX_SUPPLIERS]
    shown = {g[0].party_id for g in named}
    others = [i for g in groups if g[0].party_id not in shown for i in g]
    for group in named:
        name = group[0].party_name
        if short:
            title = f"Agree a payment schedule with {name}"
            reason = (
                "Bills and instalments due within 30 days are more than an average month's "
                "money in, so paying everything at once may not be possible."
            )
            action = "Offer the supplier part payment now and fixed dates for the rest."
        else:
            title = f"Pay overdue bills to {name}"
            reason = "The due date has passed and one month's money in can cover what is due."
            action = "Pay the oldest bill first and confirm the new balance with the supplier."
        items.append(
            Recommendation(
                id=f"supplier-{group[0].party_id}",
                code="AGREE_SUPPLIER_SCHEDULE" if short else "PAY_SUPPLIER",
                category=PAYMENTS,
                title=title,
                description=(
                    f"{_plural(len(group), 'bill')} overdue. Suppliers are ordered by amount "
                    "because the records do not say which one the business depends on most."
                ),
                reason=reason,
                impact="Spreads or settles money you already owe. It does not bring in cash.",
                action=action,
                confidence="HIGH",
                amount=_total(group),
                due_date=min(i.due_date for i in group),
                evidence=_invoice_evidence(group, "Overdue amount"),
                related=(Related("supplier", group[0].party_id, name), *_related(group)),
                related_total=len(group) + 1,
                timing=timing_overdue(_average_days(group)),
            )
        )
    if others:
        items.append(
            Recommendation(
                id="supplier-others",
                code="REVIEW_OTHER_BILLS",
                category=PAYMENTS,
                title=f"Review {_plural(len(others), 'other overdue supplier bill')}",
                description="Smaller overdue bills and bills without a linked supplier.",
                reason="The due dates have passed and these bills are not fully paid.",
                impact="Settles money you already owe. It does not bring in cash.",
                action="Check each bill is correct, then pay the ones needed to keep deliveries.",
                confidence="HIGH",
                amount=_total(others),
                due_date=min(i.due_date for i in others),
                evidence=_invoice_evidence(others, "Overdue amount"),
                related=_related(others),
                related_total=len(others),
                timing=timing_overdue(_average_days(others)),
                scored_amount=max(i.outstanding for i in others),
            )
        )
    for loan in data.loans:
        if not loan.behind:
            continue
        items.append(
            Recommendation(
                id=f"loan-{loan.id}",
                code="TALK_TO_LENDER",
                category=PAYMENTS,
                title=f"Talk to {loan.lender} about the overdue loan",
                description="This loan is marked overdue or defaulted, or a payment date passed.",
                reason="Missed loan payments can add penalties and hurt future borrowing.",
                impact="May avoid more penalties. The lender decides on any new terms.",
                action="Contact the lender before the next payment date and ask about new terms.",
                confidence="HIGH",
                amount=loan.amount,
                due_date=loan.next_date,
                evidence=(_money("Instalment", loan.amount),) if loan.amount else (),
                related=(Related("loan", loan.id, loan.lender, loan.amount),),
                related_total=1,
                timing=timing_level(config.CRITICAL),
            )
        )

    upcoming = _due_soon(data.payables)
    loans = [loan for loan in data.loans if loan.due_soon > ZERO and not loan.behind]
    amount = _total(upcoming) + sum((loan.due_soon for loan in loans), ZERO)
    tight = obligations.severity not in (None, config.HEALTHY)
    if amount > ZERO and tight:
        dates = [i.due_date for i in upcoming] + [x.next_date for x in loans if x.next_date]
        first = min(dates)
        count = len(upcoming) + len(loans)
        rows = _related(upcoming) + tuple(
            Related("loan", x.id, x.lender, x.due_soon, f"Due {x.next_date.isoformat()}")
            for x in loans
        )
        items.append(
            Recommendation(
                id="upcoming-payments",
                code="PLAN_UPCOMING_PAYMENTS",
                category=PAYMENTS,
                title="Plan the payments due in the next 30 days",
                description=f"{_plural(count, 'payment')} not overdue yet.",
                reason=(
                    f"Everything due by then, with overdue bills, is "
                    f"{obligations.share_of_inflow}% of an average month's money in."
                ),
                impact="Fewer missed due dates. It does not bring in cash.",
                action="Put the dates in order and decide which payments must go out first.",
                confidence="HIGH",
                amount=amount,
                due_date=first,
                evidence=(
                    _money("Supplier bills due", _total(upcoming)),
                    _money("Loan instalments due", amount - _total(upcoming)),
                    _money("Overdue supplier bills", obligations.overdue_bills),
                ),
                related=rows[: config.MAX_RELATED],
                related_total=count,
                timing=timing_due(max((first - data.as_of).days, 0)),
            )
        )
    return items


def _name(category: str) -> str:
    return category.replace("_", " ").capitalize()


def _short_hash(text: str) -> str:
    # category names are free text, so they cannot go into a URL as they are
    return hashlib.sha256(text.encode()).hexdigest()[:12]


def cost_ratio(data: RadarInputs) -> Decimal | None:
    return None if data.recent is None else percent(data.recent.expenses, data.recent.revenue)


def rising_categories(data: RescueInputs) -> list[CategoryChange]:
    recent = data.radar.recent
    if recent is None:
        return []
    found = []
    for row in data.categories:
        rise = row.recent - row.previous
        large = rise >= recent.expenses * config.MATERIAL_SHARE
        fast = row.previous > ZERO and percent(rise, row.previous) >= config.EXPENSE_RISE_PERCENT
        if rise > ZERO and large and (fast or row.previous == ZERO):
            found.append(row)
    return sorted(found, key=lambda r: (r.previous - r.recent, r.category))


def _costs(data: RescueInputs) -> list[Recommendation]:
    items = []
    recent = data.radar.recent
    for row in rising_categories(data)[: config.MAX_CATEGORIES]:
        name = _name(row.category)
        rise = row.recent - row.previous
        change = percent(rise, row.previous)
        severity = config.MODERATE if change is None else severity_for(
            change, config.RULES[config.EXPENSE_GROWTH].thresholds
        )
        items.append(
            Recommendation(
                id=f"expense-{_short_hash(row.category)}",
                code="REVIEW_EXPENSE",
                category=COSTS,
                title=f"Review the rise in {name.lower()}",
                description=(
                    "The records do not say whether a cost is essential, so check it yourself."
                ),
                reason=(
                    "This category had no spending in the 3 months before."
                    if change is None
                    else f"Spending rose {change}% compared with the 3 months before."
                ),
                impact=(
                    f"Up to the monthly rise if spending returns to its old level. {NOT_GUARANTEED}"
                ),
                action="Open the transactions in this category and question each new cost.",
                confidence="MEDIUM",
                amount=rise / 3,
                evidence=(
                    _money("Last 3 months", row.recent),
                    _money("3 months before", row.previous),
                    _money("Rise per month", rise / 3),
                ),
                related=(Related("category", row.category, name, row.recent),),
                related_total=1,
                timing=timing_level(severity),
            )
        )
    ratio = cost_ratio(data.radar)
    if recent is not None and recent.expenses > recent.revenue:
        gap = (recent.expenses - recent.revenue) / 3
        level = (
            config.CRITICAL
            if ratio is None
            else severity_for(ratio, config.COST_RATIO_THRESHOLDS)
        )
        items.append(
            Recommendation(
                id="cost-gap",
                code="CLOSE_COST_GAP",
                category=COSTS,
                title="Bring monthly costs closer to revenue",
                description="Costs were higher than revenue over the last 3 complete months.",
                reason=(
                    "No revenue was recorded in the last 3 months."
                    if ratio is None
                    else f"Expenses were {ratio}% of revenue."
                ),
                impact=(
                    "The amount is the average monthly gap. Lower costs or higher sales would "
                    f"both reduce it. {NOT_GUARANTEED}"
                ),
                action="Start with the largest categories and pause costs that can wait.",
                confidence="MEDIUM",
                amount=gap,
                evidence=(
                    _money("Revenue, last 3 months", recent.revenue),
                    _money("Expenses, last 3 months", recent.expenses),
                    *(
                        _money(f"{name}, last 12 months", amount)
                        for name, amount in data.top_expenses
                    ),
                ),
                timing=timing_level(level),
            )
        )
    return items


def _inventory(data: RescueInputs) -> list[Recommendation]:
    items = sorted(data.slow_items, key=lambda i: (-i.value, i.name))
    total = sum((i.value for i in items), ZERO)
    recent = data.radar.recent
    small = recent is not None and total < recent.expenses / 3 * config.MATERIAL_SHARE
    if total == ZERO or small:
        return []
    return [
        Recommendation(
            id="slow-stock",
            code="REVIEW_SLOW_STOCK",
            category=INVENTORY,
            title=f"Review {_plural(len(items), 'stock item')} with no recent sale",
            description="Money is tied up in stock that has not sold for 90 days or more.",
            reason="No sale movement was recorded for these items in the last 90 days.",
            impact=(
                "The amount is the stock value at cost. The selling price may be lower. "
                f"{NOT_GUARANTEED}"
            ),
            action="Check the stock, stop reordering these items and consider a discount.",
            confidence="MEDIUM",
            amount=total,
            evidence=(
                _money("Stock value at cost", total),
                Evidence("Items", len(items), "count"),
            ),
            related=tuple(
                Related(
                    "inventory_item",
                    i.id,
                    i.name,
                    i.value,
                    f"Last sale {i.last_sale.isoformat()}" if i.last_sale else "No sale recorded",
                )
                for i in items[: config.MAX_RELATED]
            ),
            related_total=len(items),
            timing=timing_level(config.MODERATE),
        )
    ]


def cash_pressure(radar: RadarResult) -> Decimal | None:
    keys = (config.NEGATIVE_CASH_FLOW, config.FORECAST_SHORTFALL)
    found = [radar.by_key[k].severity for k in keys if radar.by_key[k].severity]
    return max((SEVERITY_POINTS[s] for s in found), default=None)


def prioritise(
    item: Recommendation,
    monthly_expenses: Decimal | None,
    pressure: Decimal | None,
    quality_score: Decimal | None = None,
) -> Recommendation:
    """Weighted average of the factors that are known, lowered when confidence is lower."""
    weights = config.PRIORITY_WEIGHTS
    score, detail = item.timing
    factors = [Factor("timing", "Timing", score, weights["timing"], detail)]
    amount = item.scored_amount or item.amount
    if amount is not None and monthly_expenses:
        share = percent(amount, monthly_expenses)
        subject = "Largest invoice is" if item.scored_amount else "Equal to"
        factors.append(
            Factor(
                "amount",
                "Amount",
                min(share, HUNDRED),
                weights["amount"],
                f"{subject} {share}% of average monthly expenses",
            )
        )
    if pressure is not None:
        factors.append(
            Factor(
                "cash_pressure",
                "Cash pressure",
                pressure,
                weights["cash_pressure"],
                "Worse of the cash flow and forecast warnings",
            )
        )
    confidence = item.confidence
    if quality_score is not None and quality_score < config.MINIMUM_QUALITY_SCORE:
        confidence = {"HIGH": "MEDIUM"}.get(confidence, "LOW")
    total = sum((f.score * f.weight for f in factors), ZERO)
    average = total / sum((f.weight for f in factors), ZERO)
    final = one_decimal(average * config.CONFIDENCE_FACTORS[confidence])
    priority = next(name for name, minimum in config.PRIORITY_MINIMUMS if final >= minimum)
    return replace(
        item,
        factors=tuple(factors),
        confidence=confidence,
        priority_score=final,
        priority=priority,
    )


def _risk(
    code: str,
    title: str,
    severity: str | None,
    explanation: str,
    evidence: tuple[Evidence, ...] = (),
    missing: str = INSUFFICIENT_DATA,
) -> Risk:
    if severity is None:
        return Risk(code, title, missing, explanation)
    status = NOT_DETECTED if severity == config.HEALTHY else DETECTED
    return Risk(code, title, status, explanation, severity, evidence)


def _risks(
    data: RescueInputs, radar: RadarResult, obligations: Obligations
) -> tuple[Risk, ...]:
    def from_radar(code: str, title: str, key: str) -> Risk:
        item = radar.by_key[key]
        return _risk(code, title, item.severity, item.explanation, item.evidence)

    share = obligations.share_of_inflow
    now = data.radar.receivables.outstanding
    before = data.radar.receivables_before
    growth = None if before is None else percent(now - before.outstanding, before.outstanding)
    rising = rising_categories(data)
    comparable = data.radar.recent is not None and data.radar.previous is not None
    ratio = cost_ratio(data.radar)
    return (
        _risk(
            "LOW_CASH_BALANCE",
            "Low available cash",
            None,
            "The bank balance is not stored, so available cash cannot be checked.",
            missing=UNAVAILABLE,
        ),
        from_radar(
            "NEGATIVE_PROJECTED_CASH_FLOW",
            "Negative projected cash flow",
            config.FORECAST_SHORTFALL,
        ),
        _risk(
            "UPCOMING_CASH_SHORTAGE",
            "Upcoming payments may not be covered",
            obligations.severity,
            "Money in during each of the last 3 complete months is needed for this check."
            if share is None
            else f"Overdue bills and payments due in 30 days are {share}% of an average month's "
            "money in. Salaries, rent and other running costs come on top.",
            (
                _money("Overdue supplier bills", obligations.overdue_bills),
                _money("Supplier bills due in 30 days", obligations.bills_due_soon),
                _money("Loan instalments due in 30 days", obligations.loans_due_soon),
            ),
        ),
        from_radar("OVERDUE_INVOICES", "Overdue customer invoices", config.OVERDUE_RECEIVABLES),
        _risk(
            "INCREASING_RECEIVABLES",
            "Increasing receivables",
            None if growth is None else severity_for(growth, config.RECEIVABLE_GROWTH_THRESHOLDS),
            "The balance 90 days ago could not be worked out from the records."
            if growth is None
            else f"Unpaid customer invoices changed by {growth}% in 90 days.",
            ()
            if before is None
            else (
                _money("Unpaid now", now),
                _money("Unpaid 90 days ago", before.outstanding),
            ),
        ),
        from_radar("HIGH_PAYABLES", "High outstanding payables", config.PAYABLE_PRESSURE),
        from_radar("DELAYED_PAYMENTS", "Delayed customer payments", config.PAYMENT_DELAYS),
        _risk(
            "UNUSUAL_EXPENSE_INCREASE",
            "Unusual expense increases",
            None if not comparable else config.MODERATE if rising else config.HEALTHY,
            "Transactions are needed in each of the last 6 complete months to compare them."
            if not comparable
            else f"{len(rising)} expense categories rose by 25% or more."
            if rising
            else "No expense category rose by 25% or more by a large amount.",
            tuple(
                _money(f"{_name(r.category)}, rise in 3 months", r.recent - r.previous)
                for r in rising[: config.MAX_CATEGORIES]
            ),
        ),
        _risk(
            "HIGH_COST_RATIO",
            "High expenses compared with revenue",
            None if ratio is None else severity_for(ratio, config.COST_RATIO_THRESHOLDS),
            "Revenue in the last 3 complete months is needed for this check."
            if ratio is None
            else f"Expenses were {ratio}% of revenue in the last 3 months.",
            ()
            if ratio is None
            else (
                _money("Revenue, last 3 months", data.radar.recent.revenue),
                _money("Expenses, last 3 months", data.radar.recent.expenses),
            ),
        ),
    )


def build_rescue(data: RescueInputs, radar: RadarResult) -> RescueResult:
    obligations = measure_obligations(data)
    recent = data.radar.recent
    monthly_expenses = recent.expenses / 3 if recent is not None else None
    pressure = cash_pressure(radar)
    items = [
        *_collections(data),
        *_collection_terms(radar),
        *_payments(data, obligations),
        *_costs(data),
        *_inventory(data),
    ]
    ranked = [prioritise(i, monthly_expenses, pressure, data.quality_score) for i in items]
    ranked.sort(key=lambda r: (-r.priority_score, -(r.amount or ZERO), r.id))
    return RescueResult(obligations, _risks(data, radar, obligations), tuple(ranked))
