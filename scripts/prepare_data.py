#!/usr/bin/env python3
"""Clean a local CSV dataset and write a reproducible sample.

The source CSV is deliberately not bundled: verify its licence and currency
before processing or sharing it. Outputs default to data/private/ (gitignored).
"""
from __future__ import annotations

import argparse
import csv
import json
import random
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
ALIASES = {
    "id": ("id", "item_id", "product_id", "listing_id", "train_id"),
    "name": ("name", "title", "item_name", "product_name"),
    "price": ("price", "cost", "sale_price", "listing_price"),
    "category": ("category", "cat", "product_category", "item_category", "category_name"),
    "condition": ("condition", "cond", "item_condition", "product_condition", "item_condition_id"),
    "brand": ("brand", "manufacturer", "make", "brand_name"),
    "description": ("description", "desc", "seller_description", "details", "item_description"),
    "reviews": ("reviews", "review", "buyer_reviews", "comments"),
    "currency": ("currency", "currency_code", "price_currency", "currency_name"),
}
CONDITIONS = {
    "1": "全新", "new": "全新", "brand new": "全新",
    "2": "几乎全新", "like new": "几乎全新", "mint": "几乎全新",
    "3": "良好", "good": "良好", "used - good": "良好",
    "4": "一般", "fair": "一般", "used - fair": "一般",
    "5": "较差", "poor": "较差", "used - poor": "较差",
}


def _norm_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


def _pick(row: dict[str, Any], field: str, override: str | None = None) -> Any:
    if override:
        return row.get(override)
    normalized = {_norm_key(str(key)): value for key, value in row.items() if key is not None}
    for alias in ALIASES[field]:
        if _norm_key(alias) in normalized:
            return normalized[_norm_key(alias)]
    return None


def _price(value: Any) -> float | None:
    text = str(value or "").strip().replace(",", "")
    text = re.sub(r"[^0-9.-]", "", text)
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def _detect_currency(value: Any) -> str | None:
    text = str(value or "")
    upper = text.upper()
    if "HK$" in upper or "HKD" in upper or "港币" in text or "港元" in text: return "HKD"
    if "US$" in upper or "USD" in upper or "$" in text or "美元" in text: return "USD"
    if "€" in text or "EUR" in upper or "欧元" in text: return "EUR"
    if "£" in text or "GBP" in upper or "英镑" in text: return "GBP"
    if "JP¥" in upper or "JPY" in upper or "日元" in text or "日圆" in text: return "JPY"
    if "CNY" in upper or "RMB" in upper or "人民币" in text or "元" in text: return "CNY"
    return None


def _category(value: Any) -> str:
    raw = str(value or "").strip()
    key = re.sub(r"\s+", " ", raw.lower())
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
    }
    if key in aliases: return aliases[key]
    if re.search(r"手机|iphone|smartphone|cell ?phone|mobile phone|android", key, re.I): return "手机"
    if re.search(r"笔记本|电脑|laptop|notebook|macbook|thinkpad|pc|computer", key, re.I): return "笔记本"
    if re.search(r"平板|tablet|ipad", key, re.I): return "平板"
    if re.search(r"耳机|headphone|earphone|earbud|headset", key, re.I): return "耳机"
    if re.search(r"相机|camera|dslr|mirrorless", key, re.I): return "相机"
    return raw


def _condition(value: Any) -> str:
    raw = str(value or "").strip()
    return CONDITIONS.get(raw.lower(), raw or "未知")


