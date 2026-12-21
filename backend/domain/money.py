"""Decimal-safe monetary and ratio primitives for all financial engines.

Rules:
- Never accept Python `float` values for money (prevents binary floating-point drift).
- Quantize currency explicitly with ROUND_HALF_UP.
- Serialize monetary outputs to exact strings across API boundaries.
"""

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

MONEY_QUANTUM = Decimal("0.01")
RATE_QUANTUM = Decimal("0.0001")
DEFAULT_CURRENCY = "INR"


def to_decimal(value: Decimal | int | str) -> Decimal:
    """Convert an int, string, or Decimal to Decimal while rejecting floats."""
    if isinstance(value, bool):
        raise TypeError("Boolean values cannot be converted to monetary Decimal.")
    if isinstance(value, float):
        raise TypeError(
            "Float inputs are disallowed for financial calculations. "
            "Pass a Decimal, int, or exact string instead."
        )
    if isinstance(value, Decimal):
        return value
    if isinstance(value, (int, str)):
        try:
            parsed = Decimal(str(value).strip())
        except InvalidOperation as exc:
            raise ValueError(f"Invalid decimal value: {value!r}") from exc
        if not parsed.is_finite():
            raise ValueError(f"Non-finite decimal value is not allowed: {value!r}")
        return parsed
    raise TypeError(f"Unsupported type for Decimal conversion: {type(value).__name__}")


def quantize_money(value: Decimal | int | str, quantum: Decimal = MONEY_QUANTUM) -> Decimal:
    """Round a monetary amount to 2 decimal places (ROUND_HALF_UP)."""
    return to_decimal(value).quantize(quantum, rounding=ROUND_HALF_UP)


def quantize_rate(value: Decimal | int | str, quantum: Decimal = RATE_QUANTUM) -> Decimal:
    """Round a ratio or percentage rate to 4 decimal places (ROUND_HALF_UP)."""
    return to_decimal(value).quantize(quantum, rounding=ROUND_HALF_UP)


def safe_divide(
    numerator: Decimal | int | str,
    denominator: Decimal | int | str,
    *,
    quantum: Decimal = RATE_QUANTUM,
) -> Decimal | None:
    """Divide safely, returning None when the denominator is zero."""
    num = to_decimal(numerator)
    den = to_decimal(denominator)
    if den == Decimal("0"):
        return None
    return (num / den).quantize(quantum, rounding=ROUND_HALF_UP)


def format_decimal_string(value: Decimal | int | str, quantum: Decimal = MONEY_QUANTUM) -> str:
    """Serialize a quantized Decimal to a canonical API string (e.g. '125430.50')."""
    return str(quantize_money(value, quantum=quantum))
