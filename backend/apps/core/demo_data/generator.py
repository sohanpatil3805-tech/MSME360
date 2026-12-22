"""Deterministic, idempotent, transaction-safe MSME demo data generator.

Strictly uses existing MSME360 models and validation rules.
All generated records are clearly fictional and isolated under DEMO-* business codes.
"""

from __future__ import annotations

import hashlib
import os
import random
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from django.conf import settings
from django.db import transaction

from apps.accounts.models import AccountStatus, LanguageChoices, User, UserRole
from apps.businesses.models import Business
from apps.core.demo_data.scenarios import SCENARIO_SPECS, ScenarioSpec
from apps.financial_data.models import (
    DataSourceType,
    FinancialDataSource,
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    InventoryMovementType,
    LoanLiability,
    ProcessingStatus,
    ReconciliationStatus,
    TransactionDirection,
    TransactionType,
)
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
    Supplier,
)
from apps.memberships.models import BusinessMembership, MembershipRole, MembershipStatus
from apps.notifications.models import (
    Notification,
    NotificationPreference,
    NotificationSeverity,
    NotificationType,
)
from domain.money import quantize_money

DEFAULT_DEMO_OWNER_EMAIL = "demo.owner@msme360.example"
DEMO_BUSINESS_CODE_PREFIX = "DEMO-"


@dataclass
class ScenarioSeedResult:
    scenario: str
    business_code: str
    business_name: str
    business_id: str
    skipped_existing: bool = False
    reset_performed: bool = False
    customers: int = 0
    suppliers: int = 0
    data_sources: int = 0
    invoices: int = 0
    customer_invoices: int = 0
    supplier_invoices: int = 0
    invoice_payments: int = 0
    transactions: int = 0
    inventory_items: int = 0
    inventory_movements: int = 0
    loans: int = 0
    notifications: int = 0


@dataclass
class SeedSummary:
    seed: int
    reference_date: date
    owner_email: str
    scenarios: list[ScenarioSeedResult] = field(default_factory=list)


def _derive_rng(seed: int, scenario_key: str) -> random.Random:
    digest = hashlib.sha256(f"{seed}:{scenario_key}".encode()).hexdigest()
    return random.Random(int(digest[:16], 16))


def _is_production_settings() -> bool:
    settings_mod = os.getenv("DJANGO_SETTINGS_MODULE", "")
    env_name = os.getenv("ENVIRONMENT", os.getenv("DJANGO_ENV", "")).lower()
    return env_name == "production" or settings_mod.endswith(".production")


def _month_start(year: int, month: int) -> date:
    return date(year, month, 1)


def _shift_months(base: date, offset: int) -> date:
    total = (base.year * 12 + (base.month - 1)) + offset
    year = total // 12
    month = (total % 12) + 1
    return _month_start(year, month)


def _clamp_day(year: int, month: int, day: int) -> date:
    next_month = _shift_months(date(year, month, 1), 1)
    last_day = (next_month - timedelta(days=1)).day
    return date(year, month, min(max(1, day), last_day))


def _get_or_create_demo_owner(email: str) -> User:
    normalized = email.strip().lower()
    user, created = User.objects.get_or_create(
        email=normalized,
        defaults={
            "first_name": "Demo",
            "last_name": "Owner",
            "role": UserRole.MSME_OWNER,
            "preferred_language": LanguageChoices.ENGLISH,
            "account_status": AccountStatus.ACTIVE,
            "is_active": True,
        },
    )
    if created:
        # Never embed or expose a static demo password in production.
        configured_password = os.getenv("DEMO_OWNER_PASSWORD")
        if configured_password:
            user.set_password(configured_password)
        elif settings.DEBUG and not _is_production_settings():
            user.set_password("DemoOnly!ChangeMe2026")
        else:
            user.set_unusable_password()
        user.save(update_fields=["password"])
        NotificationPreference.objects.get_or_create(user=user)
    return user


