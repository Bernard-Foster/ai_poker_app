import unittest

from equity_service import calculate_holdem_equity, validate_payload


class EquityServiceTest(unittest.TestCase):
    def test_exact_preflop_hands_are_normalized(self):
        result = calculate_holdem_equity(
            {
                "ranges": ["AsKh", "QdQc"],
                "board": "",
                "iterations": 5_000,
            }
        )

        self.assertEqual(result["players"], 2)
        self.assertAlmostEqual(sum(result["equities"]), 1.0, places=7)
        self.assertGreater(result["equities"][0], 0.40)
        self.assertLess(result["equities"][0], 0.50)

    def test_finished_board_three_way_tie_splits_equity(self):
        result = calculate_holdem_equity(
            {
                "ranges": ["2c3c", "4c5c", "6c7c"],
                "board": "TsJsQsKsAs",
                "iterations": 100,
            }
        )

        for equity in result["equities"]:
            self.assertAlmostEqual(equity, 1 / 3, places=6)

    def test_rejects_impossible_board_sizes(self):
        with self.assertRaises(ValueError):
            validate_payload(
                {"ranges": ["AA", "KK"], "board": "AsKd", "iterations": 100}
            )

    def test_rejects_excessive_iterations(self):
        with self.assertRaises(ValueError):
            validate_payload(
                {"ranges": ["AA", "KK"], "board": "", "iterations": 100_001}
            )


if __name__ == "__main__":
    unittest.main()
