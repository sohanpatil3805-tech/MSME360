# `backend/intelligence/` — AI/ML & OCR Service Layer

This directory defines pluggable contracts and future adapters for:
- Document OCR (`OcrExtractor`) — English, Marathi, Hindi invoices (Phase 3).
- Cash-flow forecasting models (`CashFlowForecaster`) — Phase 4+.
- Anomaly / default risk scoring (`RiskModel`) — Phase 5+.

## Rules
- Never emit fake predictions or hardcoded probabilities.
- Return `insufficient_data=True` when required inputs are absent or below minimum coverage.
- Always return `ModelProvenance` (provider, version, timestamp) for auditability.
- Keep vendor SDK imports isolated inside concrete adapter modules added in later phases.
