"""What-if simulation of a business. Pure Python, it works on copies and saves nothing.

A month is described by the same lines before and after a change, so one function can restate
both the forecast and the recorded months used for the scores.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from decimal import Decimal

from domain.engines.health import (
    HealthInputs,
    InvoiceSide,
    LoanRecord,
    MonthRecord,
    monthly_debt_service,
    open_loans,
)
from domain.engines.stress_config import CRITICAL, HIGH, LOW, MODERATE
from domain.engines.stress_radar import (
    HUNDRED,
    ZERO,
    Balance,
    Delay,
    Forecast,
    PeriodTotals,
    RadarInputs,
    one_decimal,
    percent,
)
from domain.money import quantize_money

ENGINE_VERSION = "digital-twin-1.0.0"

MATERIALS = "materials"
SALARIES = "salaries"
UTILITIES = "utilities"
LOGISTICS = "logistics"
OTHER = "other"
COST_LINES = (MATERIALS, SALARIES, UTILITIES, LOGISTICS, OTHER)
LINE_LABELS = {
    MATERIALS: "Materials and stock purchases",
    SALARIES: "Salaries",
    UTILITIES: "Utilities",
    LOGISTICS: "Logistics",
    OTHER: "Other operating costs",
}
# only these follow the sales level, all other costs are treated as fixed
VARIABLE_LINES = (MATERIALS,)

HORIZONS = (3, 6, 12)
DAYS_PER_MONTH = 30

# operating profit / repayments. Below 1 the profit does not cover the instalments.
COVER_LEVELS = ((Decimal("1"), HIGH), (Decimal("1.5"), MODERATE))

UP, DOWN, SAME = "UP", "DOWN", "SAME"
BETTER, WORSE, NEUTRAL = "BETTER", "WORSE", "NEUTRAL"


@dataclass(frozen=True)
class NewLoan:
    amount: Decimal
    annual_rate: Decimal
    months: int


@dataclass(frozen=True)
class Scenario:
    revenue_percent: Decimal = ZERO
    expense_percent: Decimal = ZERO
    # a line listed here uses its own percentage in place of expense_percent
    line_percents: dict[str, Decimal] = field(default_factory=dict)
    delay_days: int = 0
    loan: NewLoan | None = None

    def is_baseline(self) -> bool:
        return self == Scenario() or (
            not self.revenue_percent
            and not self.expense_percent
            and not any(self.line_percents.values())
            and not self.delay_days
            and self.loan is None
        )

    def percent_for(self, line: str) -> Decimal:
        return self.line_percents.get(line, self.expense_percent)


@dataclass(frozen=True)
class Instalment:
    number: int
    payment: Decimal
    interest: Decimal
    principal: Decimal
    balance: Decimal


@dataclass(frozen=True)
class LoanPlan:
    loan: NewLoan
    emi: Decimal
    total_interest: Decimal
    total_repayment: Decimal
    instalments: tuple[Instalment, ...]


@dataclass(frozen=True)
class TwinMonth:
    """Revenue is what was sold. Receipts are the part of it that arrives in this month."""

    period: str
    revenue: Decimal
    receipts: Decimal
    costs: dict[str, Decimal]
    other_inflow: Decimal = ZERO
    loan_repayments: Decimal = ZERO
    non_operating: Decimal = ZERO
    loan_received: Decimal = ZERO
    new_repayment: Decimal = ZERO

    @property
    def expenses(self) -> Decimal:
        return sum(self.costs.values(), ZERO)

    @property
    def profit(self) -> Decimal:
        return self.revenue - self.expenses

    @property
    def debt(self) -> Decimal:
        return self.loan_repayments + self.new_repayment

    @property
    def inflow(self) -> Decimal:
        return self.receipts + self.other_inflow + self.loan_received

    @property
    def outflow(self) -> Decimal:
        return self.expenses + self.debt + self.non_operating

    @property
    def net(self) -> Decimal:
        return self.inflow - self.outflow

    @property
    def net_without_loan_money(self) -> Decimal:
        return self.net - self.loan_received


@dataclass(frozen=True)
class Projection:
    months: tuple[TwinMonth, ...]
    # money that customers pay only after the last month shown
    deferred: Decimal = ZERO

    def total(self, name: str) -> Decimal:
        return sum((getattr(m, name) for m in self.months), ZERO)

    def running(self, name: str = "net") -> list[Decimal]:
        total = ZERO
        rows = []
        for month in self.months:
            total += getattr(month, name)
            rows.append(total)
        return rows

    @property
    def cash_needed(self) -> Decimal:
        """Deepest point of the added up cash movement, without new loan money."""
        return max(-min(self.running("net_without_loan_money"), default=ZERO), ZERO)


@dataclass(frozen=True)
class Baseline:
    """Current balances are None when no invoice of that kind is recorded."""

    projection: Projection
    confidence: str
    # share of sales receipts that customers pay against invoices, 0 to 1
    credit_share: Decimal
    receivables: Decimal | None
    payables: Decimal | None


@dataclass(frozen=True)
class ComparisonRow:
    key: str
    label: str
    baseline: Decimal | None
    scenario: Decimal | None
    basis: str
    good_when: str | None

    @property
    def difference(self) -> Decimal | None:
        if self.baseline is None or self.scenario is None:
            return None
        return self.scenario - self.baseline

    @property
    def percent(self) -> Decimal | None:
        # a percentage of zero or of a loss would be misleading
        if self.difference is None or self.baseline <= ZERO:
            return None
        return one_decimal(self.difference / self.baseline * HUNDRED)

    @property
    def direction(self) -> str | None:
        if self.difference is None:
            return None
        return UP if self.difference > ZERO else DOWN if self.difference < ZERO else SAME

    @property
    def effect(self) -> str | None:
        if self.direction is None:
            return None
        if self.direction == SAME or self.good_when is None:
            return NEUTRAL
        return BETTER if self.direction == self.good_when else WORSE


@dataclass(frozen=True)
class Contribution:
    key: str
    label: str
    net_cash: Decimal
    profit: Decimal
    explanation: str


@dataclass(frozen=True)
class ScenarioWarning:
    code: str
    title: str
    severity: str
    explanation: str


def plan_loan(loan: NewLoan) -> LoanPlan:
    """EMI = P x r x (1+r)^n / ((1+r)^n - 1), with r as the monthly rate.

    Each instalment is rounded to paise and the last one clears what is left.
    """
    rate = loan.annual_rate / HUNDRED / 12
    if rate == ZERO:
        emi = quantize_money(loan.amount / loan.months)
    else:
        growth = (1 + rate) ** loan.months
        emi = quantize_money(loan.amount * rate * growth / (growth - 1))
    balance = loan.amount
    rows = []
    for number in range(1, loan.months + 1):
        interest = quantize_money(balance * rate)
        principal = balance if number == loan.months else min(emi - interest, balance)
        balance -= principal
        rows.append(Instalment(number, principal + interest, interest, principal, balance))
    interest = sum((r.interest for r in rows), ZERO)
    return LoanPlan(loan, emi, interest, loan.amount + interest, tuple(rows))


def split_costs(
    projected_outflow: Decimal, debt: Decimal, history: Iterable[dict[str, Decimal]]
) -> tuple[dict[str, Decimal], Decimal, Decimal]:
    """Share a projected outflow between the cost lines. Returns costs, debt and non-operating.

    The parts always add up to the forecast, so there is no second forecast.
    """
    debt = min(quantize_money(debt), projected_outflow)
    left = projected_outflow - debt
    totals: dict[str, Decimal] = {}
    for month in history:
        for line, amount in month.items():
            totals[line] = totals.get(line, ZERO) + amount
    whole = sum(totals.values(), ZERO)
    if whole <= ZERO:
        return {**dict.fromkeys(COST_LINES, ZERO), OTHER: left}, debt, ZERO
    parts = {line: quantize_money(left * amount / whole) for line, amount in totals.items()}
    largest = max(parts, key=lambda line: (parts[line], line))
    parts[largest] += left - sum(parts.values(), ZERO)
    costs = {line: parts.get(line, ZERO) for line in COST_LINES}
    return costs, debt, parts.get("non_operating", ZERO)


def _change(amount: Decimal, change: Decimal) -> Decimal:
    return quantize_money(amount * (HUNDRED + change) / HUNDRED) if change else amount


def shift_receipts(
    receipts: list[Decimal], days: int, credit_share: Decimal
) -> tuple[list[Decimal], Decimal]:
    """Move the invoice part of each month's receipts later. Nothing is lost."""
    if not days or not credit_share:
        return receipts, ZERO
    whole, part = divmod(days, DAYS_PER_MONTH)
    arrived = [ZERO] * len(receipts)
    deferred = ZERO
    for index, amount in enumerate(receipts):
        credit = quantize_money(amount * credit_share)
        later = quantize_money(credit * part / DAYS_PER_MONTH)
        arrived[index] += amount - credit
        for target, money in ((index + whole, credit - later), (index + whole + 1, later)):
            if target < len(arrived):
                arrived[target] += money
            else:
                deferred += money
    return arrived, deferred


