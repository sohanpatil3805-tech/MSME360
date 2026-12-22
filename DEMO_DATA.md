# MSME360 — Synthetic Demo Data & Scenarios (Phase 12)

> **All generated businesses, counterparties, invoices, transactions, inventory items, loans, and notifications are strictly fictional demonstration data.**  
> No real company GSTINs, PANs, bank details, or personal contact details are used (`gstin=None`, `.example` email domains, `DEMO-*` codes, and `+9190000xxxxx` dummy phone numbers).

---

## 1. Available Demo Scenarios

| Scenario Key | Business Name | Code | Type / Industry | City, State | Profile |
| --- | --- | --- | --- | --- | --- |
| `manufacturing` | Deccan Precision Works (Demo) | `DEMO-MFG-001` | Private Limited / Manufacturing | Pune, Maharashtra | Growing OEM supplier, raw material purchases, equipment finance |
| `retail` | Kaveri Mart Retail (Demo) | `DEMO-RTL-001` | Sole Proprietorship / Retail Trade | Nashik, Maharashtra | High-frequency retail/institutional sales, fast inventory turnover |
| `services` | Sahyadri Cloud Advisory (Demo) | `DEMO-SRV-001` | LLP / Tech & IT | Bengaluru, Karnataka | Recurring retainer clients, high payroll, delayed receivables |
| `stressed` | Vidarbha Looms & Textiles (Demo) | `DEMO-STR-001` | Partnership / Textiles | Nagpur, Maharashtra | Declining revenue, overdue invoices, high payables, overdue loans |
| `growing` | Ratnagiri Harvest Foods (Demo) | `DEMO-GRW-001` | Private Limited / Agri & Food | Ratnagiri, Maharashtra | Growing sales in three streams, customers mostly pay, two well covered loans |

---

### Results on 22 December 2026 (seed 42)

| Use it to show | Business | Health | Stress |
| --- | --- | --- | --- |
| Healthy and growing | Ratnagiri Harvest Foods | 83.0 Healthy | 12.0 Low |
| Moderate stress, late customers | Sahyadri Cloud Advisory | 35.0 At risk | 43.5 Moderate |
| High unpaid invoices | Deccan Precision Works | 33.7 At risk | 65.2 High |
| Costs far above sales | Kaveri Mart Retail | 28.4 At risk | 67.9 High |
| Falling sales and overdue loans | Vidarbha Looms & Textiles | 17.0 At risk | 71.7 High |

The scores change on later days, because the open invoices get older. To get these numbers again, seed with `--reference-date 2026-12-22` and open the app on that date. For a demo on another day, leave the option out and read the new scores from the screen.

To start again, run `python manage.py seed_demo_data --all --reset`. It only deletes businesses with a `DEMO-` code.

---

## 2. Seed Command Usage

Run from `backend/`:

```bash
# Seed all 5 fictional scenarios (default seed=42)
python manage.py seed_demo_data --all

# Seed specific scenarios
python manage.py seed_demo_data --scenario manufacturing --scenario stressed

# Deterministic reproducible run with a fixed reference date
python manage.py seed_demo_data --all --seed 42 --reference-date 2026-12-22

# Reset and regenerate ONLY the selected DEMO-* fictional businesses
python manage.py seed_demo_data --scenario retail --reset
```

### Command Options
- `--scenario {manufacturing,retail,services,stressed,growing}` — Select one or more scenarios (repeatable).
- `--all` — Seed all five scenarios (default when no `--scenario` is passed).
- `--reset` — Deletes and recreates **only** matching `DEMO-*` businesses. Never deletes real user businesses and is **blocked in production**.
- `--seed <int>` — Deterministic PRNG seed (default: `42`).
- `--reference-date YYYY-MM-DD` — Optional anchor date for reproducible 12-month history windows.
- `--owner-email <email>` — Demo owner account email (default: `demo.owner@msme360.example`).

---

## 3. Demo Account Provisioning & Safety

- Provisioned automatically as `demo.owner@msme360.example` (`role=MSME_OWNER`, `account_status=ACTIVE`).
- Password handling:
  - Uses `DEMO_OWNER_PASSWORD` environment variable if set.
  - Only when `DEBUG=True` and not in production, falls back to a local dev-only password (`DemoOnly!ChangeMe2026`).
  - In production / non-debug environments, sets an unusable password so no demo credentials are exposed.
- Idempotency: Re-running `seed_demo_data` without `--reset` safely skips existing `DEMO-*` businesses without creating duplicates.
- Transactions: All inserts/resets execute inside `django.db.transaction.atomic()`.

---

## 4. Dataset Structure & Financial Consistency

Each scenario creates 12 months of interconnected records reusing existing MSME360 models (`Business`, `BusinessMembership`, `FinancialDataSource`, `Customer`, `Supplier`, `Invoice`, `InvoicePayment`, `FinancialTransaction`, `InventoryItem`, `InventoryMovement`, `LoanLiability`, `Notification`):

- **Customers:** 10–14 per business (60 total across all 5 scenarios)
- **Suppliers:** 8–10 per business (46 total)
- **Transactions:** 130 to 225 per business (payroll, rent, utilities, operating expenses, sales receipts, supplier payments, loan EMIs)
- **Invoices:** 32 to 72 customer invoices & 16 to 36 supplier invoices per business
- **Inventory:** 15–20 SKUs per business with chronological `PURCHASE`/`SALE` movements
- **Loans:** 2–4 liabilities per business with linked monthly `LOAN_REPAYMENT` transactions

### Consistency Rules Enforced
1. `Invoice.tax_amount <= Invoice.total_amount` and `due_date >= issue_date`.
2. `sum(InvoicePayment.amount) == Invoice.amount_paid` and `Invoice.outstanding_amount == total_amount - amount_paid`.
3. Every `InvoicePayment` links to a same-business `FinancialTransaction` with matching amount and direction (`CREDIT` for customer receipts, `DEBIT` for supplier payments).
4. `InventoryItem.current_stock_quantity` matches the cumulative sum of chronological `InventoryMovement` deltas and never drops below zero.
5. `LoanLiability`: `0 <= outstanding_amount <= principal_amount` and `maturity_date >= start_date`.
6. Every foreign key (`customer`, `supplier`, `data_source`, `linked_transaction`, `item`) belongs strictly to the same business.

---

## 5. Known Limitations

- **No fabricated intelligence outputs:** Opening bank balance remains intentionally empty/pending. Financial health scores and the credit passport are worked out from the seeded records, not seeded.
- **Re-seeding with `--reset`:** Uses `Business.business_code.startswith("DEMO-")` as a hard safety guard before deleting any records.

---

## 6. Running Backend Tests

```bash
cd backend
python manage.py test tests.test_phase12_seed_data --settings=config.settings.test
```
