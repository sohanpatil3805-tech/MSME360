"""Financial Data Quality and Reconciliation analysis engine (Phase 15).

Performs read-only, deterministic analysis over existing FinancialTransaction,
Invoice, InvoicePayment, Customer, and Supplier records without silently modifying
any source financial data. Persists finding review/resolution state privately per
business under media/data_quality/ (zero schema migrations required).
"""

from __future__ import annotations

import hashlib
import json
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db.models import Sum
from rest_framework import status as http_status

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.businesses.models import Business
from apps.core.exceptions import DomainAPIError
from apps.financial_data.models import (
    FinancialTransaction,
    ReconciliationStatus,
    TransactionDirection,
)
from apps.invoices.models import (
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
)

VALID_REVIEW_STATUSES = {
    "OPEN",
    "CONFIRMED_DUPLICATE",
    "NOT_A_DUPLICATE",
    "NEEDS_REVIEW",
    "REVIEWED",
    "RESOLVED",
}

DIMENSION_WEIGHTS = {
    "completeness": Decimal("0.25"),
    "consistency": Decimal("0.25"),
    "uniqueness": Decimal("0.20"),
    "relationship_accuracy": Decimal("0.15"),
    "reconciliation_status": Decimal("0.15"),
}


def _storage_root() -> Path:
    root = Path(settings.BASE_DIR) / "media" / "data_quality"
    root.mkdir(parents=True, exist_ok=True)
    return root.resolve()


