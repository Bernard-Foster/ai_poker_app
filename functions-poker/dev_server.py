from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from equity_service import calculate_holdem_equity
from multi_street_solver_service import solve_holdem


class EquityHandler(BaseHTTPRequestHandler):
    def _respond(self, status: int, body: dict) -> None:
        payload = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.end_headers()
        self.wfile.write(payload)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._respond(200, {"ok": True})

    def do_POST(self) -> None:  # noqa: N802
        if self.path not in ("/equity", "/solver"):
            self._respond(404, {"error": "NOT_FOUND"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 16 * 1024:
                self._respond(413, {"error": "PAYLOAD_TOO_LARGE"})
                return
            request = json.loads(self.rfile.read(length) or b"null")
            result = (
                calculate_holdem_equity(request)
                if self.path == "/equity"
                else solve_holdem(request)
            )
            self._respond(200, result)
        except (json.JSONDecodeError, TypeError, ValueError) as error:
            self._respond(400, {"error": "INVALID_REQUEST", "message": str(error)})
        except Exception as error:  # PokerKit can raise specialized parse errors.
            self._respond(422, {"error": "CALCULATION_FAILED", "message": str(error)})

    def log_message(self, format: str, *args: object) -> None:
        print(f"[equity] {format % args}")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 5055), EquityHandler)
    print("PokerKit server: http://127.0.0.1:5055")
    server.serve_forever()
