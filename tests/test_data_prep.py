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
        cleaned, stats = clean_rows(rows, {}, 100000)
        self.assertEqual(stats["input_rows"], 5)
        self.assertEqual(stats["after_deduplication"], 4)
        self.assertEqual(stats["after_cleaning"], 1)
        self.assertEqual(cleaned[0]["cond"], "全新")
        self.assertEqual(cleaned[0]["price"], 1000.0)


if __name__ == "__main__":
    unittest.main()
