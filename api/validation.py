"""Validation helpers for untrusted model output."""
from __future__ import annotations

import re
from typing import Any

from api.scoring import DIMENSIONS, clamp_score, evidence_is_grounded


class ValidationError(ValueError):
    pass


def normalize_category(value: Any) -> str:
    category = str(value or "不限").strip()
    aliases = {
        "phone": "手机", "phones": "手机", "mobile": "手机", "mobile phone": "手机",
        "smartphone": "手机", "smartphones": "手机", "cell phone": "手机", "cellphone": "手机",
        "iphone": "手机", "android": "手机",
        "laptop": "笔记本", "laptops": "笔记本", "notebook": "笔记本", "notebooks": "笔记本",
        "computer": "笔记本", "computers": "笔记本", "pc": "笔记本", "macbook": "笔记本",
        "tablet": "平板", "tablets": "平板", "ipad": "平板",
        "headphone": "耳机", "headphones": "耳机", "earphone": "耳机", "earphones": "耳机",
        "earbuds": "耳机", "headset": "耳机",
        "camera": "相机", "cameras": "相机", "dslr": "相机", "mirrorless": "相机",
        "other": "其他", "all": "不限", "any": "不限",
    }
    normalized = aliases.get(category.lower(), category)
    if re.search(r"手机|iphone|smartphone|cell ?phone|mobile phone|android", normalized, re.I): return "手机"
    if re.search(r"笔记本|电脑|laptop|notebook|macbook|thinkpad|\bpc\b|computer", normalized, re.I): return "笔记本"
    if re.search(r"平板|tablet|ipad", normalized, re.I): return "平板"
    if re.search(r"耳机|headphone|earphone|earbud|headset", normalized, re.I): return "耳机"
    if re.search(r"相机|camera|dslr|mirrorless", normalized, re.I): return "相机"
    if normalized in {"其他", "不限"}: return normalized
    return "其他"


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
    category = normalize_category(raw.get("category"))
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
