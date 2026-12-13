from __future__ import annotations

import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from dev_server import EquityHandler


class EquityHttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), EquityHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def post(self, payload: object, path: str = "/equity") -> tuple[int, dict]:
        request = Request(
            f"{self.base_url}{path}",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urlopen(request, timeout=10) as response:
                return response.status, json.loads(response.read())
        except HTTPError as error:
            with error:
                return error.code, json.loads(error.read())

    def test_valid_request_returns_normalized_equities(self) -> None:
        status, body = self.post(
            {
                "ranges": ["AsKh", "QdQc"],
                "board": "",
                "iterations": 1_000,
            }
        )

        self.assertEqual(status, 200)
        self.assertEqual(body["players"], 2)
        self.assertAlmostEqual(sum(body["equities"]), 1.0, places=7)

    def test_solver_request_returns_river_strategy(self) -> None:
        status, body = self.post(
            {
                "hero": "AsAh",
                "opponentRange": "72o",
                "board": "AcKdQh9s2c",
                "pot": 100,
                "stacks": [1000, 1000],
                "iterations": 500,
                "seed": 7,
            },
            path="/solver",
        )

        self.assertEqual(status, 200)
        self.assertEqual(body["street"], "river")
        self.assertEqual(body["opponentCombos"], 9)
        self.assertAlmostEqual(
            sum(action["frequency"] for action in body["strategy"]),
            1.0,
            places=10,
        )

    def test_solver_accepts_an_earlier_street_board(self) -> None:
        status, body = self.post(
            {
                "hero": "AsAh",
                "opponentRange": "72o",
                "board": "AcKdQh9s",
                "pot": 100,
                "stacks": [1000, 1000],
                "iterations": 100,
                "seed": 7,
            },
            path="/solver",
        )

        self.assertEqual(status, 200)
        self.assertEqual(body["street"], "turn")
        self.assertEqual(body["solverVersion"], 2)
        self.assertEqual(body["quality"]["diagnosticsVersion"], 1)
        self.assertIn(body["quality"]["status"], ("preliminary", "converged"))
        self.assertEqual(len(body["convergence"]), 4)

        captured_status, captured = self.post(
            {
                "hero": "AsAh",
                "opponentRange": "72o",
                "board": "AcKdQh9s",
                "pot": 200,
                "stacks": [900, 900],
                "iterations": 100,
                "seed": 8,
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
            },
            path="/solver",
        )
        self.assertEqual(captured_status, 200)
        self.assertEqual(captured["rootState"]["pendingBet"], 100)
        self.assertEqual(captured["rootState"]["heroPosition"], "BB")
        self.assertEqual(len(captured["rootState"]["actionHistory"]), 3)
        self.assertNotIn("check", [item["action"] for item in captured["strategy"]])

    def test_invalid_request_returns_400(self) -> None:
        status, body = self.post(
            {"ranges": ["AA"], "board": "", "iterations": 100}
        )

        self.assertEqual(status, 400)
        self.assertEqual(body["error"], "INVALID_REQUEST")

    def test_unknown_path_returns_404(self) -> None:
        status, body = self.post({}, path="/missing")

        self.assertEqual(status, 404)
        self.assertEqual(body["error"], "NOT_FOUND")


if __name__ == "__main__":
    unittest.main()