def _state_file(business_id: UUID) -> Path:
    root = _storage_root()
    target = (root / f"{business_id}.json").resolve()
    if root not in target.parents:
        raise DomainAPIError(
            message="Invalid data quality storage path.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    return target


def _load_state(business_id: UUID) -> dict[str, Any]:
    path = _state_file(business_id)
    if not path.exists():
        return {
            "last_analysed_at": None,
            "summary": None,
            "reconciliation_summary": None,
            "findings": [],
        }
    return json.loads(path.read_text(encoding="utf-8"))


def _save_state(business_id: UUID, state: dict[str, Any]) -> None:
    path = _state_file(business_id)
    path.write_text(json.dumps(state, ensure_ascii=False, default=str), encoding="utf-8")


def _finding_id(business_id: UUID, finding_type: str, *parts: str) -> str:
    raw = f"{business_id}:{finding_type}:" + ":".join(str(p) for p in parts)
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def _make_finding(
    *,
    business_id: UUID,
    category: str,  # QUALITY | DUPLICATE | RECONCILIATION
    finding_type: str,
    severity: str,  # ERROR | WARNING | INFO
    entity_type: str,
    entity_id: str,
    entity_label: str,
    field: str,
    explanation: str,
    recommended_action: str,
    details: dict[str, Any] | None = None,
    existing_map: dict[str, dict[str, Any]] | None = None,
    key_parts: tuple[str, ...] = (),
) -> dict[str, Any]:
    fid = _finding_id(business_id, finding_type, entity_id, *key_parts)
    prev = (existing_map or {}).get(fid, {})
    return {
        "id": fid,
        "business_id": str(business_id),
        "category": category,
        "finding_type": finding_type,
        "severity": severity,
        "status": prev.get("status", "OPEN"),
        "entity_type": entity_type,
        "entity_id": str(entity_id),
        "entity_label": entity_label,
        "field": field,
        "explanation": explanation,
        "recommended_action": recommended_action,
        "resolution_note": prev.get("resolution_note", ""),
        "reviewed_by": prev.get("reviewed_by"),
        "reviewed_at": prev.get("reviewed_at"),
        "details": details or {},
    }


def _tx_snapshot(tx: FinancialTransaction) -> dict[str, Any]:
    return {
        "id": str(tx.id),
        "transaction_date": tx.transaction_date.isoformat(),
        "amount": str(tx.amount),
        "currency": tx.currency,
        "direction": tx.direction,
        "transaction_type": tx.transaction_type,
        "category": tx.category,
        "description": tx.description,
        "counterparty": tx.counterparty,
        "external_reference": tx.external_reference,
        "reconciliation_status": tx.reconciliation_status,
    }


def _detect_duplicates(
    business: Business,
    transactions: list[FinancialTransaction],
    existing_map: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], int, int]:
    """Conservative duplicate detection: exact ref match & same-date description overlap.

    Recurring transactions on different dates (e.g., monthly rent/payroll) are NEVER flagged.
    """
    findings: list[dict[str, Any]] = []
    exact_pairs: set[tuple[str, str]] = set()
    exact_count = 0
    probable_count = 0

    by_exact_ref: dict[tuple[str, str, str, str], list[FinancialTransaction]] = defaultdict(list)
    by_date_amt_dir: dict[tuple[str, str, str], list[FinancialTransaction]] = defaultdict(list)

    for tx in transactions:
        date_str = tx.transaction_date.isoformat()
        amt_str = str(tx.amount)
        if tx.external_reference:
            by_exact_ref[(tx.external_reference, date_str, amt_str, tx.direction)].append(tx)
        by_date_amt_dir[(date_str, amt_str, tx.direction)].append(tx)

    # 1. Exact duplicates (same non-empty external_reference, date, amount, direction)
    for (ref, date_str, amt_str, direction), group in by_exact_ref.items():
        if len(group) < 2:
            continue
        group.sort(key=lambda t: (t.created_at, str(t.id)))
        primary = group[0]
        for dup in group[1:]:
            pair = (str(primary.id), str(dup.id))
            exact_pairs.add(pair)
            exact_count += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="DUPLICATE",
                    finding_type="EXACT_DUPLICATE",
                    severity="ERROR",
                    entity_type="FinancialTransaction",
                    entity_id=str(dup.id),
                    entity_label=dup.description or dup.external_reference or str(dup.id)[:8],
                    field="external_reference",
                    explanation=(
                        f"Exact match on reference '{ref}', date {date_str}, "
                        f"amount {amt_str}, and direction {direction}."
                    ),
                    recommended_action="Compare both records and confirm if one is a duplicate entry.",
                    details={"original": _tx_snapshot(primary), "duplicate": _tx_snapshot(dup)},
                    existing_map=existing_map,
                    key_parts=(str(primary.id),),
                )
            )

    # 2. Probable duplicates (same date, amount, direction + overlapping description)
    for (date_str, amt_str, direction), group in by_date_amt_dir.items():
        if len(group) < 2:
            continue
        group.sort(key=lambda t: (t.created_at, str(t.id)))
        for i in range(len(group)):
            for j in range(i + 1, len(group)):
                a, b = group[i], group[j]
                if (str(a.id), str(b.id)) in exact_pairs:
                    continue
                desc_a = (a.description or "").strip().lower()
                desc_b = (b.description or "").strip().lower()
                cp_a = (a.counterparty or "").strip().lower()
                cp_b = (b.counterparty or "").strip().lower()

                desc_overlap = bool(
                    desc_a
                    and desc_b
                    and (desc_a == desc_b or desc_a[:20] in desc_b or desc_b[:20] in desc_a)
                )
                same_cp_and_desc = bool(cp_a and cp_a == cp_b and (desc_a or desc_b))

                if desc_overlap or same_cp_and_desc:
                    probable_count += 1
                    findings.append(
                        _make_finding(
                            business_id=business.id,
                            category="DUPLICATE",
                            finding_type="PROBABLE_DUPLICATE",
                            severity="WARNING",
                            entity_type="FinancialTransaction",
                            entity_id=str(b.id),
                            entity_label=b.description or b.counterparty or str(b.id)[:8],
                            field="description",
                            explanation=(
                                f"Same date {date_str}, amount {amt_str}, direction {direction}, "
                                f"and similar description or counterparty."
                            ),
                            recommended_action=(
                                "Verify whether these are two separate legitimate payments "
                                "or an accidental double entry."
                            ),
                            details={"original": _tx_snapshot(a), "duplicate": _tx_snapshot(b)},
                            existing_map=existing_map,
                            key_parts=(str(a.id),),
                        )
                    )

    return findings, exact_count, probable_count


