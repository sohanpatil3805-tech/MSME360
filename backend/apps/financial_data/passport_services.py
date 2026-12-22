"""Puts the existing results of a business together as one credit passport.

There is no scoring here. The Phase 18 assessment is included exactly as it was returned, and
the money totals come from the Phase 16 and 17 services. Nothing is saved.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from django.db.models import Count, Sum

from apps.businesses.models import (
    Business,
    EmployeeCountRange,
    IndustrySector,
    TurnoverRange,
)
from apps.financial_data.analytics_services import get_analytics_overview, monthly_average
from apps.financial_data.cashflow_services import get_payables_summary, get_receivables_summary
from apps.financial_data.health_services import get_financial_health
from apps.financial_data.models import LoanLiability, LoanStatus
from domain.money import quantize_money

DISCLAIMER = (
    "This passport is a summary of the business's own records. The financial health score in it "
    "is a rule-based self-assessment. It is not a credit rating, it is not approved by any bank "
    "or credit bureau, and it does not promise that a loan will be given."
)

AVAILABLE = "AVAILABLE"
PARTIAL = "PARTIAL"
UNAVAILABLE = "UNAVAILABLE"

# only groups the Phase 18 indicators for display, their severity is not changed
INDICATOR_KINDS = {
    "INSUFFICIENT_HISTORY": "MISSING_INFORMATION",
    "GAPS_IN_RECORDS": "MISSING_INFORMATION",
    "INCOMPLETE_RECORDS": "MISSING_INFORMATION",
    "UNRELIABLE_RECORDS": "MISSING_INFORMATION",
    "LIQUIDITY_SHORTAGE": "POTENTIAL_RISK",
    "HIGH_LOAN_OBLIGATIONS": "POTENTIAL_RISK",
    "CUSTOMER_CONCENTRATION_RISK": "POTENTIAL_RISK",
    "DECLINING_REVENUE": "FINANCIAL_WEAKNESS",
    "RISING_EXPENSE_PRESSURE": "FINANCIAL_WEAKNESS",
    "OPERATING_LOSS": "FINANCIAL_WEAKNESS",
    "DELAYED_CUSTOMER_PAYMENTS": "FINANCIAL_WEAKNESS",
    "HIGH_PAYABLE_BURDEN": "FINANCIAL_WEAKNESS",
    # sales may just not be entered yet
    "NO_REVENUE_RECORDED": "POTENTIAL_RISK",
    "NEGATIVE_CASH_FLOW_TREND": "FINANCIAL_WEAKNESS",
    "OVERDUE_LOANS": "FINANCIAL_WEAKNESS",
    "NEGATIVE_NET_CASH_FLOW": "FINANCIAL_WEAKNESS",
    "HIGH_OVERDUE_RECEIVABLES": "FINANCIAL_WEAKNESS",
}


def _profile_completeness(business: Business) -> dict[str, Any]:
    """Same checks as the profile completion shown on the dashboard."""
    checks = (
        ("Business name", business.business_name),
        ("Business type", business.business_type),
        ("Industry", business.industry != IndustrySector.OTHER),
        ("Registration type", business.registration_type),
        ("GSTIN or PAN", business.gstin or business.pan_hash),
        ("Address", business.address.strip()),
        ("City", business.city.strip()),
        ("State", business.state.strip()),
        ("Pincode", business.pincode.strip()),
        ("Establishment date", business.establishment_date),
        ("Annual turnover range", business.annual_turnover_range != TurnoverRange.UNDISCLOSED),
        ("Employee count range", business.employee_count_range != EmployeeCountRange.UNDISCLOSED),
    )
    missing = [label for label, filled in checks if not filled]
    percent = round((len(checks) - len(missing)) / len(checks) * 100)
    return {"percent": percent, "missing_fields": missing}


def _years_operating(established: date | None, as_of: date) -> int | None:
    if established is None or established > as_of:
        return None
    before_anniversary = (as_of.month, as_of.day) < (established.month, established.day)
    return as_of.year - established.year - int(before_anniversary)


def _business_profile(business: Business, as_of: date) -> dict[str, Any]:
    established = business.establishment_date
    # GSTIN, PAN and the street address stay on the profile page
    return {
        "business_name": business.business_name,
        "business_code": business.business_code,
        "business_type": business.get_business_type_display(),
        "industry": business.get_industry_display(),
        "registration_type": business.get_registration_type_display(),
        "gstin_recorded": bool(business.gstin),
        "pan_recorded": bool(business.pan_hash),
        "city": business.city or None,
        "state": business.state or None,
        "country": business.country or None,
        "establishment_date": established.isoformat() if established else None,
        "years_operating": _years_operating(established, as_of),
        "annual_turnover_range": (
            None
            if business.annual_turnover_range == TurnoverRange.UNDISCLOSED
            else business.get_annual_turnover_range_display()
        ),
        "employee_count_range": (
            None
            if business.employee_count_range == EmployeeCountRange.UNDISCLOSED
            else business.get_employee_count_range_display()
        ),
        "is_fictional": business.business_code.startswith("DEMO-"),
        "completeness": _profile_completeness(business),
    }


def _invoice_totals(summary: dict[str, Any]) -> dict[str, Any] | None:
    """Totals only. The summary also has party names and invoice numbers, which are left out."""
    if summary["invoice_count"] == 0:
        return None
    return {
        "invoice_count": summary["invoice_count"],
        "open_invoice_count": summary["open_invoice_count"],
        "total_billed": summary["total_billed"],
        "outstanding": summary["total_outstanding"],
        "overdue": summary["overdue_amount"],
        "status_counts": summary["status_counts"],
        "ageing": [
            {"bucket": row["bucket"], "amount": row["amount"], "count": row["count"]}
            for row in summary["ageing"]
        ],
    }


def _loan_totals(business: Business) -> dict[str, Any] | None:
    loans = LoanLiability.objects.filter(business=business)
    counts = {
        row["loan_status"]: row["count"]
        for row in loans.order_by().values("loan_status").annotate(count=Count("id"))
    }
    if not counts:
        return None
    open_loans = loans.exclude(loan_status=LoanStatus.CLOSED).aggregate(
        count=Count("id"), known=Count("outstanding_amount"), total=Sum("outstanding_amount")
    )
    return {
        "loan_count": sum(counts.values()),
        "open_loan_count": open_loans["count"],
        # None means no open loan has its balance filled in
        "outstanding": (
            str(quantize_money(open_loans["total"])) if open_loans["known"] else None
        ),
        "loans_without_balance": open_loans["count"] - open_loans["known"],
        "status_counts": counts,
    }


def _financial_summary(
    business: Business, period: dict[str, Any], as_of: date
) -> dict[str, Any]:
    overview = get_analytics_overview(
        business,
        date_from=period["date_from"],
        date_to=period["date_to"],
        reference_date=as_of,
    )
    recorded = overview["transaction_count"] > 0

    def total(key: str) -> str | None:
        return overview[key] if recorded else None

    def average(key: str) -> str | None:
        # the passport averages over the months that have records
        if not recorded:
            return None
        return str(monthly_average(Decimal(overview[key]), overview["months_with_data"]))

    return {
        "date_from": period["date_from"],
        "date_to": period["date_to"],
        "balances_as_of": period["balances_as_of"],
        "transaction_count": overview["transaction_count"],
        "months_with_data": overview["months_with_data"] if recorded else 0,
        "revenue": total("total_revenue"),
        "expenses": total("total_expenses"),
        "average_monthly_revenue": average("total_revenue"),
        "average_monthly_expenses": average("total_expenses"),
        "cash_inflow": total("total_inflows"),
        "cash_outflow": total("total_outflows"),
        "net_cash_movement": total("net_cash_movement"),
        "monthly_series": [
            {
                key: row[key]
                for key in (
                    "period",
                    "revenue",
                    "expenses",
                    "inflow",
                    "outflow",
                    "net_cash_flow",
                )
            }
            for row in overview["monthly_series"]
        ],
        "receivables": _invoice_totals(get_receivables_summary(business, as_of)),
        "payables": _invoice_totals(get_payables_summary(business, as_of)),
        "loans": _loan_totals(business),
        "notes": [
            "Expenses include loan repayments, same as on the Analytics page.",
            "Net cash movement is money in minus money out. It is not accounting profit and it "
            "is not a bank balance.",
            "Receivables, payables and loans are the balances stored today.",
        ],
    }


def _figure(label: str, value: Any, unit: str) -> dict[str, Any]:
    return {"label": label, "value": value, "unit": unit}


class _EvidenceBuilder:
    def __init__(self, summary: dict[str, Any], health: dict[str, Any]):
        self.summary = summary
        self.health = health
        self.metrics = {m["key"]: m for c in health["components"] for m in c["metrics"]}
        self.period = {"date_from": summary["date_from"], "date_to": summary["date_to"]}
        self.today = {"date_from": None, "date_to": summary["balances_as_of"]}

    def build(self) -> list[dict[str, Any]]:
        return [
            self._transactions(),
            self._revenue_and_expenses(),
            self._cash_movement(),
            self._from_metric(
                "revenue_trend",
                "Revenue trend",
                "revenue_growth",
                "Shows if sales are growing or falling over the period.",
            ),
            self._from_metric(
                "expense_trend",
                "Expense trend",
                "expense_pressure",
                "Shows if costs are growing faster than sales.",
            ),
            self._payment_history(),
            self._invoice_side(
                "receivables",
                "Outstanding receivables",
                "Customer invoices",
                "Money customers still owe. Overdue amounts may arrive late or not at all.",
            ),
            self._invoice_side(
                "payables",
                "Outstanding payables",
                "Supplier invoices",
                "Money the business still owes to suppliers.",
            ),
            self._loans(),
            self._data_quality(),
        ]

    def _item(self, key, title, source, period, availability, text, relevance, figures=()):
        return {
            "key": key,
            "title": title,
            "source": source,
            "period": period,
            "availability": availability,
            "summary": text,
            "relevance": relevance,
            "figures": list(figures),
        }

    def _transaction_availability(self) -> str:
        months = self.summary["months_with_data"]
        if months == 0:
            return UNAVAILABLE
        expected = self.health["data_completeness"]["months_expected"]
        return AVAILABLE if months >= expected else PARTIAL

    def _transactions(self):
        months = self.summary["months_with_data"]
        expected = self.health["data_completeness"]["months_expected"]
        count = self.summary["transaction_count"]
        text = (
            f"{count} transactions recorded in {months} of {expected} months."
            if count
            else "No transactions are recorded in this period."
        )
        return self._item(
            "transaction_history",
            "Transaction history",
            "Transactions",
            self.period,
            self._transaction_availability(),
            text,
            "A longer record gives a more dependable picture of the business.",
            [_figure("Transactions", count, "count"), _figure("Months with data", months, "count")]
            if count
            else [],
        )

    def _revenue_and_expenses(self):
        figures = []
        text = "No transactions are recorded in this period."
        if self.summary["revenue"] is not None:
            text = "Totals of recorded operating income and spending, also available by month."
            figures = [
                _figure("Revenue", self.summary["revenue"], "money"),
                _figure("Expenses", self.summary["expenses"], "money"),
                _figure(
                    "Average monthly revenue", self.summary["average_monthly_revenue"], "money"
                ),
                _figure(
                    "Average monthly expenses", self.summary["average_monthly_expenses"], "money"
                ),
            ]
        return self._item(
            "revenue_and_expenses",
            "Revenue and expenses",
            "Transactions",
            self.period,
            self._transaction_availability(),
            text,
            "Shows the size of the business and if sales cover its costs.",
            figures,
        )

    def _cash_movement(self):
        figures = []
        text = "No transactions are recorded in this period."
        if self.summary["net_cash_movement"] is not None:
            text = "Recorded money in and out, including loans and owner money."
            figures = [
                _figure("Cash in", self.summary["cash_inflow"], "money"),
                _figure("Cash out", self.summary["cash_outflow"], "money"),
                _figure("Net cash movement", self.summary["net_cash_movement"], "money"),
            ]
        return self._item(
            "cash_movement",
            "Cash inflow and outflow",
            "Transactions",
            self.period,
            self._transaction_availability(),
            text,
            "Bills and repayments are paid from cash, so steady inflow matters.",
            figures,
        )

    def _from_metric(self, key, title, metric_key, relevance, source="Transactions"):
        metric = self.metrics[metric_key]
        return self._item(
            key,
            title,
            source,
            self.period,
            UNAVAILABLE if metric["score"] is None else self._transaction_availability(),
            metric["explanation"],
            relevance,
            metric["evidence"],
        )

    def _payment_history(self):
        invoices = self.summary["receivables"]
        delay = self.metrics["collection_delay"]
        if invoices is None:
            availability, text, figures = UNAVAILABLE, "No customer invoices are recorded.", []
        else:
            paid = invoices["status_counts"].get("PAID", 0)
            availability = AVAILABLE if delay["score"] is not None else PARTIAL
            text = (
                f"{paid} of {invoices['invoice_count']} customer invoices are fully paid today. "
                f"{delay['explanation']}"
            )
            figures = [
                _figure("Fully paid invoices", paid, "count"),
                _figure("Customer invoices", invoices["invoice_count"], "count"),
                *delay["evidence"],
            ]
        return self._item(
            "invoice_payment_history",
            "Invoice payment history",
            "Customer invoices",
            self.period if delay["score"] is not None else self.today,
            availability,
            text,
            "Shows how dependably customers pay the business.",
            figures,
        )

    def _invoice_side(self, key, title, source, relevance):
        totals = self.summary[key]
        if totals is None:
            return self._item(
                key,
                title,
                source,
                self.today,
                UNAVAILABLE,
                f"No {source.lower()} are recorded.",
                relevance,
            )
        return self._item(
            key,
            title,
            source,
            self.today,
            AVAILABLE,
            f"{totals['open_invoice_count']} of {totals['invoice_count']} invoices are still open.",
            relevance,
            [
                _figure("Outstanding", totals["outstanding"], "money"),
                _figure("Overdue", totals["overdue"], "money"),
                _figure("Total billed", totals["total_billed"], "money"),
            ],
        )

    def _loans(self):
        relevance = "Existing repayments reduce how much more the business can safely borrow."
        loans = self.summary["loans"]
        if loans is None:
            return self._item(
                "loan_obligations",
                "Loan obligations",
                "Loans",
                self.today,
                UNAVAILABLE,
                "No loans are recorded. This does not prove that the business has no debt.",
                relevance,
            )
        text = f"{loans['open_loan_count']} of {loans['loan_count']} recorded loans are open."
        missing = loans["loans_without_balance"]
        if missing:
            text += f" The balance is not filled in for {missing}."
        figures = [_figure("Open loans", loans["open_loan_count"], "count")]
        if loans["outstanding"] is not None:
            figures.append(_figure("Outstanding balance", loans["outstanding"], "money"))
        return self._item(
            "loan_obligations",
            "Loan obligations",
            "Loans",
            self.today,
            PARTIAL if missing else AVAILABLE,
            text,
            relevance,
            figures,
        )

    def _data_quality(self):
        metric = self.metrics["record_quality"]
        return self._item(
            "data_quality",
            "Data quality",
            "Data quality checks",
            self.today,
            UNAVAILABLE if metric["score"] is None else AVAILABLE,
            metric["explanation"],
            "Shows how far the figures in this passport can be relied on.",
            metric["evidence"],
        )


def _profile_status(health: dict[str, Any]) -> dict[str, str]:
    """Follows the Phase 18 status, it does not judge the business again."""
    if health["status"] != "READY":
        return {"code": "INSUFFICIENT_DATA", "label": "Not enough data"}
    if health["category"]["code"] == "PROVISIONAL":
        return {"code": "PROVISIONAL", "label": "Provisional"}
    if health["data_completeness"]["missing_information"]:
        return {"code": "INCOMPLETE", "label": "Some records missing"}
    return {"code": "COMPLETE", "label": "Records complete"}


def get_credit_passport(business: Business, reference_date: date | None = None) -> dict[str, Any]:
    as_of = reference_date or date.today()
    health = get_financial_health(business, as_of)
    summary = _financial_summary(business, health["assessment_period"], as_of)
    return {
        "currency": health["currency"],
        "profile_status": _profile_status(health),
        "business_profile": _business_profile(business, as_of),
        "financial_summary": summary,
        "financial_health": health,
        "indicator_kinds": {
            risk["code"]: INDICATOR_KINDS.get(risk["code"], "POTENTIAL_RISK")
            for risk in health["risk_indicators"]
        },
        "evidence": _EvidenceBuilder(summary, health).build(),
        "disclaimer": DISCLAIMER,
    }