def apply_scenario(
    months: Iterable[TwinMonth],
    scenario: Scenario,
    credit_share: Decimal,
    plan: LoanPlan | None = None,
) -> Projection:
    """Each change is applied once, in this order: revenue, costs, payment delay, loan."""
    months = list(months)
    revenue = [_change(m.revenue, scenario.revenue_percent) for m in months]
    sold = [_change(m.receipts, scenario.revenue_percent) for m in months]
    receipts, deferred = shift_receipts(sold, scenario.delay_days, credit_share)
    rows = []
    for index, month in enumerate(months):
        costs = {}
        for line, amount in month.costs.items():
            if line in VARIABLE_LINES:
                amount = _change(amount, scenario.revenue_percent)
            costs[line] = _change(amount, scenario.percent_for(line))
        received = payment = ZERO
        if plan is not None:
            # the money arrives in the first month and the first instalment is a month later
            received = plan.loan.amount if index == 0 else ZERO
            if 1 <= index <= len(plan.instalments):
                payment = plan.instalments[index - 1].payment
        rows.append(
            replace(
                month,
                revenue=revenue[index],
                receipts=receipts[index],
                costs=costs,
                loan_received=received,
                new_repayment=payment,
            )
        )
    return Projection(tuple(rows), deferred)


def compare(baseline: Baseline, scenario: Projection) -> tuple[ComparisonRow, ...]:
    before = baseline.projection

    def flow(key: str, label: str, name: str, good_when: str | None) -> ComparisonRow:
        return ComparisonRow(
            key, label, before.total(name), scenario.total(name), "FORECAST", good_when
        )

    receivables = baseline.receivables
    # borrowed money has to be paid back, so more cash from a loan is not called better
    cash_is_good = None if scenario.total("loan_received") else UP
    return (
        flow("revenue", "Revenue", "revenue", UP),
        flow("expenses", "Operating expenses", "expenses", DOWN),
        flow("operating_profit", "Estimated operating profit", "profit", UP),
        flow("cash_inflow", "Cash in", "inflow", cash_is_good),
        flow("cash_outflow", "Cash out", "outflow", DOWN),
        flow("net_cash_flow", "Net cash flow", "net", cash_is_good),
        flow(
            "net_cash_flow_without_loan",
            "Net cash flow without new loan money",
            "net_without_loan_money",
            UP,
        ),
        flow("loan_repayments", "Loan repayments", "debt", DOWN),
        ComparisonRow(
            "receivables",
            "Customers owe you",
            receivables,
            None if receivables is None else receivables + scenario.deferred,
            "TODAYS_BALANCE",
            DOWN,
        ),
        ComparisonRow(
            "payables",
            "You owe suppliers",
            baseline.payables,
            baseline.payables,
            "TODAYS_BALANCE",
            DOWN,
        ),
    )