def _detect_missing_and_inconsistent(
    business: Business,
    transactions: list[FinancialTransaction],
    invoices: list[Invoice],
    existing_map: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], int]:
    findings: list[dict[str, Any]] = []
    completeness_issues = 0

    for tx in transactions:
        if not (tx.description or "").strip():
            completeness_issues += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="MISSING_DESCRIPTION",
                    severity="WARNING",
                    entity_type="FinancialTransaction",
                    entity_id=str(tx.id),
                    entity_label=f"{tx.transaction_date} · {tx.amount}",
                    field="description",
                    explanation="Transaction has a blank description/narration.",
                    recommended_action="Add a clear narration to improve auditability and reconciliation.",
                    existing_map=existing_map,
                )
            )
        if (tx.category or "").strip().upper() == "UNCATEGORIZED":
            completeness_issues += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="UNCATEGORIZED_TRANSACTION",
                    severity="INFO",
                    entity_type="FinancialTransaction",
                    entity_id=str(tx.id),
                    entity_label=tx.description or str(tx.id)[:8],
                    field="category",
                    explanation="Transaction is marked UNCATEGORIZED.",
                    recommended_action="Assign a meaningful operating category for expense analysis.",
                    existing_map=existing_map,
                )
            )
        if tx.amount <= Decimal("0.00"):
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="INVALID_AMOUNT",
                    severity="ERROR",
                    entity_type="FinancialTransaction",
                    entity_id=str(tx.id),
                    entity_label=tx.description or str(tx.id)[:8],
                    field="amount",
                    explanation=f"Transaction amount ({tx.amount}) must be strictly positive.",
                    recommended_action="Review and correct the transaction amount.",
                    existing_map=existing_map,
                )
            )
        if tx.customer_id and tx.customer.business_id != business.id:
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="CROSS_BUSINESS_CUSTOMER",
                    severity="ERROR",
                    entity_type="FinancialTransaction",
                    entity_id=str(tx.id),
                    entity_label=tx.description or str(tx.id)[:8],
                    field="customer",
                    explanation="Transaction references a customer belonging to another business.",
                    recommended_action="Correct the customer link immediately.",
                    existing_map=existing_map,
                )
            )
        if tx.supplier_id and tx.supplier.business_id != business.id:
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="CROSS_BUSINESS_SUPPLIER",
                    severity="ERROR",
                    entity_type="FinancialTransaction",
                    entity_id=str(tx.id),
                    entity_label=tx.description or str(tx.id)[:8],
                    field="supplier",
                    explanation="Transaction references a supplier belonging to another business.",
                    recommended_action="Correct the supplier link immediately.",
                    existing_map=existing_map,
                )
            )

    for inv in invoices:
        if inv.invoice_type == InvoiceType.CUSTOMER_INVOICE and not inv.customer_id:
            completeness_issues += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="MISSING_INVOICE_CUSTOMER",
                    severity="WARNING",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="customer",
                    explanation="Customer invoice has no linked customer record.",
                    recommended_action="Link this invoice to the corresponding customer for ageing accuracy.",
                    existing_map=existing_map,
                )
            )
        if inv.invoice_type == InvoiceType.SUPPLIER_INVOICE and not inv.supplier_id:
            completeness_issues += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="MISSING_INVOICE_SUPPLIER",
                    severity="WARNING",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="supplier",
                    explanation="Supplier invoice has no linked supplier record.",
                    recommended_action="Link this invoice to the corresponding supplier.",
                    existing_map=existing_map,
                )
            )
        if inv.due_date < inv.issue_date:
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="QUALITY",
                    finding_type="INVALID_INVOICE_DATES",
                    severity="ERROR",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="due_date",
                    explanation=f"Due date ({inv.due_date}) precedes issue date ({inv.issue_date}).",
                    recommended_action="Update the invoice due date or issue date.",
                    existing_map=existing_map,
                )
            )

    return findings, completeness_issues


