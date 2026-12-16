"""Orchestrates requirement parsing, candidate recall, scoring and explanation."""
from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any

from api.glm_client import chat_json
from api.prompts import explanation_messages, requirement_messages, scoring_messages
from api.scoring import calculate_total, grade_for_score
from api.validation import ValidationError, normalize_category, normalize_requirement, validate_explanations, validate_scoring_items

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PRODUCTS = ROOT / "data" / "demo-products.json"
CURRENCY_CODES = {"CNY", "USD", "EUR", "GBP", "HKD", "JPY"}


def detect_query_currency(query: str) -> str | None:
    patterns = [
        ("HKD", r"HK\$|\bHKD\b|港币|港元"),
        ("USD", r"US\$|\bUSD\b|美元|\$\s*\d"),
        ("EUR", r"€|\bEUR\b|欧元"),
        ("GBP", r"£|\bGBP\b|英镑"),
        ("JPY", r"JP¥|\bJPY\b|日元|日圆"),
        ("CNY", r"人民币|\bRMB\b|\bCNY\b|￥|\d\s*元"),
    ]
    for currency, pattern in patterns:
        if re.search(pattern, query, re.I):
            return currency
    return "AMBIGUOUS" if re.search(r"¥\s*\d", query) else None


def load_products() -> list[dict[str, Any]]:
    path = Path(os.getenv("REMARKET_PRODUCTS_PATH", str(DEFAULT_PRODUCTS))).expanduser()
    if not path.is_absolute():
        path = (ROOT / path).resolve()
    with path.open("r", encoding="utf-8") as handle:
        payload = json.load(handle)
    if not isinstance(payload, list):
        raise ValueError("product catalog must be a JSON array")
    products = []
    is_demo_catalog = path.resolve() == DEFAULT_PRODUCTS.resolve()
    for row in payload:
        if not isinstance(row, dict) or not row.get("id"):
            continue
        try:
            price = float(row.get("price"))
        except (TypeError, ValueError):
            continue
        if price <= 0:
            continue
        currency = str(row.get("currency") or ("CNY" if is_demo_catalog else "")).strip().upper()
        if currency not in CURRENCY_CODES:
            raise ValidationError("each catalog product must declare a supported currency; use --currency when cleaning a source CSV")
        item = dict(row)
        item["price"] = price
        item["currency"] = currency
        item["cat"] = normalize_category(item.get("cat"))
        products.append(item)
    currencies = {item["currency"] for item in products}
    if len(currencies) > 1:
        raise ValidationError("mixed-currency catalogs are not supported; convert prices explicitly before recommendation")
    return products


def _category_matches(product: dict[str, Any], category: str) -> bool:
    normalized = normalize_category(category)
    if normalized in ("不限", "其他", ""):
        return True
    return normalize_category(product.get("cat")) == normalized


def candidate_pool(
    products: list[dict[str, Any]], requirement: dict[str, Any], query: str, limit: int = 30
) -> tuple[list[dict[str, Any]], str]:
    """Prefer ranked Chroma results, then fill remaining slots from the catalog."""
    if limit < 1:
        raise ValueError("limit must be a positive integer")

    from api.retrieval import retrieve_goods

    # Keep the first occurrence of each catalog ID and preserve source order for fallback.
    catalog_by_id: dict[str, dict[str, Any]] = {}
    for product in products:
        product_id = str(product.get("id", "")).strip()
        if product_id and product_id not in catalog_by_id:
            catalog_by_id[product_id] = product

    budget = requirement.get("budget_max")
    ceiling = float(budget) * 1.2 if budget is not None else None

    def eligible(product: dict[str, Any]) -> bool:
        if not _category_matches(product, requirement.get("category", "不限")):
            return False
        if ceiling is not None:
            try:
                price = float(product.get("price", 0))
            except (TypeError, ValueError):
                return False
            if price > ceiling:
                return False
        return True

    retrieved_ids = retrieve_goods(query, top_k=max(limit * 2, 60))
    if not retrieved_ids:
        return [product for product in catalog_by_id.values() if eligible(product)][:limit], "catalog"

    # Preserve Chroma's relevance order, but ignore stale IDs, duplicates and hard-filter failures.
    semantic_candidates: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for value in retrieved_ids:
        product_id = str(value).strip()
        if not product_id or product_id in seen_ids:
            continue
        seen_ids.add(product_id)
        product = catalog_by_id.get(product_id)
        if product is not None and eligible(product):
            semantic_candidates.append(product)
            if len(semantic_candidates) >= limit:
                return semantic_candidates, "chroma"

    # A partial or stale vector index must not silently shrink the eligible candidate pool.
    result = semantic_candidates[:]
    fallback_added = 0
    for product_id, product in catalog_by_id.items():
        if product_id in seen_ids or not eligible(product):
            continue
        result.append(product)
        fallback_added += 1
        if len(result) >= limit:
            break

    if fallback_added:
        return result, "chroma+catalog" if semantic_candidates else "catalog_fallback"
    if semantic_candidates:
        return result, "chroma"
    return result, "catalog_fallback"


def catalog_version(products: list[dict[str, Any]]) -> str:
    """Return an explicit version or a stable content fingerprint for private catalogs."""
    configured = os.getenv("REMARKET_CATALOG_VERSION", "").strip()
    if configured:
        return configured
    if not os.getenv("REMARKET_PRODUCTS_PATH"):
        return "demo-20-v1.2"
    canonical = json.dumps(products, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]
    return "private-sha256-" + digest


