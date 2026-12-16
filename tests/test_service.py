import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from api.service import candidate_pool, catalog_version, detect_query_currency, load_products, recommend
from api.validation import ValidationError


class CandidatePoolTests(unittest.TestCase):
    def test_category_and_budget_tolerance(self):
        products = [
            {"id": "a", "cat": "手机", "price": 1000},
            {"id": "b", "cat": "手机", "price": 1200},
            {"id": "c", "cat": "手机", "price": 1201},
            {"id": "d", "cat": "笔记本", "price": 500},
        ]
        result, mode = candidate_pool(products, {"category": "手机", "budget_max": 1000}, "phone", limit=30)
        self.assertEqual([p["id"] for p in result], ["a", "b"])
        self.assertEqual(mode, "catalog")

    def test_no_budget_does_not_filter_by_price(self):
        products = [{"id": str(i), "cat": "手机", "price": 999999} for i in range(35)]
        result, _ = candidate_pool(products, {"category": "手机", "budget_max": None}, "phone", limit=30)
        self.assertEqual(len(result), 30)

    def test_partial_chroma_results_are_filtered_and_supplemented_without_duplicates(self):
        products = [
            {"id": "p1", "cat": "手机", "price": 900},
            {"id": "p2", "cat": "手机", "price": 1000},
            {"id": "p3", "cat": "手机", "price": 1100},
            {"id": "l1", "cat": "笔记本", "price": 800},
            {"id": "p4", "cat": "手机", "price": 1500},
        ]
        with patch("api.retrieval.retrieve_goods", return_value=["p2", "l1", "p4", "stale-id", "p2"]):
            result, mode = candidate_pool(
                products, {"category": "手机", "budget_max": 1000}, "phone", limit=3
            )
        self.assertEqual([item["id"] for item in result], ["p2", "p1", "p3"])
        self.assertEqual(mode, "chroma+catalog")

    def test_chroma_relevance_order_is_preserved_when_it_fills_candidate_limit(self):
        products = [
            {"id": "p1", "cat": "手机", "price": 900},
            {"id": "p2", "cat": "手机", "price": 1000},
            {"id": "p3", "cat": "手机", "price": 1100},
        ]
        with patch("api.retrieval.retrieve_goods", return_value=["p3", "p2", "p1"]):
            result, mode = candidate_pool(
                products, {"category": "手机", "budget_max": None}, "phone", limit=2
            )
        self.assertEqual([item["id"] for item in result], ["p3", "p2"])
        self.assertEqual(mode, "chroma")

    def test_stale_or_filtered_chroma_results_fall_back_to_eligible_catalog(self):
        products = [
            {"id": "p1", "cat": "手机", "price": 900},
            {"id": "l1", "cat": "笔记本", "price": 800},
            {"id": "p2", "cat": "手机", "price": 1000},
            {"id": "p3", "cat": "手机", "price": 1500},
        ]
        with patch("api.retrieval.retrieve_goods", return_value=["deleted-id", "l1", "p3"]):
            result, mode = candidate_pool(
                products, {"category": "手机", "budget_max": 1000}, "phone", limit=3
            )
        self.assertEqual([item["id"] for item in result], ["p1", "p2"])
        self.assertEqual(mode, "catalog_fallback")

    def test_empty_or_unavailable_chroma_results_use_catalog(self):
        products = [
            {"id": "p1", "cat": "手机", "price": 900},
            {"id": "l1", "cat": "笔记本", "price": 800},
        ]
        for retrieval_result in (None, []):
            with self.subTest(retrieval_result=retrieval_result):
                with patch("api.retrieval.retrieve_goods", return_value=retrieval_result):
                    result, mode = candidate_pool(
                        products, {"category": "手机", "budget_max": None}, "phone", limit=3
                    )
                self.assertEqual([item["id"] for item in result], ["p1"])
                self.assertEqual(mode, "catalog")

    def test_currency_detection_and_catalog_metadata(self):
        self.assertEqual(detect_query_currency("budget $500 for a phone"), "USD")
        self.assertEqual(detect_query_currency("预算2000元买手机"), "CNY")
        self.assertEqual(detect_query_currency("预算¥2000买手机"), "AMBIGUOUS")
        self.assertEqual(detect_query_currency("想买一台耳机"), None)
        products = load_products()
        self.assertEqual({item["currency"] for item in products}, {"CNY"})
        self.assertEqual(catalog_version(products), "demo-20-v1.2")

    def test_private_catalog_version_uses_stable_content_fingerprint(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "catalog.json"
            row = {"id": "p1", "cat": "手机", "name": "Phone", "price": 1000, "currency": "CNY"}
            path.write_text(json.dumps([row]), encoding="utf-8")
            with patch.dict(os.environ, {"REMARKET_PRODUCTS_PATH": str(path), "REMARKET_CATALOG_VERSION": ""}):
                first = catalog_version(load_products())
                second = catalog_version(load_products())
                self.assertEqual(first, second)
                self.assertTrue(first.startswith("private-sha256-"))
                row["price"] = 1100
                path.write_text(json.dumps([row]), encoding="utf-8")
                changed = catalog_version(load_products())
                self.assertNotEqual(first, changed)
                with patch.dict(os.environ, {"REMARKET_CATALOG_VERSION": "catalog-v3"}):
                    self.assertEqual(catalog_version(load_products()), "catalog-v3")

    def test_english_category_alias_is_applied_in_candidate_filter(self):
        products = [
            {"id": "phone", "cat": "手机", "price": 1000},
            {"id": "laptop", "cat": "笔记本", "price": 1000},
        ]
        result, _ = candidate_pool(products, {"category": "smartphone", "budget_max": None}, "phone", limit=30)
        self.assertEqual([item["id"] for item in result], ["phone"])

    def test_recommend_rejects_currency_mismatch_before_model_call(self):
        with patch("api.service.chat_json") as model:
            with self.assertRaises(ValidationError):
                recommend("I need a phone under $500")
            model.assert_not_called()

    def test_recommend_rejects_ambiguous_yen_symbol_before_model_call(self):
        with patch("api.service.chat_json") as model:
            with self.assertRaisesRegex(ValidationError, "CNY 或 JPY"):
                recommend("预算¥2000买手机")
            model.assert_not_called()

    def test_glm_output_uses_only_source_validated_explanation_quotes(self):
        product = next(item for item in load_products() if item["id"] == "m01")
        requirement = {
            "budget_max": 2500, "category": "手机", "key_factors": ["电池续航"],
            "indifferent_factors": [], "risk_sensitivity": "高"
        }
        scores = {"items": [{
            "id": "m01", "functionality_match": 90, "budget_fit": 100, "risk_match": 60,
            "condition_quality": 90, "brand_attitude": 70,
            "matched_evidence": [{"factor": "电池续航", "evidence": "电池健康度 92%"}],
            "risks": [{"severity": "High", "evidence": "非原装后盖已更换"}]
        }]}
        explanations = {"items": [{
            "id": "m01",
            "reason": "这台手机没有任何问题，绝对值得购买。",
            "supporting_evidence": ["电池健康度 92%", "原文不存在的 100% 电池"],
            "caveat_evidence": ["屏幕右上角有轻微磕碰"]
        }]}
        with patch("api.service.candidate_pool", return_value=([product], "catalog")), patch(
            "api.service.chat_json", side_effect=[requirement, scores, explanations]
        ):
            result = recommend("预算2500元，想买二手手机，关注电池健康度，担心维修风险")
        item = result["products"][0]
        self.assertIn("模型估计评分（非实测准确率）", item["reason"])
        self.assertIn("电池健康度 92%", item["reason"])
        self.assertIn("屏幕右上角有轻微磕碰", item["reason"])
        self.assertNotIn("绝对值得购买", item["reason"])
        self.assertEqual(item["risk_items"][0]["description"], "非原装后盖已更换")
        self.assertEqual(result["catalog_version"], "demo-20-v1.2")
        self.assertEqual(result["retrieval_mode"], "catalog")


if __name__ == "__main__":
    unittest.main()