def _run_invoice_reconciliation(
    business: Business,
    invoices: list[Invoice],
    existing_map: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], int, int]:
    """Reconcile invoice totals, statuses, InvoicePayment history, and linked transactions."""
    findings: list[dict[str, Any]] = []
    consistency_errors = 0
    relationship_errors = 0

    for inv in invoices:
        payments = list(inv.payments.all())
        paid_sum = sum((p.amount for p in payments), Decimal("0.00"))
        expected_outstanding = inv.total_amount - inv.amount_paid

        if inv.outstanding_amount != expected_outstanding:
            consistency_errors += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="RECONCILIATION",
                    finding_type="OUTSTANDING_MISMATCH",
                    severity="ERROR",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="outstanding_amount",
                    explanation=(
                        f"Stored outstanding balance ({inv.outstanding_amount}) does not equal "
                        f"total_amount ({inv.total_amount}) − amount_paid ({inv.amount_paid}) = "
                        f"{expected_outstanding}."
                    ),
                    recommended_action="Investigate balance drift before reporting receivables/payables.",
                    details={
                        "invoice_number": inv.invoice_number,
                        "total_amount": str(inv.total_amount),
                        "amount_paid": str(inv.amount_paid),
                        "outstanding_amount": str(inv.outstanding_amount),
                        "expected_outstanding": str(expected_outstanding),
                    },
                    existing_map=existing_map,
                )
            )

        if paid_sum != inv.amount_paid:
            consistency_errors += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="RECONCILIATION",
                    finding_type="PAYMENT_SUM_MISMATCH",
                    severity="ERROR",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="amount_paid",
                    explanation=(
                        f"Invoice amount_paid ({inv.amount_paid}) does not match the sum of "
                        f"recorded InvoicePayment rows ({paid_sum})."
                    ),
                    recommended_action="Review recorded payments for missing or duplicate entries.",
                    details={
                        "invoice_amount_paid": str(inv.amount_paid),
                        "payment_sum": str(paid_sum),
                    },
                    existing_map=existing_map,
                )
            )

        if inv.amount_paid > inv.total_amount:
            consistency_errors += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="RECONCILIATION",
                    finding_type="OVERPAYMENT_EXCEEDS_TOTAL",
                    severity="ERROR",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="amount_paid",
                    explanation=(
                        f"Recorded payments ({inv.amount_paid}) exceed total invoice amount "
                        f"({inv.total_amount})."
                    ),
                    recommended_action="Verify if a refund or credit note is required.",
                    existing_map=existing_map,
                )
            )

        if inv.payment_status == InvoicePaymentStatus.PAID and inv.outstanding_amount > Decimal(
            "0.00"
        ):
            consistency_errors += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="RECONCILIATION",
                    finding_type="FULLY_PAID_WITH_BALANCE",
                    severity="ERROR",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="payment_status",
                    explanation=(
                        f"Invoice is marked PAID but still has an outstanding balance of "
                        f"{inv.outstanding_amount}."
                    ),
                    recommended_action="Confirm full settlement or update payment status.",
                    existing_map=existing_map,
                )
            )

        if inv.payment_status == InvoicePaymentStatus.UNPAID and (
            inv.amount_paid > Decimal("0.00") or paid_sum > Decimal("0.00")
        ):
            consistency_errors += 1
            findings.append(
                _make_finding(
                    business_id=business.id,
                    category="RECONCILIATION",
                    finding_type="UNPAID_WITH_PAYMENTS",
                    severity="ERROR",
                    entity_type="Invoice",
                    entity_id=str(inv.id),
                    entity_label=inv.invoice_number,
                    field="payment_status",
                    explanation=(
                        f"Invoice is marked UNPAID despite recorded payment amount {max(inv.amount_paid, paid_sum)}."
                    ),
                    recommended_action="Update status to PARTIALLY_PAID or PAID after verification.",
                    existing_map=existing_map,
                )
            )

        seen_pay_refs: set[tuple[str, str, str]] = set()
        expected_dir = (
            TransactionDirection.CREDIT
            if inv.invoice_type == InvoiceType.CUSTOMER_INVOICE
            else TransactionDirection.DEBIT
        )
        for p in payments:
            if p.payment_reference:
                key = (p.payment_date.isoformat(), str(p.amount), p.payment_reference)
                if key in seen_pay_refs:
                    findings.append(
                        _make_finding(
                            business_id=business.id,
                            category="RECONCILIATION",
                            finding_type="DUPLICATE_PAYMENT",
                            severity="WARNING",
                            entity_type="InvoicePayment",
                            entity_id=str(p.id),
                            entity_label=f"{inv.invoice_number} · {p.payment_reference}",
                            field="payment_reference",
                            explanation=(
                                f"Multiple payments share date {p.payment_date}, amount {p.amount}, "
                                f"and reference '{p.payment_reference}'."
                            ),
                            recommended_action="Confirm whether this payment was entered twice.",
                            existing_map=existing_map,
                        )
                    )
                seen_pay_refs.add(key)

            tx = p.linked_transaction
            if tx is not None:
                if tx.business_id != business.id:
                    relationship_errors += 1
                    findings.append(
                        _make_finding(
                            business_id=business.id,
                            category="RECONCILIATION",
                            finding_type="CROSS_BUSINESS_PAYMENT_TX",
                            severity="ERROR",
                            entity_type="InvoicePayment",
                            entity_id=str(p.id),
                            entity_label=f"{inv.invoice_number} · {p.amount}",
                            field="linked_transaction",
                            explanation="Payment links to a transaction belonging to another business.",
                            recommended_action="Remove or fix the cross-business transaction link.",
                            existing_map=existing_map,
                        )
                    )
                elif tx.amount != p.amount or tx.direction != expected_dir:
                    relationship_errors += 1
                    findings.append(
                        _make_finding(
                            business_id=business.id,
                            category="RECONCILIATION",
                            finding_type="PAYMENT_TX_MISMATCH",
                            severity="ERROR",
                            entity_type="InvoicePayment",
                            entity_id=str(p.id),
                            entity_label=f"{inv.invoice_number} · {p.amount}",
                            field="linked_transaction",
                            explanation=(
                                f"Payment ({p.amount} {expected_dir}) does not match linked transaction "
                                f"({tx.amount} {tx.direction})."
                            ),
                            recommended_action="Verify the linked bank/ledger transaction.",
                            existing_map=existing_map,
                        )
                    )

    return findings, consistency_errors, relationship_errors


