"""Validation helpers for untrusted model output."""
from __future__ import annotations

from typing import Any

from api.scoring import DIMENSIONS, clamp_score, evidence_is_grounded


class ValidationError(ValueError):
    pass


def normalize_requirement(raw: dict[str, Any]) -> dict[str, Any]:
    budget = raw.get("budget_max")
    if budget in ("", "null", "None"):
        budget = None
    if budget is not None:
        if isinstance(budget, bool):
            raise ValidationError("budget_max must be a positive number or null")
        try:
            budget = float(budget)
        except (TypeError, ValueError) as exc:
            raise ValidationError("budget_max must be a positive number or null") from exc
        if budget <= 0 or budget > 1_000_000:
            raise ValidationError("budget_max is outside the accepted range")
    category = str(raw.get("category") or "不限").strip()
    allowed = {"手机", "笔记本", "平板", "耳机", "相机", "其他", "不限"}
    if category not in allowed:
        category = "其他"
    sensitivity = str(raw.get("risk_sensitivity") or "中").strip().lower()
    sensitivity = {"low": "低", "medium": "中", "moderate": "中", "high": "高", "低": "低", "中": "中", "中等": "中", "高": "高"}.get(sensitivity, "中")

    def strings(name: str) -> list[str]:
        value = raw.get(name, [])
        if not isinstance(value, list):
            return []
        return list(dict.fromkeys(str(x).strip() for x in value if str(x).strip()))[:20]

    return {
        "budget_max": budget,
        "category": category,
        "key_factors": strings("key_factors"),
        "indifferent_factors": strings("indifferent_factors"),
        "risk_sensitivity": sensitivity,
    }


def validate_scoring_items(raw: dict[str, Any], candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    values = raw.get("items")
    if not isinstance(values, list):
        raise ValidationError("scoring response must contain an items array")
    allowed = {str(p["id"]): p for p in candidates}
    seen: set[str] = set()
    validated: list[dict[str, Any]] = []
    for item in values:
        if not isinstance(item, dict):
            continue
        product_id = str(item.get("id", ""))
        if product_id not in allowed or product_id in seen:
            continue
        try:
            parts = {key: clamp_score(item[key]) for key in DIMENSIONS}
        except (KeyError, TypeError, ValueError):
            continue
        product = allowed[product_id]
        source_texts = [
            str(product.get("name", "")),
            str(product.get("cond", "")),
            str(product.get("description", "")),
            str(product.get("risk", "")),
            str(product.get("reviews", "")),
        ]
        risk_items = []
        for risk in item.get("risks", []) if isinstance(item.get("risks", []), list) else []:
            if not isinstance(risk, dict):
                continue
            evidence = str(risk.get("evidence", "")).strip()
            severity = str(risk.get("severity", "Medium")).title()
            if severity not in {"Low", "Medium", "High"}:
                continue
            if not evidence_is_grounded(evidence, source_texts):
                continue
            risk_items.append({
                "description": str(risk.get("description", "")).strip()[:240],
                "severity": severity,
                "evidence": evidence[:240],
            })
        matched = item.get("matched_features", [])
        if not isinstance(matched, list):
            matched = []
        validated.append({
            "id": product_id,
            "parts": parts,
            "matched_features": [str(x)[:100] for x in matched[:10]],
            "risks": risk_items[:10],
        })
        seen.add(product_id)
    if not validated:
        raise ValidationError("no valid candidate scores returned")
    return validated


def validate_explanations(raw: dict[str, Any], allowed_ids: set[str]) -> dict[str, dict[str, str]]:
    values = raw.get("items")
    if not isinstance(values, list):
        return {}
    result: dict[str, dict[str, str]] = {}
    for item in values:
        if not isinstance(item, dict):
            continue
        product_id = str(item.get("id", ""))
        if product_id not in allowed_ids:
            continue
        result[product_id] = {
            "reason": str(item.get("reason", "")).strip()[:600],
            "risk_warning": str(item.get("risk_warning", "")).strip()[:400],
        }
    return result
