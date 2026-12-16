import unittest

from api.validation import (
    ValidationError,
    normalize_category,
    normalize_requirement,
    validate_explanations,
    validate_scoring_items,
)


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

    def test_scores_accept_only_known_ids_and_grounded_evidence(self):
        candidates = [{
            "id": "p1", "name": "Phone", "description": "battery health 80%",
            "risk": "battery health 80%"
        }]
        requirement = {"key_factors": ["battery"]}
        raw = {"items": [
            {
                "id": "p1", "functionality_match": 80, "budget_fit": 90,
                "risk_match": 70, "condition_quality": 80, "brand_attitude": 70,
                "matched_evidence": [
                    {"factor": "battery", "evidence": "battery health 80%"},
                    {"factor": "battery", "evidence": "battery health 80%"},
                    {"factor": "camera", "evidence": "battery health 80%"},
                    {"factor": "battery", "evidence": "mainboard is perfect"}
                ],
                "risks": [
                    {"description": "battery wear", "severity": "Medium", "evidence": "battery health 80%"},
                    {"description": "invented damage", "severity": "High", "evidence": "mainboard broken"}
                ]
            },
            {
                "id": "unknown", "functionality_match": 100, "budget_fit": 100,
                "risk_match": 100, "condition_quality": 100, "brand_attitude": 100
            }
        ]}
        result = validate_scoring_items(raw, candidates, requirement)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["matched_features"], ["battery"])
        self.assertEqual(result[0]["matched_evidence"], [
            {"factor": "battery", "evidence": "battery health 80%"}
        ])
        self.assertEqual(len(result[0]["risks"]), 1)
        self.assertEqual(result[0]["risks"][0]["description"], "battery health 80%")

    def test_unrequested_factors_and_ungrounded_quotes_are_not_displayed(self):
        candidates = [{"id": "p1", "name": "Phone", "description": "128 GB storage"}]
        raw = {"items": [{
            "id": "p1", "functionality_match": 50, "budget_fit": 50,
            "risk_match": 50, "condition_quality": 50, "brand_attitude": 50,
            "matched_evidence": [
                {"factor": "battery", "evidence": "128 GB storage"},
                {"factor": "storage", "evidence": "invented storage"}
            ]
        }]}
        result = validate_scoring_items(raw, candidates, {"key_factors": ["storage"]})
        self.assertEqual(result[0]["matched_features"], [])
        self.assertEqual(result[0]["matched_evidence"], [])

    def test_empty_valid_scores_raise(self):
        with self.assertRaises(ValidationError):
            validate_scoring_items({"items": [{"id": "bad"}]}, [{"id": "p1"}])

    def test_explanations_accept_only_verbatim_product_excerpts(self):
        product = {"id": "p1", "name": "Phone", "description": "battery health 80%", "risk": "screen has a scratch"}
        raw = {"items": [
            {
                "id": "p1",
                "reason": "This is a perfect phone with no issues.",
                "supporting_evidence": ["battery health 80%", "invented 100% battery", "battery health 80%"],
                "caveat_evidence": ["screen has a scratch"]
            },
            {"id": "p2", "supporting_evidence": ["not allowed"]}
        ]}
        result = validate_explanations(raw, {"p1": product})
        self.assertEqual(result, {
            "p1": {
                "supporting_evidence": ["battery health 80%"],
                "caveat_evidence": ["screen has a scratch"]
            }
        })
        self.assertNotIn("reason", result["p1"])

    def test_explanations_reject_non_product_claims(self):
        result = validate_explanations(
            {"items": [{"id": "p1", "supporting_evidence": ["perfect condition"], "caveat_evidence": ["no risk"]}]},
            {"p1": {"id": "p1", "description": "lightly used phone"}}
        )
        self.assertEqual(result["p1"]["supporting_evidence"], [])
        self.assertEqual(result["p1"]["caveat_evidence"], [])


if __name__ == "__main__":
    unittest.main()