def _pct(numerator: int, denominator: int) -> float | None:
    if denominator <= 0:
        return None
    return round(max(0.0, min(100.0, (numerator / denominator) * 100.0)), 1)


def compute_quality_state(
    business: Business,
    existing_map: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Run every check on the current records without saving anything."""
    existing_map = existing_map or {}

    transactions = list(
        FinancialTransaction.objects.filter(business=business).select_related(
            "customer", "supplier"
        )
    )
    invoices = list(
        Invoice.objects.filter(business=business)
        .select_related("customer", "supplier")
        .prefetch_related("payments__linked_transaction")
    )

    dup_findings, exact_dups, prob_dups = _detect_duplicates(business, transactions, existing_map)
    qual_findings, completeness_issues = _detect_missing_and_inconsistent(
        business, transactions, invoices, existing_map
    )
    recon_findings, consistency_errors, relationship_errors = _run_invoice_reconciliation(
        business, invoices, existing_map
    )

    all_findings = dup_findings + qual_findings + recon_findings
    total_records = len(transactions) + len(invoices)
    now_iso = datetime.now(timezone.utc).isoformat()

    error_count = sum(1 for f in all_findings if f["severity"] == "ERROR")
    warning_count = sum(1 for f in all_findings if f["severity"] == "WARNING")
    info_count = sum(1 for f in all_findings if f["severity"] == "INFO")

    # Compute transparent dimension scores (None if no financial records exist)
    if total_records == 0:
        dimensions = {
            "completeness": None,
            "consistency": None,
            "uniqueness": None,
            "relationship_accuracy": None,
            "reconciliation_status": None,
        }
        overall_score = None
    else:
        completeness_score = _pct(max(0, total_records - completeness_issues), total_records)
        consistency_score = _pct(max(0, total_records - consistency_errors), total_records)
        dup_penalty = exact_dups + (0.5 * prob_dups)
        uniqueness_score = (
            round(max(0.0, min(100.0, (1.0 - dup_penalty / max(1, len(transactions))) * 100.0)), 1)
            if transactions
            else 100.0
        )
        rel_denom = max(1, len(invoices) + sum(inv.payments.count() for inv in invoices))
        rel_score = _pct(max(0, rel_denom - relationship_errors), rel_denom)
        reconciled_tx = sum(
            1 for tx in transactions if tx.reconciliation_status == ReconciliationStatus.RECONCILED
        )
        recon_score = _pct(reconciled_tx, len(transactions)) if transactions else 100.0

        dimensions = {
            "completeness": completeness_score,
            "consistency": consistency_score,
            "uniqueness": uniqueness_score,
            "relationship_accuracy": rel_score,
            "reconciliation_status": recon_score,
        }
        weighted = (
            Decimal(str(completeness_score or 0)) * DIMENSION_WEIGHTS["completeness"]
            + Decimal(str(consistency_score or 0)) * DIMENSION_WEIGHTS["consistency"]
            + Decimal(str(uniqueness_score or 0)) * DIMENSION_WEIGHTS["uniqueness"]
            + Decimal(str(rel_score or 0)) * DIMENSION_WEIGHTS["relationship_accuracy"]
            + Decimal(str(recon_score or 0)) * DIMENSION_WEIGHTS["reconciliation_status"]
        )
        overall_score = round(float(weighted), 1)

    unreconciled_tx_count = sum(
        1 for tx in transactions if tx.reconciliation_status != ReconciliationStatus.RECONCILED
    )
    affected_entities = {
        f["entity_id"] for f in all_findings if f["severity"] in {"ERROR", "WARNING"}
    }
    error_entities = {f["entity_id"] for f in all_findings if f["severity"] == "ERROR"}
    valid_records = max(0, total_records - len(affected_entities))

    summary = {
        "overall_score": overall_score,
        "dimensions": dimensions,
        "weights": {k: float(v) for k, v in DIMENSION_WEIGHTS.items()},
        "total_records_analysed": total_records,
        "transactions_analysed": len(transactions),
        "invoices_analysed": len(invoices),
        "valid_records": valid_records,
        "records_requiring_review": len(affected_entities),
        "records_with_errors": len(error_entities),
        "potential_duplicates": exact_dups + prob_dups,
        "exact_duplicates": exact_dups,
        "probable_duplicates": prob_dups,
        "unreconciled_transactions": unreconciled_tx_count,
        "unreconciled_invoices": len({f["entity_id"] for f in recon_findings}),
        "missing_or_incomplete": completeness_issues,
        "findings_by_severity": {
            "ERROR": error_count,
            "WARNING": warning_count,
            "INFO": info_count,
        },
        "last_analysed_at": now_iso,
    }

    total_inv_payments = InvoicePayment.objects.filter(business=business).aggregate(
        s=Sum("amount")
    )["s"] or Decimal("0.00")
    reconciliation_summary = {
        "invoices_checked": len(invoices),
        "mismatched_invoices": len(
            {f["entity_id"] for f in recon_findings if f["entity_type"] == "Invoice"}
        ),
        "mismatched_payments": len(
            {f["entity_id"] for f in recon_findings if f["entity_type"] == "InvoicePayment"}
        ),
        "total_invoice_payments_recorded": str(total_inv_payments),
        "reconciliation_findings_count": len(recon_findings),
        "unreconciled_transactions": unreconciled_tx_count,
        "last_run_at": now_iso,
    }

    return {
        "last_analysed_at": now_iso,
        "summary": summary,
        "reconciliation_summary": reconciliation_summary,
        "findings": all_findings,
    }


def run_quality_analysis(
    *,
    business: Business,
    actor: User | None = None,
    request=None,
) -> dict[str, Any]:
    """Run full data quality, duplicate detection, and reconciliation checks idempotently."""
    prev_state = _load_state(business.id)
    existing_map = {f["id"]: f for f in prev_state.get("findings", [])}
    state = compute_quality_state(business, existing_map)
    _save_state(business.id, state)

    if actor is not None:
        record_audit_event(
            action="financial_data.quality_analysed",
            entity_type="Business",
            entity_id=business.id,
            actor=actor,
            business_id=business.id,
            request=request,
            metadata={
                "overall_score": state["summary"]["overall_score"],
                "findings": len(state["findings"]),
            },
        )

    return state


def get_quality_summary(business: Business) -> dict[str, Any]:
    state = _load_state(business.id)
    if state.get("summary") is None:
        state = run_quality_analysis(business=business)
    return state["summary"]


def get_reconciliation_summary(business: Business) -> dict[str, Any]:
    state = _load_state(business.id)
    if state.get("reconciliation_summary") is None:
        state = run_quality_analysis(business=business)
    return state["reconciliation_summary"]


def list_findings(
    business: Business,
    *,
    category: str | None = None,
    severity: str | None = None,
    finding_type: str | None = None,
    status: str | None = None,
    search: str | None = None,
) -> list[dict[str, Any]]:
    state = _load_state(business.id)
    if state.get("summary") is None:
        state = run_quality_analysis(business=business)
    items = state.get("findings", [])
    if category:
        items = [f for f in items if f["category"] == category.upper()]
    if severity:
        items = [f for f in items if f["severity"] == severity.upper()]
    if finding_type:
        items = [f for f in items if f["finding_type"] == finding_type.upper()]
    if status:
        items = [f for f in items if f["status"] == status.upper()]
    if search:
        q = search.strip().lower()
        items = [
            f
            for f in items
            if q in f["entity_label"].lower()
            or q in f["explanation"].lower()
            or q in f["finding_type"].lower()
        ]
    return items


def get_finding(business: Business, finding_id: str) -> dict[str, Any]:
    for item in list_findings(business):
        if item["id"] == finding_id:
            return item
    raise DomainAPIError(
        message="Data quality finding not found.",
        code="NOT_FOUND",
        status_code=http_status.HTTP_404_NOT_FOUND,
    )


def update_finding_review(
    *,
    business: Business,
    finding_id: str,
    actor: User,
    status_value: str | None = None,
    resolution_note: str | None = None,
    request=None,
) -> dict[str, Any]:
    state = _load_state(business.id)
    findings = state.get("findings", [])
    target = next((f for f in findings if f["id"] == finding_id), None)
    if target is None:
        raise DomainAPIError(
            message="Data quality finding not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )

    if status_value is not None:
        normalized = status_value.strip().upper()
        if normalized not in VALID_REVIEW_STATUSES:
            raise DomainAPIError(
                message=f"Invalid review status '{status_value}'.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
            )
        target["status"] = normalized

    if resolution_note is not None:
        target["resolution_note"] = resolution_note.strip()

    target["reviewed_by"] = actor.email
    target["reviewed_at"] = datetime.now(timezone.utc).isoformat()
    _save_state(business.id, state)

    record_audit_event(
        action="financial_data.quality_finding_reviewed",
        entity_type="DataQualityFinding",
        entity_id=business.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"finding_id": finding_id, "status": target["status"]},
    )
    return target
