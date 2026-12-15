import unittest

from api.validation import ValidationError, normalize_category, normalize_requirement, validate_explanations, validate_scoring_items


class ValidationTests(unittest.TestCase):
    def test_requirement_normalization(self):
        result = normalize_requirement({
            "budget_max": "2500", "category": "invalid", "key_factors": ["续航", "续航", "性能"],
            "indifferent_factors": ["品牌"], "risk_sensitivity": "high"
        })
        self.assertEqual(result["budget_max"], 2500.0)
        self.assertEqual(result["category"], "其他")
        self.assertEqual(result["key_factors"], ["续航", "性能"])
        self.assertEqual(result["risk_sensitivity"], "高")

    def test_invalid_budget_is_rejected(self):
        with self.assertRaises(ValidationError):
            normalize_requirement({"budget_max": -5})

    def test_english_category_aliases_are_normalized(self):
        self.assertEqual(normalize_category("smartphone"), "手机")
        self.assertEqual(normalize_category("laptop"), "笔记本")
        self.assertEqual(normalize_category("tablets"), "平板")
        self.assertEqual(normalize_requirement({"category": "headphones"})["category"], "耳机")

    def test_scores_accept_only_known_ids_and_grounded_risks(self):
        candidates = [{"id": "p1", "name": "Phone", "description": "battery health 80%", "risk": "battery health 80%"}]
        raw = {"items": [
            {"id": "p1", "functionality_match": 80, "budget_fit": 90, "risk_match": 70, "condition_quality": 80, "brand_attitude": 70,
             "matched_features": ["battery"], "risks": [
                 {"description": "battery wear", "severity": "Medium", "evidence": "battery health 80%"},
                 {"description": "invented damage", "severity": "High", "evidence": "mainboard broken"}
             ]},
            {"id": "unknown", "functionality_match": 100, "budget_fit": 100, "risk_match": 100, "condition_quality": 100, "brand_attitude": 100}
        ]}
        result = validate_scoring_items(raw, candidates)
        self.assertEqual(len(result), 1)
        self.assertEqual(len(result[0]["risks"]), 1)

    def test_empty_valid_scores_raise(self):
        with self.assertRaises(ValidationError):
            validate_scoring_items({"items": [{"id": "bad"}]}, [{"id": "p1"}])

    def test_explanations_filter_unknown_ids(self):
        result = validate_explanations({"items": [{"id": "p1", "reason": "Good"}, {"id": "p2", "reason": "No"}]}, {"p1"})
        self.assertEqual(set(result), {"p1"})


if __name__ == "__main__":
    unittest.main()
