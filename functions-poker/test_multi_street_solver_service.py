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

    def test_solver_reconstructs_exact_facing_bet_root(self):
        payload = {
            **BASE_PAYLOAD,
            "board": "AcKdQh9s",
            "pot": 200,
            "stacks": [900, 900],
            "rootState": {
                "actor": 0,
                "stacks": [900, 900],
                "contributed": [0, 100],
                "invested": [50, 150],
                "pendingBet": 100,
                "raisesThisStreet": 0,
                "checked": False,
                "heroPosition": "BB",
                "smallBlind": 25,
                "bigBlind": 50,
                "ante": 5,
                "actionHistory": [
                    {"street": "preflop", "actor": 1, "action": "post", "amount": 30},
                    {"street": "preflop", "actor": 0, "action": "post", "amount": 55},
                    {"street": "turn", "actor": 1, "action": "bet", "amount": 100},
                ],
            },
        }
        solver = HoldemCfrSolver(*parse_holdem_solver_payload(payload))

        self.assertEqual(
            solver._legal_actions(solver._root_state()),
            ["fold", "call", "raise-33", "raise-67", "raise-100", "all-in"],
        )
        result = solver.solve()
        self.assertEqual(result["rootState"]["contributed"], [0, 100])
        self.assertEqual(result["rootState"]["invested"], [50, 150])
        self.assertEqual(result["rootState"]["pendingBet"], 100)
        self.assertEqual(result["rootState"]["heroPosition"], "BB")
        self.assertEqual(result["rootState"]["smallBlind"], 25)
        self.assertEqual(result["rootState"]["bigBlind"], 50)
        self.assertEqual(result["rootState"]["ante"], 5)
        self.assertEqual(len(result["rootState"]["actionHistory"]), 3)

    def test_rejects_inconsistent_root_state(self):
        root_state = {
            "actor": 0,
            "stacks": [800, 900],
            "contributed": [0, 100],
            "invested": [100, 100],
            "pendingBet": 100,
            "raisesThisStreet": 0,
            "checked": False,
            "heroPosition": "SB",
            "actionHistory": [],
        }

        with self.assertRaisesRegex(ValueError, "must match"):
            solve_holdem({**BASE_PAYLOAD, "board": "AcKdQh9s", "rootState": root_state})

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
