# MSME360 — Financial Data Quality & Reconciliation (Phase 15)

Read-only, deterministic analysis layer that detects incomplete, inconsistent, duplicated, and unreconciled financial records across transactions, invoices, and payments **without silently modifying source financial data**.

---

## 1. Quality Scoring Formula

Overall score is a weighted average of 5 dimensions (0–100). If a business has `0` financial records, the score returns `null` (**Unavailable**) rather than inventing a percentage.

| Dimension | Weight | Basis |
| --- | ---: | --- |
| **Completeness** | 25% | Transactions & invoices with non-blank description, non-`UNCATEGORIZED` category, and linked customer/supplier on invoices |
| **Consistency** | 25% | Invoice `outstanding_amount == total_amount − amount_paid`, `due_date >= issue_date`, `amount_paid == sum(payments)`, and status alignment |
| **Uniqueness** | 20% | Exact duplicates penalized at `1.0` and probable duplicates at `0.5` relative to total transactions |
| **Relationship Accuracy** | 15% | Valid same-business foreign keys and payment amount/direction matching linked transactions |
| **Reconciliation Status** | 15% | Percentage of transactions marked `RECONCILED` |

---

## 2. Duplicate Detection Rules (Conservative)

- **`EXACT_DUPLICATE` (`ERROR`):** Two transactions in the same business share identical `(external_reference, transaction_date, amount, direction)` where `external_reference` is non-empty.
- **`PROBABLE_DUPLICATE` (`WARNING`):** Two transactions share identical `(transaction_date, amount, direction)` AND overlapping description or identical counterparty + non-empty description.
- **Recurring Transaction Safety:** Legitimate recurring entries (monthly rent, payroll) on *different* dates are never flagged as duplicates.

---

## 3. Invoice & Payment Reconciliation Rules

- `OUTSTANDING_MISMATCH` (`ERROR`): `outstanding_amount != total_amount − amount_paid`.
- `PAYMENT_SUM_MISMATCH` (`ERROR`): `amount_paid != sum(InvoicePayment.amount)`.
- `OVERPAYMENT_EXCEEDS_TOTAL` (`ERROR`): `amount_paid > total_amount`.
- `FULLY_PAID_WITH_BALANCE` (`ERROR`): Status is `PAID` while `outstanding_amount > 0`.
- `UNPAID_WITH_PAYMENTS` (`ERROR`): Status is `UNPAID` despite recorded payments.
- `PAYMENT_TX_MISMATCH` (`ERROR`): `InvoicePayment.linked_transaction` amount or direction conflicts with the payment.
- `CROSS_BUSINESS_PAYMENT_TX` (`ERROR`): Linked transaction belongs to another business.
- `DUPLICATE_PAYMENT` (`WARNING`): Repeated `(payment_date, amount, payment_reference)` on the same invoice.

---

## 4. API Endpoints (Business-Scoped)

All endpoints enforce JWT auth and `BusinessScopedViewMixin` isolation:

- `GET  /api/v1/businesses/{businessId}/quality/summary/`
- `POST /api/v1/businesses/{businessId}/quality/analyse/`
- `GET  /api/v1/businesses/{businessId}/quality/findings/` (`?category=&severity=&finding_type=&status=&search=`)
- `GET  /api/v1/businesses/{businessId}/quality/findings/{findingId}/`
- `PATCH /api/v1/businesses/{businessId}/quality/findings/{findingId}/` (`status`, `resolution_note`)
- `GET  /api/v1/businesses/{businessId}/reconciliation/summary/`
- `GET  /api/v1/businesses/{businessId}/reconciliation/findings/`
- `POST /api/v1/businesses/{businessId}/reconciliation/run/`

---

## 5. Persistence & Known Limitations

- Findings and review/resolution state are persisted privately per business under `backend/media/data_quality/{business_id}.json` (gitignored, zero schema migrations required) using deterministic finding IDs so review decisions persist across re-runs.
- Review actions are also written to the immutable `AuditLog`.
- Does not auto-delete duplicates or auto-modify invoice balances.
- Production deployments should move per-business finding snapshots to private object storage or a dedicated database table when horizontal scaling is needed.
