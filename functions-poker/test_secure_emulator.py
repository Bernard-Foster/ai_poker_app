import json
import os
import unittest
from urllib.request import Request, urlopen
from uuid import uuid4

from flask import Flask, request

from main import calculate_equity_secure, solve_holdem_spot_secure


@unittest.skipUnless(os.environ.get("FIREBASE_AUTH_EMULATOR_HOST"), "Auth emulator required")
class SecureWorkerEmulatorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.app = Flask(__name__)
        host = os.environ["FIREBASE_AUTH_EMULATOR_HOST"]
        endpoint = f"http://{host}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key"

        def signup(payload: dict) -> str:
            req = Request(
                endpoint,
                data=json.dumps(payload).encode(),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urlopen(req, timeout=10) as response:
                return json.load(response)["idToken"]

        cls.registered_token = signup({
            "email": f"worker-{uuid4().hex}@example.test",
            "password": "example-password",
            "returnSecureToken": True,
        })
        cls.anonymous_token = signup({"returnSecureToken": True})

    def test_worker_auth_and_valid_calculations(self) -> None:
        cases = (
            (calculate_equity_secure, {
                "ranges": ["AsKh", "QdQc"], "board": "", "iterations": 100,
            }),
            (solve_holdem_spot_secure, {
                "hero": "AsAh", "opponentRange": "72o", "board": "AcKdQh9s",
                "pot": 100, "stacks": [1000, 1000], "iterations": 100, "seed": 7,
            }),
        )
        for worker, payload in cases:
            with self.subTest(worker=worker.__name__):
                for token, status in (
                    ("invalid", 401),
                    (self.anonymous_token, 403),
                    (self.registered_token, 200),
                ):
                    with self.app.test_request_context(
                        "/", method="POST", json=payload,
                        headers={"Authorization": f"Bearer {token}"},
                    ):
                        self.assertEqual(worker(request).status_code, status)


if __name__ == "__main__":
    unittest.main()
