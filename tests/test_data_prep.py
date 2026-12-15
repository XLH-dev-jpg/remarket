import unittest

from scripts.prepare_data import clean_rows


class DataPrepTests(unittest.TestCase):
    def test_dedup_clean_and_condition_mapping(self):
        rows = [
            {"id": "1", "name": "Phone A", "price": "1000", "category": "phone", "condition": "1", "brand": "A"},
            {"id": "2", "name": "Phone A", "price": "1000", "category": "phone", "condition": "1", "brand": "A"},
            {"id": "3", "name": "Phone B", "price": "0", "category": "phone", "condition": "2"},
            {"id": "4", "name": "Phone C", "price": "1200", "category": "", "condition": "3"},
            {"id": "5", "name": "Phone D", "price": "100001", "category": "phone", "condition": "4"},
        ]
        cleaned, stats = clean_rows(rows, {}, 100000, default_currency="CNY")
        self.assertEqual(stats["input_rows"], 5)
        self.assertEqual(stats["after_deduplication"], 4)
        self.assertEqual(stats["after_cleaning"], 1)
        self.assertEqual(cleaned[0]["cond"], "全新")
        self.assertEqual(cleaned[0]["price"], 1000.0)
        self.assertEqual(cleaned[0]["currency"], "CNY")
        self.assertEqual(cleaned[0]["cat"], "手机")

    def test_currency_is_required_when_source_is_ambiguous(self):
        rows = [{"id": "1", "name": "Phone", "price": "1000", "category": "phone", "condition": "good"}]
        with self.assertRaisesRegex(ValueError, "Currency is missing"):
            clean_rows(rows, {}, 100000)

    def test_currency_is_detected_from_unambiguous_price_text(self):
        rows = [{"id": "1", "name": "Laptop", "price": "$1,200", "category": "laptop", "condition": "good"}]
        cleaned, stats = clean_rows(rows, {}, 100000)
        self.assertEqual(cleaned[0]["price"], 1200.0)
        self.assertEqual(cleaned[0]["currency"], "USD")
        self.assertEqual(cleaned[0]["cat"], "笔记本")
        self.assertEqual(stats["currency"], "USD")

    def test_mixed_currency_catalog_is_rejected(self):
        rows = [
            {"id": "1", "name": "Phone", "price": "$100", "category": "phone", "condition": "good"},
            {"id": "2", "name": "Phone", "price": "€100", "category": "phone", "condition": "good"},
        ]
        with self.assertRaisesRegex(ValueError, "Mixed currencies"):
            clean_rows(rows, {}, 100000)

    def test_currency_column_conflict_is_rejected(self):
        rows = [{"id": "1", "name": "Phone", "price": "$100", "currency": "CNY", "category": "phone", "condition": "good"}]
        with self.assertRaisesRegex(ValueError, "conflicts with declared currency"):
            clean_rows(rows, {}, 100000)

    def test_default_currency_conflict_is_rejected(self):
        rows = [{"id": "1", "name": "Phone", "price": "$100", "category": "phone", "condition": "good"}]
        with self.assertRaisesRegex(ValueError, "conflicts with declared currency"):
            clean_rows(rows, {}, 100000, default_currency="CNY")


if __name__ == "__main__":
    unittest.main()
