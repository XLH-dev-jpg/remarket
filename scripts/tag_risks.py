#!/usr/bin/env python3
"""Offline LLM feature/risk tagging with verbatim evidence validation."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.glm_client import chat_json
from api.prompts import risk_messages
from api.scoring import evidence_is_grounded


def tag_one(product: dict) -> dict:
    result = chat_json(risk_messages(product), max_tokens=1400)
    source_texts = [
        str(product.get("name", "")), str(product.get("cond", "")),
        str(product.get("description", "")), str(product.get("reviews", "")),
    ]
    features = result.get("features", []) if isinstance(result.get("features", []), list) else []
    risks = result.get("risks", []) if isinstance(result.get("risks", []), list) else []
    valid_risks = []
    for risk in risks:
        if not isinstance(risk, dict):
            continue
        evidence = str(risk.get("evidence", "")).strip()
        severity = str(risk.get("severity", "Medium")).title()
        if severity not in {"Low", "Medium", "High"} or not evidence_is_grounded(evidence, source_texts):
            continue
        valid_risks.append({
            "description": str(risk.get("description", "")).strip()[:240],
            "severity": severity,
            "evidence": evidence[:240],
        })
    return {
        "id": str(product.get("id", "")),
        "features": [str(value).strip()[:120] for value in features if str(value).strip()][:30],
        "risks": valid_risks[:20],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_json", type=Path)
    parser.add_argument("output_jsonl", type=Path)
    parser.add_argument("--limit", type=int, default=20)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    products = json.loads(args.input_json.read_text(encoding="utf-8"))
    if not isinstance(products, list):
        raise SystemExit("input_json must contain an array")
    args.output_jsonl.parent.mkdir(parents=True, exist_ok=True)
    completed = set()
    if args.resume and args.output_jsonl.exists():
        for line in args.output_jsonl.read_text(encoding="utf-8").splitlines():
            try:
                completed.add(str(json.loads(line).get("id", "")))
            except json.JSONDecodeError:
                continue
    count = 0
    with args.output_jsonl.open("a", encoding="utf-8") as handle:
        for product in products:
            product_id = str(product.get("id", ""))
            if product_id in completed:
                continue
            if args.limit > 0 and count >= args.limit:
                break
            tagged = tag_one(product)
            handle.write(json.dumps(tagged, ensure_ascii=False) + "\n")
            handle.flush()
            count += 1
            print(f"Tagged {product_id}: {len(tagged['features'])} features, {len(tagged['risks'])} evidence-backed risks")


if __name__ == "__main__":
    main()