def _delete_demo_business_records(business: Business) -> None:
    """Delete ONLY records scoped to a verified DEMO-* fictional business."""
    if not business.business_code.startswith(DEMO_BUSINESS_CODE_PREFIX):
        raise ValueError(
            f"Refusing to reset non-demo business '{business.business_code}'. "
            "Only DEMO-* fictional businesses may be reset."
        )

    Notification.objects.filter(business=business).delete()
    InvoicePayment.objects.filter(business=business).delete()
    Invoice.objects.filter(business=business).delete()
    InventoryMovement.objects.filter(business=business).delete()
    InventoryItem.objects.filter(business=business).delete()
    LoanLiability.objects.filter(business=business).delete()
    FinancialTransaction.objects.filter(business=business).delete()
    Customer.objects.filter(business=business).delete()
    Supplier.objects.filter(business=business).delete()
    FinancialDataSource.objects.filter(business=business).delete()
    BusinessMembership.objects.filter(business=business).delete()
    business.delete()


def _create_data_sources(
    business: Business,
    spec: ScenarioSpec,
    owner: User,
    window_start: date,
    reference_date: date,
) -> dict[str, FinancialDataSource]:
    label = f"{window_start.strftime('%b %Y')} – {reference_date.strftime('%b %Y')}"
    specs = [
        ("bank", DataSourceType.BANK_STATEMENT, f"{spec.key}_bank_statement_12m.csv"),
        ("sales", DataSourceType.SALES_RECORD, f"{spec.key}_sales_ledger_12m.csv"),
        ("invoices", DataSourceType.CUSTOMER_INVOICE, f"{spec.key}_invoices_12m.json"),
        ("inventory", DataSourceType.INVENTORY_RECORD, f"{spec.key}_inventory_movements_12m.csv"),
        ("loans", DataSourceType.LOAN_RECORD, f"{spec.key}_loan_schedule.json"),
    ]
    created: dict[str, FinancialDataSource] = {}
    for key, source_type, filename in specs:
        checksum = hashlib.sha256(f"{spec.business_code}:{filename}".encode()).hexdigest()
        ds = FinancialDataSource(
            business=business,
            source_type=source_type,
            original_filename=filename,
            file_storage_ref=f"demo/{spec.key}/{filename}",
            file_checksum_sha256=checksum,
            processing_status=ProcessingStatus.PROCESSED,
            reporting_period_start=window_start,
            reporting_period_end=reference_date,
            reporting_period_label=label,
            uploaded_by=owner,
        )
        ds.full_clean()
        ds.save()
        created[key] = ds
    return created


def _create_counterparties(
    business: Business,
    spec: ScenarioSpec,
) -> tuple[list[Customer], list[Supplier]]:
    customers: list[Customer] = []
    for idx, (name, sector) in enumerate(spec.customers, start=1):
        code_slug = spec.key.upper()[:3]
        c = Customer(
            business=business,
            name=name,
            customer_identifier=f"DEMO-{code_slug}-CUST-{idx:03d}",
            contact_email=f"buyer{idx}.{spec.key}@demo.example",
            contact_phone=f"+9190000{idx:05d}",
            industry_or_category=sector,
            notes="Fictional demonstration customer record.",
            is_active=True,
        )
        c.full_clean()
        c.save()
        customers.append(c)

    suppliers: list[Supplier] = []
    for idx, (name, category) in enumerate(spec.suppliers, start=1):
        code_slug = spec.key.upper()[:3]
        s = Supplier(
            business=business,
            name=name,
            supplier_identifier=f"DEMO-{code_slug}-SUPP-{idx:03d}",
            contact_email=f"vendor{idx}.{spec.key}@demo.example",
            contact_phone=f"+9191000{idx:05d}",
            category=category,
            notes="Fictional demonstration supplier record.",
            is_active=True,
        )
        s.full_clean()
        s.save()
        suppliers.append(s)

    return customers, suppliers


