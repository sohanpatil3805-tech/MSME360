"""Abstract contracts for future OCR, forecasting, and risk intelligence adapters.

No concrete ML or OCR predictions are fabricated in Phase 1. Adapters registered
in later phases must implement these protocols and emit model provenance and
confidence metadata so all outputs remain auditable and explainable.
"""

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Protocol


@dataclass(frozen=True)
class ModelProvenance:
    provider_name: str
    model_version: str
    executed_at: datetime
    is_deterministic_fallback: bool = False


@dataclass(frozen=True)
class ExtractedField:
    name: str
    value: str | None
    confidence: Decimal | None = None


@dataclass(frozen=True)
class OcrExtractionResult:
    provenance: ModelProvenance
    language_detected: str | None
    overall_confidence: Decimal | None
    fields: dict[str, ExtractedField] = field(default_factory=dict)
    raw_metadata: dict[str, str] = field(default_factory=dict)


class OcrExtractor(Protocol):
    """Contract for invoice OCR providers (English, Marathi, Hindi scripts)."""

    def extract(self, document_bytes: bytes, mime_type: str) -> OcrExtractionResult: ...


@dataclass(frozen=True)
class ForecastPoint:
    bucket_date: date
    projected_inflow: Decimal
    projected_outflow: Decimal
    lower_bound_balance: Decimal | None = None
    upper_bound_balance: Decimal | None = None


@dataclass(frozen=True)
class ForecastResult:
    provenance: ModelProvenance
    horizon_days: int
    points: tuple[ForecastPoint, ...] = ()
    insufficient_data: bool = False


class CashFlowForecaster(Protocol):
    """Contract for pluggable cash-flow forecasting engines."""

    def forecast(self, history: list[dict[str, Decimal | date]], horizon_days: int) -> ForecastResult: ...


@dataclass(frozen=True)
class RiskAssessmentResult:
    provenance: ModelProvenance
    risk_band: str | None
    signals: tuple[str, ...] = ()
    insufficient_data: bool = False


class RiskModel(Protocol):
    """Contract for explainable risk/anomaly scoring adapters."""

    def score(self, features: dict[str, Decimal | int | str]) -> RiskAssessmentResult: ...