def contributions(
    baseline: Baseline, scenario: Scenario, plan: LoanPlan | None
) -> tuple[Contribution, ...]:
    """Adds the changes one by one, so the parts add up to the full difference."""
    steps = [
        (
            "revenue",
            "Revenue change",
            Scenario(revenue_percent=scenario.revenue_percent),
            None,
            "Sales and the material purchases that follow them.",
        ),
        (
            "expenses",
            "Cost change",
            replace(scenario, delay_days=0, loan=None),
            None,
            "The cost percentages, on top of the revenue change.",
        ),
        (
            "payment_delay",
            "Later customer payments",
            replace(scenario, loan=None),
            None,
            "Money that arrives after the last month shown. It is late, not lost.",
        ),
        (
            "loan",
            "New loan",
            scenario,
            plan,
            "Loan money received minus the new instalments in these months.",
        ),
    ]
    found = []
    last = baseline.projection
    for key, label, step, loan_plan, text in steps:
        now = apply_scenario(
            baseline.projection.months, step, baseline.credit_share, loan_plan
        )
        cash = now.total("net") - last.total("net")
        profit = now.total("profit") - last.total("profit")
        if cash or profit:
            found.append(Contribution(key, label, cash, profit, text))
        last = now
    return tuple(found)


def debt_cover(projection: Projection, emi: Decimal = ZERO) -> Decimal | None:
    """Average monthly operating profit / monthly repayments, with a full new instalment."""
    count = len(projection.months)
    debt = projection.total("loan_repayments") / count + emi if count else ZERO
    if debt <= ZERO:
        return None
    return (projection.total("profit") / count / debt).quantize(Decimal("0.01"))


