import unittest

from api.scoring import calculate_total, evidence_is_grounded, grade_for_score, weights_for_sensitivity


class ScoringTests(unittest.TestCase):
    def test_base_weights_match_project_spec(self):
        weights = weights_for_sensitivity("中")
        self.assertEqual(weights, {
            "functionality_match": 30.0, "budget_fit": 25.0, "risk_match": 20.0,
            "condition_quality": 15.0, "brand_attitude": 10.0,
        })

    def test_dynamic_weights_sum_to_one_hundred(self):
        for level in ("低", "中", "高"):
            self.assertAlmostEqual(sum(weights_for_sensitivity(level).values()), 100.0)
        self.assertGreater(weights_for_sensitivity("高")["risk_match"], weights_for_sensitivity("中")["risk_match"])
        self.assertLess(weights_for_sensitivity("低")["risk_match"], weights_for_sensitivity("中")["risk_match"])

    def test_total_is_recomputed_from_dimensions(self):
        parts = {"functionality_match": 100, "budget_fit": 80, "risk_match": 60, "condition_quality": 90, "brand_attitude": 70}
        total, weights = calculate_total(parts, "中")
        self.assertEqual(total, 83)
        self.assertEqual(sum(weights.values()), 100)

    def test_invalid_score_is_rejected(self):
        with self.assertRaises(ValueError):
            calculate_total({"functionality_match": 101, "budget_fit": 80, "risk_match": 60, "condition_quality": 90, "brand_attitude": 70})

    def test_evidence_must_be_verbatim(self):
        self.assertTrue(evidence_is_grounded("battery health around 75%", ["battery health around 75%, still works"]))
        self.assertFalse(evidence_is_grounded("battery is perfect", ["battery health around 75%, still works"]))
        self.assertFalse(evidence_is_grounded("", ["anything"]))

    def test_grade_bands(self):
        self.assertEqual(grade_for_score(90), "强烈推荐")
        self.assertEqual(grade_for_score(80), "推荐")
        self.assertEqual(grade_for_score(70), "谨慎推荐")
        self.assertEqual(grade_for_score(69), "不推荐")


if __name__ == "__main__":
    unittest.main()
