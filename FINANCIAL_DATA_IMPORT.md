# MSME360 — Financial Data Import (Phase 14)

End-to-end CSV and Excel (`.xlsx`) financial transaction import pipeline with inspection, column mapping, normalization, validation, conservative duplicate detection, transactional confirmation, and import history.

> **PDF / OCR extraction** is intentionally deferred to **Phase 23**.

---

## 1. Supported Formats & Limits

- **Supported Formats:** UTF-8 CSV (`.csv`) and Excel OpenXML (`.xlsx`, parsed via `openpyxl` in `read_only=True, data_only=True` mode — macros and formulas are never executed).
- **Content Verification:** Rejects spoofed `.xlsx` files that do not start with ZIP magic bytes (`PK\x03\x04`) and rejects non-UTF-8 CSVs.
- **Upload Limits:** Max **5 MB** per file, max **2,000 rows** per import batch.
- **Duplicate File Guard:** SHA-256 checksum check prevents silently re-uploading the same file for the same business (`409 CONFLICT`).

---

## 2. API Endpoints

All routes are mounted under `/api/v1/businesses/{businessId}/imports/` and enforce JWT authentication + `BusinessScopedViewMixin` isolation:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/imports/` | List import history for the business |
| `POST` | `/imports/upload/` | Upload & inspect CSV/XLSX (`multipart/form-data`), returns headers, empty columns, suggested mapping, and preview rows |
| `GET` | `/imports/{importId}/` | Retrieve inspection details, mapping, validation summary, and import result |
| `POST` | `/imports/{importId}/mapping/` | Save user-confirmed column mapping |
| `POST` | `/imports/{importId}/validate/` | Normalize values, validate rows, and run conservative duplicate detection |
| `GET` | `/imports/{importId}/preview/` | Fetch raw preview and validated normalized rows |
| `POST` | `/imports/{importId}/confirm/` | Explicitly import approved valid rows inside `transaction.atomic()` |

---

## 3. Normalization & Validation Rules

- **Dates:** Accepts `YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`, `YYYY/MM/DD`, `MM/DD/YYYY`, `DD MMM YYYY`, `DD %B YYYY`, `DD-MMM-YYYY`, and Excel date/datetime values.
- **INR Amounts:** Strips `₹`, `INR`, `Rs.`, commas, and whitespace; converts accounting parentheses `(12,500.00)` to negative values; supports single signed `amount` column OR separate `debit_amount`/`credit_amount` columns.
- **Transaction Types:** Maps common labels (`sale`, `revenue`, `purchase`, `payroll`, `salary`, `gst`, `tax`, `emi`, `refund`, `transfer`, etc.) to `TransactionType` enum values with warnings on fallback defaults.
- **Duplicate Detection (Conservative):** Flags `DUPLICATE_CANDIDATE` (never auto-deletes) when:
  1. Exact `external_reference` + `transaction_date` + `amount` + `direction` matches an existing transaction.
  2. Matching `transaction_date` + `amount` + `direction` AND overlapping normalized description.
  3. Repeated row signature inside the same uploaded file.
- **Idempotency:** Each imported row receives `idempotency_key = "import:{importId}:row:{rowNumber}"`. Repeating `POST /confirm/` returns `409 CONFLICT`.

---

## 4. Security & Retention

- Files are stored privately under `backend/media/imports/{business_id}/{source_id}/` (gitignored; never served via public HTTP URLs).
- Path traversal is blocked using `Path.resolve()` containment checks and filename sanitization.
- Temporary raw uploaded binaries are **deleted automatically after import confirmation**; compact JSON validation/result summaries remain for import history review.

---

## 5. Known Limitations

- Supports transaction imports; invoice line-item imports and OCR/PDF extraction are out of scope (Phase 23).
- Rollback/undo of confirmed import batches is not yet implemented.
- Staged import metadata JSON lives on local disk; production deployments should map this to private object storage.