def cover_level(cover: Decimal | None) -> str | None:
    if cover is None:
        return None
    return next((level for limit, level in COVER_LEVELS if cover < limit), LOW)


def _negative_months(projection: Projection) -> int:
    return sum(1 for m in projection.months if m.net_without_loan_money < ZERO)


def find_warnings(
    baseline: Baseline, scenario: Projection, plan: LoanPlan | None
) -> tuple[ScenarioWarning, ...]:
    """Only what the scenario makes worse or adds, not problems that stay the same."""
    before = baseline.projection
    found = []
    profit_before, profit = before.total("profit"), scenario.total("profit")
    if profit < ZERO and profit < profit_before:
        new = profit_before >= ZERO
        found.append(
            ScenarioWarning(
                "OPERATING_LOSS",
                "The business would run at a loss" if new else "The operating loss would grow",
                CRITICAL if new else HIGH,
                "Operating expenses would be higher than revenue over these months."
                if new
                else "Expenses are already higher than revenue and the gap gets bigger.",
            )
        )
    more = _negative_months(scenario) - _negative_months(before)
    if more > 0:
        found.append(
            ScenarioWarning(
                "MORE_NEGATIVE_MONTHS",
                "More months with money going out faster than it comes in",
                HIGH,
                f"{_negative_months(scenario)} of {len(scenario.months)} months would be "
                f"negative, {more} more than in the baseline. New loan money is not counted.",
            )
        )
    if scenario.cash_needed > before.cash_needed:
        found.append(
            ScenarioWarning(
                "LARGER_CASH_GAP",
                "More cash would be needed to get through",
                HIGH,
                "The lowest point of the added up cash movement is deeper than in the baseline. "
                "New loan money is not counted. Check that your bank balance can cover it.",
            )
        )
    if plan is not None:
        level = cover_level(debt_cover(scenario, plan.emi))
        if level in (MODERATE, HIGH):
            found.append(
                ScenarioWarning(
                    "DEBT_PRESSURE",
                    "Loan instalments would be hard to pay",
                    level,
                    "The operating profit would not cover all loan instalments."
                    if level == HIGH
                    else "The operating profit would cover the instalments with little left over.",
                )
            )
        if scenario.total("net") >= ZERO > scenario.total("net_without_loan_money"):
            found.append(
                ScenarioWarning(
                    "LOAN_COVERS_GAP",
                    "The loan only covers the gap for now",
                    HIGH,
                    "Net cash flow is positive only because of the loan money. Without it more "
                    "goes out than comes in.",
                )
            )
    return tuple(found)


# hypothetical inputs for the Phase 18 and Phase 20 engines


def _restate(months: list[TwinMonth], scenario: Scenario, share: Decimal, emi: Decimal):
    # loan money is left out, otherwise borrowing would look like income
    result = apply_scenario(months, replace(scenario, loan=None), share)
    return [replace(m, new_repayment=emi) for m in result.months], result.deferred


def _later(side: InvoiceSide, amount: Decimal) -> InvoiceSide:
    return replace(side, outstanding=side.outstanding + amount, overdue=side.overdue + amount)


def _with_costs(inputs: HealthInputs, months: list[TwinMonth]) -> dict[str, object]:
    """Unpaid supplier bills grow with the costs.

    The health engine divides them by the monthly outflow. With today's bills, higher costs
    would look like an improvement.
    """
    spent = sum((m.expenses for m in inputs.months), ZERO)
    repaid = sum((m.loan_repayments for m in inputs.months), ZERO)
    if spent <= ZERO or spent <= repaid:
        return {}
    costs = sum((m.expenses for m in months), ZERO)
    whole = (costs + sum((m.debt for m in months), ZERO)) / spent
    side = inputs.payables
    return {
        "payables": replace(
            side, outstanding=side.outstanding * whole, overdue=side.overdue * whole
        ),
        "payables_due_soon": inputs.payables_due_soon * costs / (spent - repaid),
    }


