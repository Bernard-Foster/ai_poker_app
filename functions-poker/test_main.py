import json
import unittest
from unittest.mock import patch

from flask import Flask, request
from firebase_admin import auth

from main import (
    calculate_equity_secure,
    solve_holdem_spot_secure,
)


class FirebaseFunctionRequestTest(unittest.TestCase):
    def setUp(self) -> None:
        self.app = Flask(__name__)

    @patch("main.auth.verify_id_token", return_value={
        "uid": "user-1", "firebase": {"sign_in_provider": "password"},
    })
    def test_solver_preserves_json_after_reading_request_body(self, _verify) -> None:
        with self.app.test_request_context(
            "/solver",
            method="POST",
            headers={"Authorization": "Bearer test-token"},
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
            response = solve_holdem_spot_secure(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.get_data())["street"], "turn")

    @patch("main.auth.verify_id_token", return_value={
        "uid": "user-1", "firebase": {"sign_in_provider": "password"},
    })
    def test_equity_preserves_json_after_reading_request_body(self, _verify) -> None:
        with self.app.test_request_context(
            "/equity",
            method="POST",
            headers={"Authorization": "Bearer test-token"},
            json={
                "ranges": ["AsKh", "QdQc"],
                "board": "",
                "iterations": 100,
            },
        ):
            response = calculate_equity_secure(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.get_data())["players"], 2)

    def test_secure_workers_reject_missing_and_anonymous_tokens(self) -> None:
        for worker in (calculate_equity_secure, solve_holdem_spot_secure):
            with self.subTest(worker=worker.__name__):
                with self.app.test_request_context("/", method="POST", json={}):
                    self.assertEqual(worker(request).status_code, 401)
                with patch("main.auth.verify_id_token", return_value={
                    "uid": "guest", "firebase": {"sign_in_provider": "anonymous"},
                }):
                    with self.app.test_request_context(
                        "/", method="POST", json={},
                        headers={"Authorization": "Bearer guest-token"},
                    ):
                        self.assertEqual(worker(request).status_code, 403)
                with patch("main.auth.verify_id_token", side_effect=auth.InvalidIdTokenError("invalid")):
                    with self.app.test_request_context(
                        "/", method="POST", json={},
                        headers={"Authorization": "Bearer invalid-token"},
                    ):
                        self.assertEqual(worker(request).status_code, 401)

    def test_secure_equity_accepts_verified_user(self) -> None:
        with patch("main.auth.verify_id_token", return_value={
            "uid": "user-1", "firebase": {"sign_in_provider": "password"},
        }):
            with self.app.test_request_context(
                "/equity", method="POST",
                headers={"Authorization": "Bearer test-token"},
                json={"ranges": ["AsKh", "QdQc"], "board": "", "iterations": 100},
            ):
                response = calculate_equity_secure(request)
        self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    unittest.main()
