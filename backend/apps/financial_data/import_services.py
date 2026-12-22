"""Secure CSV & Excel (.xlsx) financial transaction import pipeline (Phase 14).

Supports upload inspection, column mapping, normalization, validation,
conservative duplicate detection, transactional confirmation, and import history.
Reuses FinancialDataSource and FinancialTransaction — zero new models/migrations.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any
from uuid import UUID

import openpyxl
from django.conf import settings
from django.db import transaction
from rest_framework import status as http_status

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.businesses.models import Business
from apps.core.exceptions import DomainAPIError
from apps.financial_data.models import (
    DataSourceType,
    FinancialDataSource,
    FinancialTransaction,
    ProcessingStatus,
    ReconciliationStatus,
    TransactionDirection,
    TransactionType,
)
from apps.financial_data.services import create_transaction
from domain.money import quantize_money

MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_IMPORT_ROWS = 2000
ALLOWED_EXTENSIONS = {".csv", ".xlsx"}
ZIP_MAGIC = b"PK\x03\x04"

TARGET_FIELDS: tuple[str, ...] = (
    "transaction_date",
    "description",
    "amount",
    "debit_amount",
    "credit_amount",
    "direction",
    "transaction_type",
    "category",
    "counterparty",
    "external_reference",
)

HEADER_SYNONYMS: dict[str, tuple[str, ...]] = {
    "transaction_date": (
        "date",
        "txn date",
        "transaction date",
        "tx date",
        "value date",
        "posting date",
    ),
    "description": ("description", "narration", "particulars", "details", "memo", "remarks"),
    "amount": ("amount", "txn amount", "transaction amount", "value", "total"),
    "debit_amount": ("debit", "withdrawal", "dr", "outflow", "debit amount"),
    "credit_amount": ("credit", "deposit", "cr", "inflow", "credit amount"),
    "direction": ("direction", "type dr/cr", "dr/cr", "flow"),
    "transaction_type": (
        "type",
        "transaction type",
        "txn type",
        "tx type",
        "entry type",
        "voucher type",
    ),
    "category": ("category", "head", "account head", "group", "expense head"),
    "counterparty": (
        "counterparty",
        "party",
        "vendor",
        "customer",
        "supplier",
        "payee",
        "payer",
        "name",
    ),
    "external_reference": (
        "reference",
        "ref",
        "utr",
        "cheque",
        "check",
        "ref no",
        "external ref",
        "txn id",
        "id",
    ),
}

DATE_FORMATS = (
    "%Y-%m-%d",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%d.%m.%Y",
    "%Y/%m/%d",
    "%m/%d/%Y",
    "%d %b %Y",
    "%d %B %Y",
    "%d-%b-%Y",
)

TYPE_KEYWORDS: tuple[tuple[str, str], ...] = (
    ("payroll", TransactionType.PAYROLL),
    ("salary", TransactionType.PAYROLL),
    ("wages", TransactionType.PAYROLL),
    ("gst", TransactionType.TAX),
    ("tax", TransactionType.TAX),
    ("tds", TransactionType.TAX),
    ("emi", TransactionType.LOAN_REPAYMENT),
    ("loan repay", TransactionType.LOAN_REPAYMENT),
    ("loan disburse", TransactionType.LOAN_DISBURSEMENT),
    ("owner draw", TransactionType.OWNER_DRAW),
    ("drawing", TransactionType.OWNER_DRAW),
    ("owner contrib", TransactionType.OWNER_CONTRIBUTION),
    ("capital", TransactionType.OWNER_CONTRIBUTION),
    ("transfer", TransactionType.BANK_TRANSFER),
    ("refund", TransactionType.REFUND),
    ("purchase", TransactionType.PURCHASE),
    ("inventory", TransactionType.PURCHASE),
    ("stock", TransactionType.PURCHASE),
    ("sale", TransactionType.SALES),
    ("revenue", TransactionType.SALES),
    ("receipt", TransactionType.SALES),
    ("income", TransactionType.SALES),
    ("expense", TransactionType.EXPENSE),
    ("rent", TransactionType.EXPENSE),
    ("utility", TransactionType.EXPENSE),
    ("utilities", TransactionType.EXPENSE),
    ("marketing", TransactionType.EXPENSE),
    ("freight", TransactionType.EXPENSE),
)

_CURRENCY_CLEAN_RE = re.compile(r"[₹,\s]|(?i:\binr\b)|(?i:\brs\.?)")


def _imports_root() -> Path:
    root = Path(settings.BASE_DIR) / "media" / "imports"
    root.mkdir(parents=True, exist_ok=True)
    return root.resolve()


def _import_dir(business_id: UUID, source_id: UUID) -> Path:
    root = _imports_root()
    target = (root / str(business_id) / str(source_id)).resolve()
    if root not in target.parents:
        raise DomainAPIError(
            message="Invalid import storage path.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    target.mkdir(parents=True, exist_ok=True)
    return target


def _state_path(business_id: UUID, source_id: UUID) -> Path:
    return _import_dir(business_id, source_id) / "state.json"


def _load_state(source: FinancialDataSource) -> dict[str, Any]:
    path = _state_path(source.business_id, source.id)
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def _save_state(source: FinancialDataSource, state: dict[str, Any]) -> None:
    path = _state_path(source.business_id, source.id)
    path.write_text(json.dumps(state, ensure_ascii=False, default=str), encoding="utf-8")


def _sanitize_filename(raw_name: str) -> str:
    base = Path(raw_name or "upload").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).strip("._")
    return cleaned or "import_file"


def _cell_to_str(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value).strip()


def _parse_csv(raw_bytes: bytes) -> tuple[list[str], list[list[str]]]:
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise DomainAPIError(
            message="CSV file must be valid UTF-8 encoded text.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        ) from exc

    reader = csv.reader(io.StringIO(text))
    rows: list[list[str]] = []
    for row in reader:
        cleaned = [cell.strip() for cell in row]
        if any(cleaned):
            rows.append(cleaned)
    if not rows:
        raise DomainAPIError(
            message="The uploaded CSV file is empty.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    headers = [h if h else f"Column {idx + 1}" for idx, h in enumerate(rows[0])]
    data_rows = rows[1:]
    return headers, data_rows


def _parse_xlsx(raw_bytes: bytes) -> tuple[list[str], list[list[str]]]:
    if not raw_bytes.startswith(ZIP_MAGIC):
        raise DomainAPIError(
            message="Invalid Excel (.xlsx) file content. File header does not match XLSX format.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    try:
        wb = openpyxl.load_workbook(
            io.BytesIO(raw_bytes),
            read_only=True,
            data_only=True,  # Read cached values only; never evaluate formulas/macros
        )
    except Exception as exc:
        raise DomainAPIError(
            message="Could not parse the Excel (.xlsx) workbook. Confirm it is not corrupted or password-protected.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        ) from exc

    try:
        sheet = wb.active
        if sheet is None:
            raise DomainAPIError(
                message="Excel workbook contains no readable worksheet.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
            )
        rows: list[list[str]] = []
        for idx, raw_row in enumerate(sheet.iter_rows(values_only=True)):
            if idx > MAX_IMPORT_ROWS + 5:
                break
            cleaned = [_cell_to_str(cell) for cell in raw_row]
            if any(cleaned):
                rows.append(cleaned)
    finally:
        wb.close()

    if not rows:
        raise DomainAPIError(
            message="The uploaded Excel worksheet is empty.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    headers = [h if h else f"Column {idx + 1}" for idx, h in enumerate(rows[0])]
    data_rows = rows[1:]
    return headers, data_rows


def suggest_column_mapping(headers: list[str]) -> dict[str, str]:
    """Return conservative auto-mapping suggestions without silently guessing ambiguous columns."""
    suggestions: dict[str, str] = {}
    used_headers: set[str] = set()

    for field in TARGET_FIELDS:
        synonyms = HEADER_SYNONYMS[field]
        matches = []
        for header in headers:
            if header in used_headers:
                continue
            normalized = re.sub(r"[^a-z0-9/ ]+", " ", header.lower()).strip()
            if normalized in synonyms or any(syn == normalized for syn in synonyms):
                matches.append(header)
        if len(matches) == 1:
            suggestions[field] = matches[0]
            used_headers.add(matches[0])
    return suggestions


def _normalize_date(raw: str) -> date | None:
    cleaned = raw.strip()
    if not cleaned:
        return None
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            continue
    return None


def _normalize_amount(raw: str) -> Decimal | None:
    cleaned = raw.strip()
    if not cleaned:
        return None
    is_paren_negative = cleaned.startswith("(") and cleaned.endswith(")")
    if is_paren_negative:
        cleaned = cleaned[1:-1].strip()
    cleaned = _CURRENCY_CLEAN_RE.sub("", cleaned)
    if not cleaned:
        return None
    try:
        value = Decimal(cleaned)
    except InvalidOperation:
        return None
    if not value.is_finite():
        return None
    if is_paren_negative:
        value = -abs(value)
    return quantize_money(value)


def _normalize_transaction_type(raw: str, direction: str | None) -> tuple[str, list[str]]:
    warnings: list[str] = []
    cleaned = raw.strip()
    if not cleaned:
        fallback = (
            TransactionType.SALES
            if direction == TransactionDirection.CREDIT
            else TransactionType.EXPENSE
        )
        return fallback, ["Transaction type missing; defaulted based on direction."]

    upper = cleaned.upper().replace(" ", "_")
    if upper in TransactionType.values:
        return upper, warnings

    lowered = cleaned.lower()
    for keyword, tx_type in TYPE_KEYWORDS:
        if keyword in lowered:
            return tx_type, warnings

    fallback = (
        TransactionType.SALES
        if direction == TransactionDirection.CREDIT
        else TransactionType.EXPENSE
    )
    return fallback, [f"Unrecognized transaction type '{cleaned}'; defaulted to {fallback}."]


def _normalize_category(raw: str, tx_type: str) -> str:
    cleaned = raw.strip()
    if not cleaned:
        return tx_type if tx_type in TransactionType.values else "UNCATEGORIZED"
    return re.sub(r"[^A-Z0-9_]+", "_", cleaned.upper()).strip("_") or "UNCATEGORIZED"


def upload_and_inspect_import(
    *,
    business: Business,
    actor: User,
    uploaded_file,
    source_type: str = DataSourceType.BANK_STATEMENT,
    request=None,
) -> dict[str, Any]:
    """Validate, persist privately, and inspect an uploaded CSV or XLSX file."""
    if uploaded_file is None:
        raise DomainAPIError(
            message="No file was provided.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    safe_name = _sanitize_filename(uploaded_file.name)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise DomainAPIError(
            message=f"Unsupported file format '{ext or 'unknown'}'. Upload a .csv or .xlsx file.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    if uploaded_file.size > MAX_IMPORT_FILE_BYTES:
        raise DomainAPIError(
            message="File exceeds the 5 MB upload limit.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    raw_bytes = uploaded_file.read()
    if len(raw_bytes) > MAX_IMPORT_FILE_BYTES:
        raise DomainAPIError(
            message="File exceeds the 5 MB upload limit.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    checksum = hashlib.sha256(raw_bytes).hexdigest()
    duplicate_source = (
        FinancialDataSource.objects.filter(
            business=business,
            file_checksum_sha256=checksum,
        )
        .exclude(processing_status=ProcessingStatus.FAILED)
        .first()
    )
    if duplicate_source is not None:
        raise DomainAPIError(
            message=(
                f"This exact file has already been uploaded as "
                f"'{duplicate_source.original_filename}'."
            ),
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
            details={"existing_import_id": str(duplicate_source.id)},
        )

    headers, data_rows = _parse_csv(raw_bytes) if ext == ".csv" else _parse_xlsx(raw_bytes)
    if len(data_rows) > MAX_IMPORT_ROWS:
        raise DomainAPIError(
            message=f"File has {len(data_rows)} rows, exceeding the maximum of {MAX_IMPORT_ROWS} rows per import.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    if source_type not in DataSourceType.values:
        source_type = DataSourceType.BANK_STATEMENT

    # Pad/trim rows to header length
    normalized_rows: list[list[str]] = []
    for row in data_rows:
        padded = row[: len(headers)] + [""] * max(0, len(headers) - len(row))
        normalized_rows.append(padded)

    empty_columns = [
        header
        for idx, header in enumerate(headers)
        if all(not r[idx].strip() for r in normalized_rows)
    ]
    suggested_mapping = suggest_column_mapping(headers)

    source = FinancialDataSource(
        business=business,
        source_type=source_type,
        original_filename=safe_name,
        file_storage_ref=f"imports/{business.id}/pending/{safe_name}",
        file_checksum_sha256=checksum,
        processing_status=ProcessingStatus.PENDING,
        uploaded_by=actor,
    )
    source.full_clean()
    source.save()
    source.file_storage_ref = f"imports/{business.id}/{source.id}/{safe_name}"
    source.save(update_fields=["file_storage_ref", "updated_at"])

    imp_dir = _import_dir(business.id, source.id)
    (imp_dir / f"raw{ext}").write_bytes(raw_bytes)

    state = {
        "import_id": str(source.id),
        "filename": safe_name,
        "extension": ext,
        "headers": headers,
        "total_rows": len(normalized_rows),
        "empty_columns": empty_columns,
        "suggested_mapping": suggested_mapping,
        "mapping": suggested_mapping,
        "raw_rows": normalized_rows,
        "validation_rows": [],
        "validation_summary": None,
        "import_result": None,
    }
    _save_state(source, state)

    record_audit_event(
        action="financial_data.import_uploaded",
        entity_type="FinancialDataSource",
        entity_id=source.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"filename": safe_name, "rows": len(normalized_rows), "format": ext},
    )

    return _build_inspection_payload(source, state)


def _build_inspection_payload(source: FinancialDataSource, state: dict[str, Any]) -> dict[str, Any]:
    headers = state.get("headers", [])
    raw_rows = state.get("raw_rows", [])
    preview = [dict(zip(headers, row, strict=False)) for row in raw_rows[:25]]
    return {
        "import_id": str(source.id),
        "filename": source.original_filename,
        "source_type": source.source_type,
        "processing_status": source.processing_status,
        "uploaded_at": source.uploaded_at.isoformat(),
        "headers": headers,
        "total_rows": state.get("total_rows", len(raw_rows)),
        "empty_columns": state.get("empty_columns", []),
        "suggested_mapping": state.get("suggested_mapping", {}),
        "mapping": state.get("mapping", {}),
        "preview_rows": preview,
        "validation_summary": state.get("validation_summary"),
        "import_result": state.get("import_result"),
    }


def save_import_mapping(
    *,
    source: FinancialDataSource,
    mapping: dict[str, str],
) -> dict[str, Any]:
    state = _load_state(source)
    headers = set(state.get("headers", []))
    cleaned: dict[str, str] = {}
    for field_name, col_name in mapping.items():
        if field_name not in TARGET_FIELDS:
            continue
        if not col_name:
            continue
        if col_name not in headers:
            raise DomainAPIError(
                message=f"Mapped column '{col_name}' does not exist in the uploaded file.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
            )
        cleaned[field_name] = col_name

    if "transaction_date" not in cleaned:
        raise DomainAPIError(
            message="Mapping for 'transaction_date' is required.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    has_amount = "amount" in cleaned or "debit_amount" in cleaned or "credit_amount" in cleaned
    if not has_amount:
        raise DomainAPIError(
            message="Map either 'amount' or at least one of 'debit_amount' / 'credit_amount'.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    state["mapping"] = cleaned
    _save_state(source, state)
    source.processing_status = ProcessingStatus.VALIDATING
    source.save(update_fields=["processing_status", "updated_at"])
    return _build_inspection_payload(source, state)


def validate_import_rows(*, source: FinancialDataSource) -> dict[str, Any]:
    state = _load_state(source)
    headers: list[str] = state.get("headers", [])
    raw_rows: list[list[str]] = state.get("raw_rows", [])
    mapping: dict[str, str] = state.get("mapping", {})
    if not mapping:
        raise DomainAPIError(
            message="Column mapping must be saved before validating rows.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    header_index = {h: idx for idx, h in enumerate(headers)}

    def val(row: list[str], field: str) -> str:
        col = mapping.get(field)
        if not col:
            return ""
        idx = header_index.get(col)
        if idx is None or idx >= len(row):
            return ""
        return row[idx].strip()

    # Load existing transactions for conservative duplicate checks
    existing_txs = list(
        FinancialTransaction.objects.filter(business=source.business).values(
            "id",
            "transaction_date",
            "amount",
            "direction",
            "description",
            "external_reference",
        )
    )
    by_exact_ref: dict[tuple[str, date, Decimal, str], str] = {}
    by_date_amt_dir: dict[tuple[date, Decimal, str], list[dict[str, Any]]] = {}
    for ex in existing_txs:
        if ex["external_reference"]:
            by_exact_ref[
                (ex["external_reference"], ex["transaction_date"], ex["amount"], ex["direction"])
            ] = str(ex["id"])
        key = (ex["transaction_date"], ex["amount"], ex["direction"])
        by_date_amt_dir.setdefault(key, []).append(ex)

    seen_in_file: set[tuple[date, Decimal, str, str]] = set()
    validated_rows: list[dict[str, Any]] = []

    counts = {"total": 0, "valid": 0, "warning": 0, "duplicate_candidate": 0, "invalid": 0}
    total_valid_amount = Decimal("0.00")

    for row_num, raw_row in enumerate(raw_rows, start=1):
        counts["total"] += 1
        original = dict(zip(headers, raw_row, strict=False))
        errors: list[str] = []
        warnings: list[str] = []
        duplicate_reason: str | None = None

        raw_date = val(raw_row, "transaction_date")
        tx_date = _normalize_date(raw_date)
        if tx_date is None:
            errors.append(f"Invalid or missing date: '{raw_date}'.")

        raw_desc = val(raw_row, "description")
        raw_ref = val(raw_row, "external_reference")
        raw_cp = val(raw_row, "counterparty")
        raw_dir = val(raw_row, "direction").upper()
        raw_type = val(raw_row, "transaction_type")
        raw_cat = val(raw_row, "category")

        amount: Decimal | None = None
        direction: str | None = None

        debit_str = val(raw_row, "debit_amount")
        credit_str = val(raw_row, "credit_amount")
        single_amt_str = val(raw_row, "amount")

        if mapping.get("debit_amount") or mapping.get("credit_amount"):
            d_val = _normalize_amount(debit_str) if debit_str else None
            c_val = _normalize_amount(credit_str) if credit_str else None
            if debit_str and d_val is None:
                errors.append(f"Invalid debit amount: '{debit_str}'.")
            if credit_str and c_val is None:
                errors.append(f"Invalid credit amount: '{credit_str}'.")
            if d_val and d_val > Decimal("0.00") and c_val and c_val > Decimal("0.00"):
                errors.append("Row has both debit and credit values populated.")
            elif c_val is not None and c_val != Decimal("0.00"):
                amount = abs(c_val)
                direction = TransactionDirection.CREDIT
            elif d_val is not None and d_val != Decimal("0.00"):
                amount = abs(d_val)
                direction = TransactionDirection.DEBIT
            else:
                errors.append("Missing positive debit or credit amount.")
        else:
            parsed_amt = _normalize_amount(single_amt_str)
            if parsed_amt is None or parsed_amt == Decimal("0.00"):
                errors.append(f"Invalid or zero amount: '{single_amt_str}'.")
            else:
                if raw_dir in {"CREDIT", "CR", "INFLOW", "INCOME"}:
                    direction = TransactionDirection.CREDIT
                    amount = abs(parsed_amt)
                elif raw_dir in {"DEBIT", "DR", "OUTFLOW", "EXPENSE"}:
                    direction = TransactionDirection.DEBIT
                    amount = abs(parsed_amt)
                elif parsed_amt < Decimal("0.00"):
                    direction = TransactionDirection.DEBIT
                    amount = abs(parsed_amt)
                else:
                    direction = TransactionDirection.CREDIT
                    amount = parsed_amt
                    if not raw_dir:
                        warnings.append(
                            "No direction column mapped; positive amount assumed CREDIT."
                        )

        tx_type, type_warnings = _normalize_transaction_type(raw_type, direction)
        warnings.extend(type_warnings)
        category = _normalize_category(raw_cat, tx_type)

        if not raw_desc:
            warnings.append("Description is blank.")

        # Duplicate detection (conservative)
        if not errors and tx_date is not None and amount is not None and direction is not None:
            if raw_ref and (raw_ref, tx_date, amount, direction) in by_exact_ref:
                duplicate_reason = (
                    f"Matches existing transaction with same reference '{raw_ref}', "
                    f"date {tx_date.isoformat()}, amount {amount}, and direction {direction}."
                )
            elif (tx_date, amount, direction) in by_date_amt_dir:
                desc_norm = raw_desc.lower().strip()
                for ex in by_date_amt_dir[(tx_date, amount, direction)]:
                    ex_desc = (ex["description"] or "").lower().strip()
                    if (
                        desc_norm
                        and ex_desc
                        and (desc_norm[:20] in ex_desc or ex_desc[:20] in desc_norm)
                    ):
                        duplicate_reason = (
                            f"Potential duplicate: matches date {tx_date.isoformat()}, "
                            f"amount {amount}, direction {direction}, and similar description."
                        )
                        break

            file_sig = (tx_date, amount, direction, raw_desc.lower()[:40])
            if not duplicate_reason and file_sig in seen_in_file:
                duplicate_reason = "Potential duplicate row within the same uploaded file."
            seen_in_file.add(file_sig)

        if errors:
            row_status = "INVALID"
            counts["invalid"] += 1
        elif duplicate_reason:
            row_status = "DUPLICATE_CANDIDATE"
            counts["duplicate_candidate"] += 1
        elif warnings:
            row_status = "WARNING"
            counts["warning"] += 1
            total_valid_amount += amount or Decimal("0.00")
        else:
            row_status = "VALID"
            counts["valid"] += 1
            total_valid_amount += amount or Decimal("0.00")

        validated_rows.append(
            {
                "row_number": row_num,
                "status": row_status,
                "original": original,
                "normalized": {
                    "transaction_date": tx_date.isoformat() if tx_date else None,
                    "description": raw_desc,
                    "amount": str(amount) if amount is not None else None,
                    "direction": direction,
                    "transaction_type": tx_type,
                    "category": category,
                    "counterparty": raw_cp,
                    "external_reference": raw_ref,
                    "currency": source.business.preferred_currency or "INR",
                },
                "errors": errors,
                "warnings": warnings,
                "duplicate_reason": duplicate_reason,
            }
        )

    summary = {
        **counts,
        "total_valid_amount": str(quantize_money(total_valid_amount)),
    }
    state["validation_rows"] = validated_rows
    state["validation_summary"] = summary
    _save_state(source, state)

    return {
        "import_id": str(source.id),
        "summary": summary,
        "rows": validated_rows,
    }


def get_import_preview(*, source: FinancialDataSource) -> dict[str, Any]:
    state = _load_state(source)
    return {
        "import_id": str(source.id),
        "filename": source.original_filename,
        "processing_status": source.processing_status,
        "headers": state.get("headers", []),
        "mapping": state.get("mapping", {}),
        "summary": state.get("validation_summary"),
        "rows": state.get("validation_rows", []),
        "preview_rows": [
            dict(zip(state.get("headers", []), r, strict=False))
            for r in state.get("raw_rows", [])[:25]
        ],
    }


def confirm_import(
    *,
    source: FinancialDataSource,
    actor: User,
    approved_row_numbers: list[int] | None = None,
    include_duplicates: bool = False,
    request=None,
) -> dict[str, Any]:
    if source.processing_status in {ProcessingStatus.PROCESSED, ProcessingStatus.PARTIAL}:
        state = _load_state(source)
        if state.get("import_result"):
            raise DomainAPIError(
                message="This import batch has already been confirmed and imported.",
                code="CONFLICT",
                status_code=http_status.HTTP_409_CONFLICT,
                details=state["import_result"],
            )

    state = _load_state(source)
    rows: list[dict[str, Any]] = state.get("validation_rows", [])
    if not rows:
        raise DomainAPIError(
            message="Validate the uploaded file before confirming import.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    approved_set = set(approved_row_numbers) if approved_row_numbers is not None else None
    imported = 0
    skipped = 0
    failed = 0
    failures: list[dict[str, Any]] = []

    with transaction.atomic():
        for row in rows:
            row_num = int(row["row_number"])
            if approved_set is not None and row_num not in approved_set:
                skipped += 1
                continue
            status_val = row["status"]
            if status_val == "INVALID":
                skipped += 1
                continue
            if (
                status_val == "DUPLICATE_CANDIDATE"
                and not include_duplicates
                and approved_set is None
            ):
                skipped += 1
                continue

            norm = row["normalized"]
            try:
                create_transaction(
                    business=source.business,
                    actor=actor,
                    validated_data={
                        "transaction_date": date.fromisoformat(norm["transaction_date"]),
                        "description": norm["description"],
                        "transaction_type": norm["transaction_type"],
                        "category": norm["category"],
                        "amount": Decimal(norm["amount"]),
                        "currency": norm["currency"],
                        "direction": norm["direction"],
                        "counterparty": norm["counterparty"],
                        "external_reference": norm["external_reference"],
                        "idempotency_key": f"import:{source.id}:row:{row_num}",
                        "data_source": source,
                        "reconciliation_status": ReconciliationStatus.UNRECONCILED,
                    },
                    request=request,
                )
                imported += 1
            except DomainAPIError as exc:
                if exc.code == "CONFLICT":
                    skipped += 1
                else:
                    failed += 1
                    failures.append({"row_number": row_num, "error": exc.message})

        if imported > 0 and failed == 0 and skipped == 0:
            source.processing_status = ProcessingStatus.PROCESSED
        elif imported > 0:
            source.processing_status = ProcessingStatus.PARTIAL
        else:
            source.processing_status = ProcessingStatus.FAILED
            source.processing_error = "No valid rows were imported."
        source.save(update_fields=["processing_status", "processing_error", "updated_at"])

    result = {
        "import_id": str(source.id),
        "filename": source.original_filename,
        "status": source.processing_status,
        "total_rows": len(rows),
        "imported_count": imported,
        "skipped_count": skipped,
        "failed_count": failed,
        "failures": failures,
    }
    state["import_result"] = result
    _save_state(source, state)

    # Clean up raw temporary uploaded file after confirmation (retention policy)
    ext = state.get("extension", "")
    if ext in ALLOWED_EXTENSIONS:
        raw_path = _import_dir(source.business_id, source.id) / f"raw{ext}"
        if raw_path.exists():
            raw_path.unlink(missing_ok=True)

    record_audit_event(
        action="financial_data.import_confirmed",
        entity_type="FinancialDataSource",
        entity_id=source.id,
        actor=actor,
        business_id=source.business_id,
        request=request,
        metadata=result,
    )
    return result


def serialize_import_history_item(source: FinancialDataSource) -> dict[str, Any]:
    state = _load_state(source)
    result = state.get("import_result") or {}
    val_summary = state.get("validation_summary") or {}
    return {
        "id": str(source.id),
        "business": str(source.business_id),
        "filename": source.original_filename,
        "source_type": source.source_type,
        "processing_status": source.processing_status,
        "uploaded_at": source.uploaded_at.isoformat(),
        "total_rows": state.get("total_rows", result.get("total_rows", 0)),
        "imported_count": result.get("imported_count", 0),
        "skipped_count": result.get("skipped_count", 0),
        "failed_count": result.get("failed_count", 0),
        "validation_summary": val_summary or None,
        "import_result": result or None,
    }
