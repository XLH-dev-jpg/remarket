"""Transparent score aggregation and validation for RE:MARKET."""
from __future__ import annotations

from typing import Any

BASE_WEIGHTS = {
    "functionality_match": 30.0,
    "budget_fit": 25.0,
    "risk_match": 20.0,
    "condition_quality": 15.0,
    "brand_attitude": 10.0,
}
DIMENSIONS = tuple(BASE_WEIGHTS)


def clamp_score(value: Any) -> float:
    """Convert a model-provided dimension score into a bounded float."""
    if isinstance(value, bool):
        raise ValueError("boolean is not a valid score")
    number = float(value)
    if not 0 <= number <= 100:
        raise ValueError("score must be between 0 and 100")
    return number


def weights_for_sensitivity(sensitivity: str | None) -> dict[str, float]:
    """Use PPT base weights and adjust the risk dimension by sensitivity.

    High sensitivity raises risk from 20 to 30 percentage points; low lowers it
    to 10. The other four dimensions are scaled proportionally so the sum stays
    exactly 100. Medium keeps the PPT's original 30/25/20/15/10 distribution.
    """
    risk_weight = {"高": 30.0, "high": 30.0, "低": 10.0, "low": 10.0}.get(
        (sensitivity or "中").lower(), 20.0
    )
    non_risk_base = sum(v for k, v in BASE_WEIGHTS.items() if k != "risk_match")
    scale = (100.0 - risk_weight) / non_risk_base
    weights = {
        key: (risk_weight if key == "risk_match" else value * scale)
        for key, value in BASE_WEIGHTS.items()
    }
    return weights


def calculate_total(parts: dict[str, Any], sensitivity: str | None = "中") -> tuple[int, dict[str, float]]:
    """Recalculate the aggregate score; never trust a model-supplied total."""
    normalized = {key: clamp_score(parts[key]) for key in DIMENSIONS}
    weights = weights_for_sensitivity(sensitivity)
    total = sum(normalized[key] * weights[key] / 100.0 for key in DIMENSIONS)
    return int(max(0.0, min(100.0, total)) + 0.5), weights


def grade_for_score(score: float) -> str:
    if score >= 90:
        return "强烈推荐"
    if score >= 80:
        return "推荐"
    if score >= 70:
        return "谨慎推荐"
    return "不推荐"


def evidence_is_grounded(evidence: str, source_texts: list[str]) -> bool:
    """Evidence must be a verbatim, non-empty substring of supplied source text."""
    quote = str(evidence or "").strip()
    return bool(quote) and any(quote in str(source or "") for source in source_texts)
