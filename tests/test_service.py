import unittest

from api.service import candidate_pool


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


if __name__ == "__main__":
    unittest.main()