def _fallback_reason(
    parts: dict[str, float],
    matched_evidence: list[dict[str, str]],
    supporting_evidence: list[str] | None = None,
    caveat_evidence: list[str] | None = None,
) -> str:
    labels = {
        "functionality_match": "需求功能匹配",
        "budget_fit": "预算符合度",
        "risk_match": "风险匹配度",
        "condition_quality": "成色质量",
        "brand_attitude": "品牌态度",
    }
    scores = "；".join(f"{labels[key]} {round(parts[key])}/100" for key in labels)
    sections = ["模型估计评分（非实测准确率）：" + scores]
    if matched_evidence:
        quotes = "；".join(f"{row['factor']}：「{row['evidence']}」" for row in matched_evidence[:3])
        sections.append("需求偏好对应的商品原文：" + quotes)
    if supporting_evidence:
        sections.append("补充参考原文：" + "；".join(f"「{quote}」" for quote in supporting_evidence[:3]))
    if caveat_evidence:
        sections.append("建议重点复核：" + "；".join(f"「{quote}」" for quote in caveat_evidence[:3]))
    return "。".join(sections) + "。请以商品实物和可核验资料为准。"


def recommend(query: str) -> dict[str, Any]:
    if not isinstance(query, str) or not query.strip():
        raise ValidationError("query must be a non-empty string")
    if len(query) > 1000:
        raise ValidationError("query is too long (maximum 1000 characters)")

    products = load_products()
    catalog_currency = products[0].get("currency", "CNY") if products else "CNY"
    requested_currency = detect_query_currency(query)
    if requested_currency == "AMBIGUOUS":
        raise ValidationError("需求中的 ¥ 符号可能指 CNY 或 JPY，请明确标注人民币/CNY 或日元/JPY")
    if requested_currency and requested_currency != catalog_currency:
        raise ValidationError("需求币种 " + requested_currency + " 与商品库币种 " + catalog_currency + " 不一致；请先统一币种，系统不会自动换算汇率")
    parsed = chat_json(requirement_messages(query), max_tokens=900)
    requirement = normalize_requirement(parsed)
    candidates, retrieval_mode = candidate_pool(products, requirement, query, limit=30)
    if not candidates:
        return {"requirement": requirement, "products": [], "candidate_count": 0, "retrieval_mode": retrieval_mode, "currency": catalog_currency, "catalog_version": catalog_version(products)}

    candidate_payload = [
        {key: product.get(key, "") for key in ("id", "cat", "name", "price", "currency", "cond", "brand", "description", "risk", "features", "risks", "reviews")}
        for product in candidates
    ]
    model_scores = chat_json(scoring_messages(requirement, candidate_payload), max_tokens=5000)
    validated = validate_scoring_items(model_scores, candidates, requirement)
    candidate_by_id = {str(product["id"]): product for product in candidates}
    scored = []
    for row in validated:
        product = dict(candidate_by_id[row["id"]])
        total, weights = calculate_total(row["parts"], requirement["risk_sensitivity"])
        product.update({
            "score": total,
            "grade": grade_for_score(total),
            "parts": row["parts"],
            "weights": weights,
            "matched_features": row["matched_features"],
            "matched_evidence": row["matched_evidence"],
            "risk_items": row["risks"],
            "reason": _fallback_reason(row["parts"], row["matched_evidence"]),
            "risk_warning": product.get("risk") or "当前样本未提供明确风险记录，仍需自行验机。",
            "engine": "glm",
        })
        scored.append(product)
    scored.sort(key=lambda item: (-item["score"], float(item.get("price", 0)), str(item["id"])))
    top20 = scored[:20]

    top5_payload = [
        {
            "id": item["id"], "name": item.get("name"), "price": item.get("price"),
            "condition": item.get("cond"), "brand": item.get("brand"),
            "description": item.get("description"), "currency": item.get("currency"), "known_risk_evidence": item.get("risk_items", []),
            "score": item["score"], "grade": item["grade"], "parts": item["parts"],
            "matched_evidence": item.get("matched_evidence", []), "risk_items": item.get("risk_items", []),
        }
        for item in top20[:5]
    ]
    try:
        explanations = validate_explanations(
            chat_json(explanation_messages(top5_payload), max_tokens=1800),
            {str(item["id"]): item for item in top20[:5]},
        )
    except Exception:
        explanations = {}
    for item in top20[:5]:
        explanation = explanations.get(str(item["id"]), {})
        item["reason"] = _fallback_reason(
            item["parts"],
            item.get("matched_evidence", []),
            explanation.get("supporting_evidence", []),
            explanation.get("caveat_evidence", []),
        )
        # Risk warning remains the original catalog field, never free-form model prose.
        item["risk_warning"] = item.get("risk") or "当前样本未提供明确风险记录，仍需自行验机。"
    for item in top20[5:]:
        item["risk_warning"] = item.get("risk") or "当前样本未提供明确风险记录，仍需自行验机。"

    return {
        "requirement": requirement,
        "products": top20,
        "candidate_count": len(candidates),
        "retrieval_mode": retrieval_mode,
        "currency": catalog_currency,
        "catalog_version": catalog_version(products),
    }
