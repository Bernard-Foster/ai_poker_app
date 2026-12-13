import json
import unittest

from flask import Flask, request

from main import calculate_equity, solve_holdem_spot


class FirebaseFunctionRequestTest(unittest.TestCase):
    def setUp(self) -> None:
        self.app = Flask(__name__)

    def test_solver_preserves_json_after_reading_request_body(self) -> None:
        with self.app.test_request_context(
            "/solver",
            method="POST",
            json={
                "hero": "AsAh",
                "opponentRange": "72o",
                "board": "AcKdQh9s",
                "pot": 100,
                "stacks": [1000, 1000],
                "iterations": 100,
                "seed": 7,
            },
        ):
            response = solve_holdem_spot(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.get_data())["street"], "turn")

    def test_equity_preserves_json_after_reading_request_body(self) -> None:
        with self.app.test_request_context(
            "/equity",
            method="POST",
            json={
                "ranges": ["AsKh", "QdQc"],
                "board": "",
                "iterations": 100,
            },
        ):
            response = calculate_equity(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.get_data())["players"], 2)


if __name__ == "__main__":
    unittest.main()
