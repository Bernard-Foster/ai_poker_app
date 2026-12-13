import math
import unittest

from solver_service import parse_solver_payload, solve_river


RIVER_PAYLOAD = {
    "hero": "AsAh",
    "opponentRange": "72o",
    "board": "AcKdQh9s2c",
    "pot": 100,
    "stacks": [1000, 1000],
    "iterations": 500,
    "seed": 7,
}


class RiverSolverServiceTest(unittest.TestCase):
    def test_solver_is_deterministic_and_returns_a_valid_strategy(self):
        first = solve_river(RIVER_PAYLOAD)
        second = solve_river(RIVER_PAYLOAD)

        self.assertEqual(first, second)
        self.assertEqual(first["solverVersion"], 1)
        self.assertEqual(first["street"], "river")
        self.assertEqual(first["opponentCombos"], 9)
        self.assertAlmostEqual(
            sum(action["frequency"] for action in first["strategy"]),
            1.0,
            places=10,
        )
        self.assertTrue(
            all(
                math.isfinite(action["frequency"])
                and math.isfinite(action["ev"])
                for action in first["strategy"]
            )
        )
        self.assertEqual(first["recommendedAction"], max(first["strategy"], key=lambda action: action["ev"])["action"])

    def test_parser_materializes_unique_board_cards_and_solver_applies_blockers(self):
        hero, _, board, *_ = parse_solver_payload(RIVER_PAYLOAD)

        self.assertEqual(len(board), 5)
        self.assertEqual(len(set(board)), 5)
        self.assertFalse(hero.intersection(board))
        self.assertEqual(solve_river(RIVER_PAYLOAD)["opponentCombos"], 9)

    def test_rejects_duplicate_board_cards(self):
        payload = dict(RIVER_PAYLOAD, board="AsKdQh9sAs")

        with self.assertRaisesRegex(ValueError, "five unique cards"):
            parse_solver_payload(payload)

    def test_rejects_range_with_only_blocked_combos(self):
        payload = dict(
            RIVER_PAYLOAD,
            hero="AsAh",
            opponentRange="AhAs",
            board="AcKdQh9s2c",
        )

        with self.assertRaisesRegex(ValueError, "no legal combos"):
            solve_river(payload)


if __name__ == "__main__":
    unittest.main()
