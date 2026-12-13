import math
import unittest

from multi_street_solver_service import (
    HoldemCfrSolver,
    parse_holdem_solver_payload,
    solve_holdem,
)


BASE_PAYLOAD = {
    "hero": "AsAh",
    "opponentRange": "72o",
    "pot": 100,
    "stacks": [1000, 1000],
    "iterations": 100,
    "seed": 7,
}


class MultiStreetSolverServiceTest(unittest.TestCase):
    def test_solver_supports_every_holdem_street(self):
        cases = (
            ("", "preflop", 5),
            ("AcKdQh", "flop", 2),
            ("AcKdQh9s", "turn", 1),
            ("AcKdQh9s2c", "river", 0),
        )

        for board, expected_street, expected_runout_size in cases:
            with self.subTest(street=expected_street):
                parsed = parse_holdem_solver_payload(
                    dict(BASE_PAYLOAD, board=board)
                )
                solver = HoldemCfrSolver(*parsed)
                scenario = solver.scenarios[0] if solver.scenarios else None
                opponent = solver.compatible_opponents[0]
                runout = solver._sample_runout(opponent)
                self.assertEqual(len(runout), expected_runout_size)
                self.assertFalse(set(runout).intersection(solver.hero_hand))
                self.assertFalse(set(runout).intersection(opponent))
                self.assertFalse(set(runout).intersection(solver.initial_board))
                self.assertEqual(scenario, None)

                result = solve_holdem(dict(BASE_PAYLOAD, board=board))
                self.assertEqual(result["street"], expected_street)
                self.assertEqual(result["solverVersion"], 2)
                self.assertAlmostEqual(
                    sum(action["frequency"] for action in result["strategy"]),
                    1.0,
                    places=10,
                )
                self.assertTrue(
                    all(
                        math.isfinite(action["frequency"])
                        and math.isfinite(action["ev"])
                        for action in result["strategy"]
                    )
                )

    def test_seeded_solver_result_is_reproducible(self):
        payload = dict(BASE_PAYLOAD, board="AcKdQh9s")

        self.assertEqual(solve_holdem(payload), solve_holdem(payload))

    def test_solver_reports_finite_convergence_diagnostics(self):
        result = solve_holdem(dict(BASE_PAYLOAD, board="AcKdQh9s"))

        self.assertEqual(result["quality"]["diagnosticsVersion"], 1)
        self.assertIn(result["quality"]["status"], ("preliminary", "converged"))
        self.assertEqual(len(result["convergence"]), 4)
        self.assertEqual(
            [checkpoint["iteration"] for checkpoint in result["convergence"]],
            [25, 50, 75, 100],
        )
        self.assertGreater(result["quality"]["sampleCount"], 0)
        self.assertTrue(
            all(
                math.isfinite(checkpoint["meanPolicyDrift"])
                and math.isfinite(checkpoint["rootStrategyDrift"])
                and math.isfinite(checkpoint["bestActionEvDrift"])
                and math.isfinite(checkpoint["sampledBestResponseGap"])
                for checkpoint in result["convergence"]
            )
        )
        self.assertTrue(
            math.isfinite(result["quality"]["sampledBestResponseGap"])
        )

    def test_rejects_impossible_board_lengths(self):
        for board in ("Ac", "AcKd", "AcKdQh9s2c3d"):
            with self.subTest(board=board):
                with self.assertRaisesRegex(ValueError, "board must"):
                    solve_holdem(dict(BASE_PAYLOAD, board=board))

    def test_rejects_duplicate_board_cards(self):
        with self.assertRaisesRegex(ValueError, "unique cards"):
            solve_holdem(dict(BASE_PAYLOAD, board="AcKdAc"))


if __name__ == "__main__":
    unittest.main()
