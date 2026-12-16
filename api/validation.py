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


def _product_source_texts(product: dict[str, Any]) -> list[str]:
    return [
        str(product.get(key, ""))
        for key in ("name", "cat", "brand", "cond", "description", "risk", "features", "risks", "reviews")
        if product.get(key) not in (None, "")
    ]


def validate_scoring_items(
    raw: dict[str, Any],
    candidates: list[dict[str, Any]],
    requirement: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Validate IDs, scores and every displayed evidence quote against source text."""
    values = raw.get("items") if isinstance(raw, dict) else None
    if not isinstance(values, list):
        raise ValidationError("scoring response must contain an items array")
    allowed = {str(p["id"]): p for p in candidates}
    allowed_factors = {
        str(value).strip()
        for value in (requirement or {}).get("key_factors", [])
        if str(value).strip()
    }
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

        source_texts = _product_source_texts(allowed[product_id])

        # A preference is only shown as matched when the model supplies a quote
        # that both belongs to the user's stated factors and exists in source data.
        matched_evidence = []
        matched_keys: set[tuple[str, str]] = set()
        raw_matches = item.get("matched_evidence", [])
        if isinstance(raw_matches, list):
            for match in raw_matches:
                if not isinstance(match, dict):
                    continue
                factor = str(match.get("factor", "")).strip()
                evidence = str(match.get("evidence", "")).strip()
                key = (factor, evidence)
                if (
                    factor not in allowed_factors
                    or not evidence_is_grounded(evidence, source_texts)
                    or key in matched_keys
                ):
                    continue
                matched_keys.add(key)
                matched_evidence.append({"factor": factor, "evidence": evidence[:240]})

        # Do not display a model-authored risk description as if it were a fact.
        # The visible description is the validated source excerpt itself.
        risk_items = []
        risk_keys: set[str] = set()
        raw_risks = item.get("risks", [])
        if isinstance(raw_risks, list):
            for risk in raw_risks:
                if not isinstance(risk, dict):
                    continue
                evidence = str(risk.get("evidence", "")).strip()
                severity = str(risk.get("severity", "Medium")).title()
                if severity not in {"Low", "Medium", "High"}:
                    continue
                if not evidence_is_grounded(evidence, source_texts) or evidence in risk_keys:
                    continue
                risk_keys.add(evidence)
                risk_items.append({
                    "description": evidence[:240],
                    "severity": severity,
                    "evidence": evidence[:240],
                })

        validated.append({
            "id": product_id,
            "parts": parts,
            "matched_features": list(dict.fromkeys(row["factor"] for row in matched_evidence)),
            "matched_evidence": matched_evidence[:10],
            "risks": risk_items[:10],
        })
        seen.add(product_id)
    if not validated:
        raise ValidationError("no valid candidate scores returned")
    return validated


def validate_explanations(
    raw: dict[str, Any],
    allowed_products: dict[str, dict[str, Any]],
) -> dict[str, dict[str, list[str]]]:
    """Accept only exact source excerpts; discard free-form model prose."""
    values = raw.get("items") if isinstance(raw, dict) else None
    if not isinstance(values, list):
        return {}
    result: dict[str, dict[str, list[str]]] = {}
    for item in values:
        if not isinstance(item, dict):
            continue
        product_id = str(item.get("id", ""))
        product = allowed_products.get(product_id)
        if product is None:
            continue
        source_texts = _product_source_texts(product)

        def excerpts(name: str) -> list[str]:
            raw_values = item.get(name, [])
            if not isinstance(raw_values, list):
                return []
            valid = []
            for value in raw_values[:5]:
                quote = str(value).strip()
                if quote and evidence_is_grounded(quote, source_texts) and quote not in valid:
                    valid.append(quote[:240])
            return valid[:3]

        result[product_id] = {
            "supporting_evidence": excerpts("supporting_evidence"),
            "caveat_evidence": excerpts("caveat_evidence"),
        }
    return result