def _seed_inventory(
    business: Business,
    spec: ScenarioSpec,
    owner: User,
    inventory_ds: FinancialDataSource,
    window_start: date,
    reference_date: date,
    rng: random.Random,
) -> tuple[int, int]:
    total_movements = 0
    for item_bp in spec.inventory:
        sku = f"{spec.key.upper()[:3]}-{item_bp.sku_suffix}"
        item = InventoryItem(
            business=business,
            name=item_bp.name,
            sku=sku,
            unit_of_measurement=item_bp.unit,
            current_stock_quantity=item_bp.opening_stock,
            unit_cost=item_bp.unit_cost,
            selling_price=item_bp.selling_price,
            currency="INR",
            reorder_threshold=item_bp.reorder_threshold,
            is_active=True,
        )
        item.full_clean()
        item.save()

        running_qty = item_bp.opening_stock
        # Opening stock purchase movement
        open_dt = datetime.combine(window_start, time(9, 30), tzinfo=UTC)
        mv = InventoryMovement(
            business=business,
            item=item,
            movement_type=InventoryMovementType.PURCHASE,
            quantity_delta=item_bp.opening_stock,
            quantity_after=running_qty,
            unit_cost_at_movement=item_bp.unit_cost,
            reference_note=f"Opening fictional stock ({sku})",
            data_source=inventory_ds,
            occurred_at=open_dt,
            recorded_by=owner,
        )
        mv.full_clean()
        mv.save()
        total_movements += 1

        # Add 2-3 chronological movements keeping quantity_after >= 0
        span_days = max(1, (reference_date - window_start).days - 10)
        step_offsets = sorted(rng.sample(range(15, span_days), k=2))
        for offset in step_offsets:
            move_date = window_start + timedelta(days=offset)
            occurred_at = datetime.combine(move_date, time(11, 0), tzinfo=UTC)
            if rng.random() < 0.55 and running_qty > Decimal("4.0000"):
                max_sale = max(1, int(running_qty * Decimal("0.28")))
                qty = Decimal(str(rng.randint(1, max_sale))).quantize(Decimal("0.0001"))
                delta = -qty
                mtype = InventoryMovementType.SALE
                note = "Dispatched against demo sales"
            else:
                add_qty = max(1, int(item_bp.opening_stock * Decimal("0.22")))
                delta = Decimal(str(rng.randint(1, add_qty))).quantize(Decimal("0.0001"))
                mtype = InventoryMovementType.PURCHASE
                note = "Replenishment purchase (demo)"

            running_qty = (running_qty + delta).quantize(Decimal("0.0001"))
            mv = InventoryMovement(
                business=business,
                item=item,
                movement_type=mtype,
                quantity_delta=delta,
                quantity_after=running_qty,
                unit_cost_at_movement=item_bp.unit_cost,
                reference_note=note,
                data_source=inventory_ds,
                occurred_at=occurred_at,
                recorded_by=owner,
            )
            mv.full_clean()
            mv.save()
            total_movements += 1

        item.current_stock_quantity = running_qty
        item.save(update_fields=["current_stock_quantity", "updated_at"])

    return len(spec.inventory), total_movements