def simulate_health(
    inputs: HealthInputs,
    months: list[TwinMonth],
    scenario: Scenario,
    share: Decimal,
    plan: LoanPlan | None,
) -> HealthInputs:
    """Every recorded month as it would look under the scenario."""
    if scenario.is_baseline():
        return inputs
    emi = plan.emi if plan else ZERO
    restated, _ = _restate(months, scenario, share, emi)
    _, late_money = _restate(months[-3:], scenario, share, emi)
    delay = inputs.collection_delay_days
    if delay is not None and late_money:
        delay += scenario.delay_days
    loans = inputs.loans
    if plan is not None:
        # Repayments without a loan record would be replaced by the new schedule, so the new
        # instalment is only counted through the recorded repayments then.
        only_recorded = existing_debt(inputs) > ZERO and not open_loans(inputs)
        frequency = "UNKNOWN" if only_recorded else "MONTHLY"
        # an unknown status keeps the new loan out of the share of overdue loans
        loans += (LoanRecord("UNKNOWN", plan.loan.amount, plan.emi, frequency),)
    return replace(
        inputs,
        months=tuple(
            MonthRecord(
                period=m.period,
                inflow=m.inflow,
                outflow=m.outflow,
                revenue=m.revenue,
                expenses=m.expenses + m.debt,
                loan_repayments=m.debt,
                purchases=m.costs[MATERIALS],
            )
            for m in restated
        ),
        receivables=_later(inputs.receivables, late_money),
        collection_delay_days=delay,
        loans=loans,
        **_with_costs(inputs, restated),
    )


def _later_delay(delay: Delay | None, signed: Decimal | None, days: int) -> Delay | None:
    """Only paid invoices move. Overdue ones are counted up to today either way."""
    if delay is None or delay.paid_average is None or signed is None:
        return delay
    paid = max(delay.paid_average, one_decimal(max(signed + days, ZERO)))
    if delay.open_average is None or delay.open_average == delay.paid_average:
        return replace(delay, average=max(delay.average, paid), paid_average=paid)
    open_part = (delay.average - delay.paid_average) / (delay.open_average - delay.paid_average)
    average = paid * (1 - open_part) + delay.open_average * open_part
    return Delay(one_decimal(max(average, delay.average)), paid, delay.open_average)


def simulate_radar(
    inputs: RadarInputs,
    signed_delay: Decimal | None,
    months: list[TwinMonth],
    scenario: Scenario,
    share: Decimal,
    plan: LoanPlan | None,
    projection: Projection | None,
) -> RadarInputs:
    """The last 3 months under the scenario. The 3 months before stay as recorded."""
    if scenario.is_baseline() or inputs.recent is None:
        return inputs
    emi = plan.emi if plan else ZERO
    recent, late_money = _restate(months[-3:], scenario, share, emi)
    forecast = inputs.forecast
    if forecast is not None and projection is not None:
        first = Projection(projection.months[:3])
        forecast = Forecast(
            first.total("inflow") - first.total("loan_received"),
            first.total("outflow"),
            forecast.confidence,
        )
    owed = inputs.receivables
    return replace(
        inputs,
        recent=PeriodTotals(
            revenue=sum((m.revenue for m in recent), ZERO),
            expenses=sum((m.expenses + m.debt for m in recent), ZERO),
            inflow=sum((m.inflow for m in recent), ZERO),
            outflow=sum((m.outflow for m in recent), ZERO),
        ),
        receivables=Balance(owed.outstanding + late_money, owed.overdue + late_money),
        collectable=inputs.collectable + late_money,
        delay=(
            _later_delay(inputs.delay, signed_delay, scenario.delay_days)
            if late_money
            else inputs.delay
        ),
        forecast=forecast,
    )


def existing_debt(inputs: HealthInputs) -> Decimal:
    return monthly_debt_service(inputs)[0] or ZERO


def credit_share(paid_on_invoices: Decimal, revenue: Decimal) -> Decimal:
    share = percent(paid_on_invoices, revenue)
    return ZERO if share is None else min(share, HUNDRED) / HUNDRED
