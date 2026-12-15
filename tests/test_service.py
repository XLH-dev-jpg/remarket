import unittest
from unittest.mock import patch

from api.service import candidate_pool, detect_query_currency, load_products, recommend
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

    def test_currency_detection_and_catalog_metadata(self):
        self.assertEqual(detect_query_currency("budget $500 for a phone"), "USD")
        self.assertEqual(detect_query_currency("预算2000元买手机"), "CNY")
        self.assertEqual(detect_query_currency("预算¥2000买手机"), "AMBIGUOUS")
        self.assertEqual(detect_query_currency("想买一台耳机"), None)
        products = load_products()
        self.assertEqual({item["currency"] for item in products}, {"CNY"})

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


if __name__ == "__main__":
    unittest.main()