def _seed_single_scenario(
    spec: ScenarioSpec,
    owner: User,
    seed: int,
    reference_date: date,
    reset: bool,
) -> ScenarioSeedResult:
    rng = _derive_rng(seed, spec.key)
    existing = Business.objects.filter(business_code=spec.business_code).first()
    reset_performed = False

    if existing is not None:
        if not reset:
            return ScenarioSeedResult(
                scenario=spec.key,
                business_code=spec.business_code,
                business_name=existing.business_name,
                business_id=str(existing.id),
                skipped_existing=True,
                customers=Customer.objects.filter(business=existing).count(),
                suppliers=Supplier.objects.filter(business=existing).count(),
                data_sources=FinancialDataSource.objects.filter(business=existing).count(),
                invoices=Invoice.objects.filter(business=existing).count(),
                customer_invoices=Invoice.objects.filter(
                    business=existing, invoice_type=InvoiceType.CUSTOMER_INVOICE
                ).count(),
                supplier_invoices=Invoice.objects.filter(
                    business=existing, invoice_type=InvoiceType.SUPPLIER_INVOICE
                ).count(),
                invoice_payments=InvoicePayment.objects.filter(business=existing).count(),
                transactions=FinancialTransaction.objects.filter(business=existing).count(),
                inventory_items=InventoryItem.objects.filter(business=existing).count(),
                inventory_movements=InventoryMovement.objects.filter(business=existing).count(),
                loans=LoanLiability.objects.filter(business=existing).count(),
                notifications=Notification.objects.filter(business=existing).count(),
            )
        _delete_demo_business_records(existing)
        reset_performed = True

    window_start = _shift_months(reference_date, -11)

    business = Business(
        business_name=spec.business_name,
        business_code=spec.business_code,
        business_type=spec.business_type,
        industry=spec.industry,
        registration_type=spec.registration_type,
        gstin=None,  # Intentionally blank so no real GSTIN is ever imitated
        address=spec.address,
        city=spec.city,
        state=spec.state,
        pincode=spec.pincode,
        country="India",
        establishment_date=window_start - timedelta(days=rng.randint(700, 1800)),
        annual_turnover_range=spec.annual_turnover_range,
        employee_count_range=spec.employee_count_range,
        preferred_currency="INR",
        is_active=True,
        created_by=owner,
    )
    business.full_clean()
    business.save()

    BusinessMembership.objects.create(
        business=business,
        user=owner,
        role=MembershipRole.OWNER,
        status=MembershipStatus.ACTIVE,
        invited_by=owner,
    )

    data_sources = _create_data_sources(business, spec, owner, window_start, reference_date)
    customers, suppliers = _create_counterparties(business, spec)
    inv_items_count, inv_movements_count = _seed_inventory(
        business, spec, owner, data_sources["inventory"], window_start, reference_date, rng
    )

    tx_counter = 0
    payment_counter = 0
    cust_inv_count = 0
    supp_inv_count = 0
    overdue_cust_invoices: list[Invoice] = []

    def next_tx(
        *,
        tx_date: date,
        tx_type: str,
        category: str,
        amount: Decimal,
        direction: str,
        description: str,
        counterparty: str = "",
        customer: Customer | None = None,
        supplier: Supplier | None = None,
        data_source: FinancialDataSource | None = None,
        recon_status: str = ReconciliationStatus.RECONCILED,
    ) -> FinancialTransaction:
        nonlocal tx_counter
        tx_counter += 1
        q_amount = quantize_money(amount)
        tx = FinancialTransaction(
            business=business,
            external_reference=f"{spec.business_code}-TX-{tx_counter:04d}",
            idempotency_key=f"demo:{spec.key}:s{seed}:tx:{tx_counter:04d}",
            transaction_date=tx_date,
            description=description,
            transaction_type=tx_type,
            category=category,
            amount=q_amount,
            currency="INR",
            direction=direction,
            counterparty=counterparty,
            customer=customer,
            supplier=supplier,
            data_source=data_source or data_sources["bank"],
            reconciliation_status=recon_status,
        )
        tx.full_clean()
        tx.save()
        return tx

    # 1. Generate 12 months of recurring payroll, rent, utilities, and operating expenses
    for month_idx in range(12):
        month_date = _shift_months(window_start, month_idx)
        payroll_date = min(_clamp_day(month_date.year, month_date.month, 3), reference_date)
        rent_date = min(_clamp_day(month_date.year, month_date.month, 5), reference_date)
        util_date = min(_clamp_day(month_date.year, month_date.month, 12), reference_date)

        # Slight realistic variation
        payroll_var = Decimal(str(rng.randint(96, 105))) / Decimal("100")
        util_var = Decimal(str(rng.randint(88, 118))) / Decimal("100")

        next_tx(
            tx_date=payroll_date,
            tx_type=TransactionType.PAYROLL,
            category="SALARIES_AND_PAYROLL",
            amount=quantize_money(spec.monthly_payroll * payroll_var),
            direction=TransactionDirection.DEBIT,
            description=f"Monthly staff payroll ({month_date.strftime('%b %Y')})",
            counterparty="Employee Payroll Batch (Demo)",
        )
        next_tx(
            tx_date=rent_date,
            tx_type=TransactionType.EXPENSE,
            category="RENT",
            amount=spec.monthly_rent,
            direction=TransactionDirection.DEBIT,
            description=f"Facility rent ({month_date.strftime('%b %Y')})",
            counterparty="Demo Property Leasing",
        )
        next_tx(
            tx_date=util_date,
            tx_type=TransactionType.EXPENSE,
            category="UTILITIES",
            amount=quantize_money(spec.monthly_utilities * util_var),
            direction=TransactionDirection.DEBIT,
            description=f"Electricity, water & internet ({month_date.strftime('%b %Y')})",
            counterparty="Utility Provider (Demo)",
        )

    # 2. Additional operational expense transactions spread across 12 months
    total_span_days = max(30, (reference_date - window_start).days)
    for _ in range(spec.extra_tx_count):
        cat, low_amt, high_amt = rng.choice(spec.expense_categories)
        offset = rng.randint(0, total_span_days)
        tx_date = window_start + timedelta(days=offset)
        raw_amt = Decimal(str(rng.randint(int(low_amt), int(high_amt))))
        tx_type = (
            TransactionType.PURCHASE
            if "PURCHASE" in cat or "RAW_MATERIAL" in cat
            else TransactionType.EXPENSE
        )
        next_tx(
            tx_date=tx_date,
            tx_type=tx_type,
            category=cat,
            amount=raw_amt,
            direction=TransactionDirection.DEBIT,
            description=f"{cat.replace('_', ' ').title()} expense (demo)",
            counterparty=rng.choice(suppliers).name,
            recon_status=ReconciliationStatus.RECONCILED
            if rng.random() < 0.82
            else ReconciliationStatus.UNRECONCILED,
        )

    # 3. Generate customer invoices with mathematically consistent taxes, payments & linked credits
    for idx in range(1, spec.customer_invoice_count + 1):
        customer = customers[(idx - 1) % len(customers)]
        sales_category = "SALES_REVENUE"
        if spec.revenue_categories:
            position = (idx - 1) % len(customers)
            sales_category = spec.revenue_categories[position % len(spec.revenue_categories)]
        # Chronological distribution across 12 months
        month_idx = min(11, int(((idx - 1) / max(1, spec.customer_invoice_count)) * 12))
        month_date = _shift_months(window_start, month_idx)
        issue_date = min(
            _clamp_day(month_date.year, month_date.month, rng.randint(1, 25)), reference_date
        )
        due_date = issue_date + timedelta(days=rng.choice([15, 30, 45]))

        # Apply revenue trend factor across the 12 months
        progress = month_idx / 11.0
        trend_factor = 1.0 + (spec.revenue_trend_multiplier - 1.0) * progress
        base_low, base_high = spec.avg_cust_invoice
        subtotal = Decimal(str(int(rng.randint(base_low, base_high) * trend_factor)))
        tax_amount = quantize_money(subtotal * spec.tax_rate)
        total_amount = quantize_money(subtotal + tax_amount)

        roll = rng.random()
        if roll < spec.paid_probability:
            payment_status = InvoicePaymentStatus.PAID
        elif roll < spec.paid_probability + spec.partial_probability:
            payment_status = InvoicePaymentStatus.PARTIALLY_PAID
        elif (
            due_date < reference_date
            and roll < spec.paid_probability + spec.partial_probability + spec.overdue_probability
        ) or due_date < reference_date:
            payment_status = InvoicePaymentStatus.OVERDUE
        else:
            payment_status = InvoicePaymentStatus.UNPAID

        invoice = Invoice(
            business=business,
            invoice_number=f"{spec.key.upper()[:3]}-CI-{issue_date.year}-{idx:03d}",
            invoice_type=InvoiceType.CUSTOMER_INVOICE,
            customer=customer,
            issue_date=issue_date,
            due_date=due_date,
            total_amount=total_amount,
            amount_paid=Decimal("0.00"),
            outstanding_amount=total_amount,
            tax_amount=tax_amount,
            currency="INR",
            payment_status=payment_status,
            data_source=data_sources["invoices"],
            notes="Fictional demonstration customer invoice.",
        )
        invoice.full_clean()
        invoice.save()
        cust_inv_count += 1

        if payment_status == InvoicePaymentStatus.PAID:
            pay_date = min(issue_date + timedelta(days=rng.randint(3, 28)), reference_date)
            tx = next_tx(
                tx_date=pay_date,
                tx_type=TransactionType.SALES,
                category=sales_category,
                amount=total_amount,
                direction=TransactionDirection.CREDIT,
                description=f"Receipt for customer invoice {invoice.invoice_number}",
                counterparty=customer.name,
                customer=customer,
                data_source=data_sources["sales"],
            )
            InvoicePayment.objects.create(
                business=business,
                invoice=invoice,
                payment_date=pay_date,
                amount=total_amount,
                payment_reference=f"DEMO-REC-{spec.key.upper()[:3]}-{idx:03d}",
                linked_transaction=tx,
                recorded_by=owner,
                notes="Full receipt (fictional demo).",
            )
            payment_counter += 1
            invoice.amount_paid = total_amount
            invoice.outstanding_amount = Decimal("0.00")
            invoice.save(update_fields=["amount_paid", "outstanding_amount", "updated_at"])
        elif payment_status == InvoicePaymentStatus.PARTIALLY_PAID:
            ratio = Decimal(str(rng.randint(30, 65))) / Decimal("100")
            paid_amt = quantize_money(total_amount * ratio)
            pay_date = min(issue_date + timedelta(days=rng.randint(5, 25)), reference_date)
            tx = next_tx(
                tx_date=pay_date,
                tx_type=TransactionType.SALES,
                category=sales_category,
                amount=paid_amt,
                direction=TransactionDirection.CREDIT,
                description=f"Partial receipt for customer invoice {invoice.invoice_number}",
                counterparty=customer.name,
                customer=customer,
                data_source=data_sources["sales"],
            )
            InvoicePayment.objects.create(
                business=business,
                invoice=invoice,
                payment_date=pay_date,
                amount=paid_amt,
                payment_reference=f"DEMO-PREC-{spec.key.upper()[:3]}-{idx:03d}",
                linked_transaction=tx,
                recorded_by=owner,
                notes="Partial receipt (fictional demo).",
            )
            payment_counter += 1
            invoice.amount_paid = paid_amt
            invoice.outstanding_amount = quantize_money(total_amount - paid_amt)
            if due_date < reference_date and spec.key == "stressed":
                invoice.payment_status = InvoicePaymentStatus.OVERDUE
                overdue_cust_invoices.append(invoice)
            invoice.save(
                update_fields=["amount_paid", "outstanding_amount", "payment_status", "updated_at"]
            )
        elif payment_status == InvoicePaymentStatus.OVERDUE:
            overdue_cust_invoices.append(invoice)

    # 4. Generate supplier invoices with linked supplier payment debit transactions
    for idx in range(1, spec.supplier_invoice_count + 1):
        supplier = suppliers[(idx - 1) % len(suppliers)]
        month_idx = min(11, int(((idx - 1) / max(1, spec.supplier_invoice_count)) * 12))
        month_date = _shift_months(window_start, month_idx)
        issue_date = min(
            _clamp_day(month_date.year, month_date.month, rng.randint(1, 24)), reference_date
        )
        due_date = issue_date + timedelta(days=rng.choice([15, 30, 45]))

        base_low, base_high = spec.avg_supp_invoice
        subtotal = Decimal(str(rng.randint(base_low, base_high)))
        tax_amount = quantize_money(subtotal * spec.tax_rate)
        total_amount = quantize_money(subtotal + tax_amount)

        roll = rng.random()
        if spec.key == "stressed":
            if roll < 0.28:
                payment_status = InvoicePaymentStatus.PAID
            elif roll < 0.50:
                payment_status = InvoicePaymentStatus.PARTIALLY_PAID
            elif due_date < reference_date:
                payment_status = InvoicePaymentStatus.OVERDUE
            else:
                payment_status = InvoicePaymentStatus.UNPAID
        else:
            paid_share, part_paid_share = spec.supplier_paid_split
            if roll < paid_share:
                payment_status = InvoicePaymentStatus.PAID
            elif roll < part_paid_share:
                payment_status = InvoicePaymentStatus.PARTIALLY_PAID
            elif due_date < reference_date:
                payment_status = InvoicePaymentStatus.OVERDUE
            else:
                payment_status = InvoicePaymentStatus.UNPAID

        invoice = Invoice(
            business=business,
            invoice_number=f"{spec.key.upper()[:3]}-SI-{issue_date.year}-{idx:03d}",
            invoice_type=InvoiceType.SUPPLIER_INVOICE,
            supplier=supplier,
            issue_date=issue_date,
            due_date=due_date,
            total_amount=total_amount,
            amount_paid=Decimal("0.00"),
            outstanding_amount=total_amount,
            tax_amount=tax_amount,
            currency="INR",
            payment_status=payment_status,
            data_source=data_sources["invoices"],
            notes="Fictional demonstration supplier invoice.",
        )
        invoice.full_clean()
        invoice.save()
        supp_inv_count += 1

        if payment_status == InvoicePaymentStatus.PAID:
            pay_date = min(issue_date + timedelta(days=rng.randint(4, 26)), reference_date)
            tx = next_tx(
                tx_date=pay_date,
                tx_type=TransactionType.PURCHASE,
                category="SUPPLIER_PAYMENT",
                amount=total_amount,
                direction=TransactionDirection.DEBIT,
                description=f"Payment for supplier invoice {invoice.invoice_number}",
                counterparty=supplier.name,
                supplier=supplier,
            )
            InvoicePayment.objects.create(
                business=business,
                invoice=invoice,
                payment_date=pay_date,
                amount=total_amount,
                payment_reference=f"DEMO-PAY-{spec.key.upper()[:3]}-{idx:03d}",
                linked_transaction=tx,
                recorded_by=owner,
                notes="Full supplier payment (fictional demo).",
            )
            payment_counter += 1
            invoice.amount_paid = total_amount
            invoice.outstanding_amount = Decimal("0.00")
            invoice.save(update_fields=["amount_paid", "outstanding_amount", "updated_at"])
        elif payment_status == InvoicePaymentStatus.PARTIALLY_PAID:
            ratio = Decimal(str(rng.randint(25, 60))) / Decimal("100")
            paid_amt = quantize_money(total_amount * ratio)
            pay_date = min(issue_date + timedelta(days=rng.randint(5, 25)), reference_date)
            tx = next_tx(
                tx_date=pay_date,
                tx_type=TransactionType.PURCHASE,
                category="SUPPLIER_PAYMENT",
                amount=paid_amt,
                direction=TransactionDirection.DEBIT,
                description=f"Partial payment for supplier invoice {invoice.invoice_number}",
                counterparty=supplier.name,
                supplier=supplier,
            )
            InvoicePayment.objects.create(
                business=business,
                invoice=invoice,
                payment_date=pay_date,
                amount=paid_amt,
                payment_reference=f"DEMO-PPAY-{spec.key.upper()[:3]}-{idx:03d}",
                linked_transaction=tx,
                recorded_by=owner,
                notes="Partial supplier payment (fictional demo).",
            )
            payment_counter += 1
            invoice.amount_paid = paid_amt
            invoice.outstanding_amount = quantize_money(total_amount - paid_amt)
            invoice.save(update_fields=["amount_paid", "outstanding_amount", "updated_at"])

    # 5. Loans & liabilities with consistent monthly EMI repayment transactions
    loans_count = 0
    for loan_bp in spec.loans:
        start_date = _shift_months(reference_date, -loan_bp.months_active)
        maturity_date = _shift_months(start_date, loan_bp.tenure_months)
        outstanding = quantize_money(loan_bp.principal * loan_bp.outstanding_ratio)
        next_pay = _clamp_day(reference_date.year, reference_date.month, 10)
        if next_pay <= reference_date:
            nm = _shift_months(reference_date, 1)
            next_pay = _clamp_day(nm.year, nm.month, 10)

        loan = LoanLiability(
            business=business,
            lender_name=loan_bp.lender_name,
            loan_type=loan_bp.loan_type,
            principal_amount=loan_bp.principal,
            outstanding_amount=outstanding,
            interest_rate=loan_bp.interest_rate,
            emi_amount=loan_bp.emi_amount,
            repayment_frequency=loan_bp.repayment_frequency,
            currency="INR",
            start_date=start_date,
            maturity_date=maturity_date,
            next_payment_date=next_pay,
            loan_status=loan_bp.status,
            data_source=data_sources["loans"],
            notes=loan_bp.notes,
        )
        loan.full_clean()
        loan.save()
        loans_count += 1

        # Record monthly EMI repayments in the 12-month window (fewer for overdue loans)
        months_to_record = min(12, loan_bp.months_active)
        if loan_bp.status == "OVERDUE":
            months_to_record = max(1, months_to_record - 3)
        for m_offset in range(months_to_record):
            emi_month = _shift_months(reference_date, -(months_to_record - m_offset))
            emi_date = min(_clamp_day(emi_month.year, emi_month.month, 10), reference_date)
            next_tx(
                tx_date=emi_date,
                tx_type=TransactionType.LOAN_REPAYMENT,
                category="LOAN_EMI",
                amount=loan_bp.emi_amount,
                direction=TransactionDirection.DEBIT,
                description=f"Monthly EMI repayment to {loan_bp.lender_name}",
                counterparty=loan_bp.lender_name,
                data_source=data_sources["loans"],
            )

    # 6. Create notifications reflecting real seeded records
    notif_count = 0
    if overdue_cust_invoices:
        sample = overdue_cust_invoices[0]
        Notification.objects.create(
            user=owner,
            business=business,
            notification_type=NotificationType.OVERDUE_INVOICE,
            title=f"Overdue invoice {sample.invoice_number}",
            message=(
                f"{len(overdue_cust_invoices)} customer invoice(s) are overdue for "
                f"{business.business_name}. Follow up on outstanding receivables."
            ),
            severity=NotificationSeverity.CRITICAL
            if spec.key == "stressed"
            else NotificationSeverity.WARNING,
            related_object_type="Invoice",
            related_object_id=str(sample.id),
            delivery_channels=["IN_APP"],
        )
        notif_count += 1

    if spec.key == "stressed":
        Notification.objects.create(
            user=owner,
            business=business,
            notification_type=NotificationType.CASHFLOW_RISK,
            title=f"Elevated payables & overdue debt ({business.business_name})",
            message=(
                "Multiple supplier invoices and loan facilities are marked overdue in this "
                "fictional stress scenario."
            ),
            severity=NotificationSeverity.CRITICAL,
            related_object_type="Business",
            related_object_id=str(business.id),
            delivery_channels=["IN_APP"],
        )
        notif_count += 1

    return ScenarioSeedResult(
        scenario=spec.key,
        business_code=business.business_code,
        business_name=business.business_name,
        business_id=str(business.id),
        skipped_existing=False,
        reset_performed=reset_performed,
        customers=len(customers),
        suppliers=len(suppliers),
        data_sources=len(data_sources),
        invoices=cust_inv_count + supp_inv_count,
        customer_invoices=cust_inv_count,
        supplier_invoices=supp_inv_count,
        invoice_payments=payment_counter,
        transactions=tx_counter,
        inventory_items=inv_items_count,
        inventory_movements=inv_movements_count,
        loans=loans_count,
        notifications=notif_count,
    )


def seed_demo_scenarios(
    *,
    scenario_keys: list[str],
    seed: int = 42,
    reset: bool = False,
    reference_date: date | None = None,
    owner_email: str = DEFAULT_DEMO_OWNER_EMAIL,
) -> SeedSummary:
    """Seed one or more fictional MSME demo scenarios inside DB transactions."""
    if reset and _is_production_settings():
        raise RuntimeError("Resetting demo data is disabled in production environments.")

    effective_ref_date = reference_date or date.today()
    summary = SeedSummary(
        seed=seed,
        reference_date=effective_ref_date,
        owner_email=owner_email.strip().lower(),
    )

    with transaction.atomic():
        owner = _get_or_create_demo_owner(summary.owner_email)
        for key in scenario_keys:
            spec = SCENARIO_SPECS[key]
            result = _seed_single_scenario(
                spec=spec,
                owner=owner,
                seed=seed,
                reference_date=effective_ref_date,
                reset=reset,
            )
            summary.scenarios.append(result)

    return summary