def clean_rows(rows: list[dict[str, Any]], overrides: dict[str, str | None], max_price: float, default_currency: str | None = None) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    deduped: list[dict[str, Any]] = []
    seen: set[tuple[str, float, str]] = set()
    for row in rows:
        name = str(_pick(row, "name", overrides.get("name")) or "").strip()
        raw_price = _pick(row, "price", overrides.get("price"))
        price = _price(raw_price)
        raw_currency = str(_pick(row, "currency", overrides.get("currency")) or "").strip().upper()
        declared_currency = raw_currency or str(default_currency or "").strip().upper()
        detected_currency = _detect_currency(raw_price)
        if declared_currency and declared_currency not in {"CNY", "USD", "EUR", "GBP", "HKD", "JPY"}:
            raise ValueError(f"Unsupported currency code: {declared_currency}")
        if declared_currency and detected_currency and declared_currency != detected_currency:
            raise ValueError(f"Price text currency {detected_currency} conflicts with declared currency {declared_currency}: {raw_price!r}")
        currency = raw_currency or detected_currency or declared_currency
        if price is not None and currency not in {"CNY", "USD", "EUR", "GBP", "HKD", "JPY"}:
            raise ValueError(f"Currency is missing or ambiguous for price {raw_price!r}; provide a verified --currency or currency column")
        condition = _condition(_pick(row, "condition", overrides.get("condition")))
        if not name or price is None:
            # Missing required values are dropped in the cleaning stage below.
            deduped.append({"_name": name, "_price": price, "_currency": currency, "_condition": condition, "_source": row})
            continue
        key = (name.casefold(), price, currency, condition.casefold())
        if key in seen:
            continue
        seen.add(key)
        deduped.append({"_name": name, "_price": price, "_currency": currency, "_condition": condition, "_source": row})

    cleaned: list[dict[str, Any]] = []
    for record in deduped:
        row = record["_source"]
        name, price, currency = record["_name"], record["_price"], record["_currency"]
        category = _category(_pick(row, "category", overrides.get("category")))
        if not name or price is None or not category:
            continue
        if price <= 0 or price > max_price:
            continue
        product = {
            "id": str(_pick(row, "id", overrides.get("id")) or f"item-{len(cleaned)+1:06d}").strip(),
            "name": name,
            "cat": category,
            "price": round(price, 2),
            "currency": currency,
            "cond": record["_condition"],
            "brand": str(_pick(row, "brand", overrides.get("brand")) or "未知").strip(),
            "description": str(_pick(row, "description", overrides.get("description")) or "").strip(),
            "reviews": str(_pick(row, "reviews", overrides.get("reviews")) or "").strip(),
            "risk": "",
            "source": "本地原始 CSV 清洗结果；发布前须核验数据许可与币种",
        }
        cleaned.append(product)
    currencies = sorted({item["currency"] for item in cleaned})
    if len(currencies) > 1:
        raise ValueError("Mixed currencies are not allowed in one catalog: " + ", ".join(currencies) + "; convert prices explicitly before recommendation")
    stats = {"input_rows": len(rows), "after_deduplication": len(deduped), "after_cleaning": len(cleaned), "currency": currencies[0] if currencies else None}
    return cleaned, stats


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_path", type=Path)
    parser.add_argument("--encoding", default="utf-8")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--sample-size", type=int, default=10000)
    parser.add_argument("--max-price", type=float, default=100000, help="Maximum price in the verified source currency")
    parser.add_argument("--currency", choices=("CNY", "USD", "EUR", "GBP", "HKD", "JPY"), default=None, help="Verified source currency when not present in the CSV; no FX conversion is performed")
    parser.add_argument("--output", type=Path, default=ROOT / "data/private/cleaned-sample.json")
    parser.add_argument("--stats", type=Path, default=None)
    for field in ALIASES:
        parser.add_argument(f"--{field.replace('_', '-')}-col", dest=f"{field}_col", default=None)
    args = parser.parse_args()

    with args.csv_path.open("r", encoding=args.encoding, newline="") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            raise SystemExit("CSV has no header row")
        rows = list(reader)
    overrides = {field: getattr(args, f"{field}_col") for field in ALIASES}
    cleaned, stats = clean_rows(rows, overrides, args.max_price, args.currency)
    sample_size = min(max(0, args.sample_size), len(cleaned))
    sample = random.Random(args.seed).sample(cleaned, sample_size) if sample_size else []
    stats.update({"sample_size": sample_size, "seed": args.seed, "max_price": args.max_price})

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(sample, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    stats_path = args.stats or args.output.with_name("cleaning-stats.json")
    stats_path.parent.mkdir(parents=True, exist_ok=True)
    stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    print(f"Wrote {sample_size} records to {args.output}")


if __name__ == "__main__":
    main()
