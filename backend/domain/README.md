# `backend/domain/` — Financial Calculation Layer

This directory contains **pure Python financial logic** decoupled from Django REST Framework, HTTP requests, database sessions, and frontend code.

## Import rules
- **Allowed**: Python standard library (`decimal`, `dataclasses`, `datetime`, `typing`, `math`).
- **Forbidden**: `django.http`, `rest_framework`, external HTTP/OCR/ML SDKs.

## Precision rules
- Always use `domain.money.to_decimal` / `quantize_money` / `safe_divide`.
- Never accept `float` for monetary quantities.
- All engines must return immutable dataclasses containing `engine_version` and source references for explainability.
