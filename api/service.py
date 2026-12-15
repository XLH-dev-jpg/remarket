"""Orchestrates requirement parsing, candidate recall, scoring and explanation."""
from __future__ import annotations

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
    """Category + 1.2x budget hard filter, then stable cap at 30 candidates."""
    from api.retrieval import retrieve_goods

    retrieved_ids = retrieve_goods(query, top_k=max(limit * 2, 60))
    if retrieved_ids:
        by_id = {str(p["id"]): p for p in products}
        ordered = [by_id[value] for value in retrieved_ids if value in by_id]
        retrieval_mode = "chroma"
    else:
        ordered = products
        retrieval_mode = "catalog"

    budget = requirement.get("budget_max")
    ceiling = float(budget) * 1.2 if budget is not None else None
    result = []
    for product in ordered:
        if not _category_matches(product, requirement.get("category", "不限")):
            continue
        if ceiling is not None and float(product.get("price", 0)) > ceiling:
            continue
        result.append(product)
        if len(result) >= limit:
            break
    return result, retrieval_mode


def _fallback_reason(product: dict[str, Any], parts: dict[str, float], matched: list[str]) -> str:
    feature_text = "、".join(matched[:3]) if matched else "暂未识别到明确的偏好命中项"
    return f"需求匹配依据：{feature_text}；商品标注成色为{product.get('cond', '未知')}，价格为 ¥{product.get('price', 0):,.0f}。请结合评分明细和原始描述复核。"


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
        return {"requirement": requirement, "products": [], "candidate_count": 0, "retrieval_mode": retrieval_mode}

    candidate_payload = [
        {key: product.get(key, "") for key in ("id", "cat", "name", "price", "currency", "cond", "brand", "description", "risk", "features", "risks", "reviews")}
        for product in candidates
    ]
    model_scores = chat_json(scoring_messages(requirement, candidate_payload), max_tokens=5000)
    validated = validate_scoring_items(model_scores, candidates)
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
            "risk_items": row["risks"],
            "reason": _fallback_reason(product, row["parts"], row["matched_features"]),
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
        }
        for item in top20[:5]
    ]
    try:
        explanations = validate_explanations(
            chat_json(explanation_messages(top5_payload), max_tokens=1800),
            {str(item["id"]) for item in top20[:5]},
        )
    except Exception:
        explanations = {}
    for item in top20[:5]:
        explanation = explanations.get(str(item["id"]), {})
        if explanation.get("reason"):
            item["reason"] = explanation["reason"]
        # Risk warning remains sourced from the product record; do not trust a free-form model claim.
        item["risk_warning"] = item.get("risk") or "当前样本未提供明确风险记录，仍需自行验机。"
    for item in top20[5:]:
        item["risk_warning"] = item.get("risk") or "当前样本未提供明确风险记录，仍需自行验机。"

    return {
        "requirement": requirement,
        "products": top20,
        "candidate_count": len(candidates),
        "retrieval_mode": retrieval_mode,
        "currency": catalog_currency,
        "catalog_version": os.getenv("REMARKET_CATALOG_VERSION") or ("private-catalog-v1.2" if os.getenv("REMARKET_PRODUCTS_PATH") else "demo-20-v1.2"),
    }
