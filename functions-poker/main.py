from __future__ import annotations

import json
from typing import Any

from firebase_functions import https_fn, options

from equity_service import calculate_holdem_equity
from multi_street_solver_service import solve_holdem

MAX_BODY_BYTES = 16 * 1024


def _response(body: dict[str, Any], status: int = 200) -> https_fn.Response:
    return https_fn.Response(
        response=json.dumps(body),
        status=status,
        headers={
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
            "Cache-Control": "no-store",
        },
    )


@https_fn.on_request(
    region="us-central1",
    memory=options.MemoryOption.MB_512,
    timeout_sec=120,
    max_instances=10,
)
def calculate_equity(request: https_fn.Request) -> https_fn.Response:
    if request.method == "OPTIONS":
        return _response({"ok": True})
    if request.method != "POST":
        return _response({"error": "METHOD_NOT_ALLOWED"}, 405)

    raw_body = request.get_data(cache=False)
    if len(raw_body) > MAX_BODY_BYTES:
        return _response({"error": "PAYLOAD_TOO_LARGE"}, 413)

    try:
        payload = request.get_json(silent=False)
        return _response(calculate_holdem_equity(payload))
    except (TypeError, ValueError) as error:
        return _response({"error": "INVALID_REQUEST", "message": str(error)}, 400)
    except Exception as error:  # PokerKit can raise specialized card/range errors.
        return _response({"error": "CALCULATION_FAILED", "message": str(error)}, 422)


@https_fn.on_request(
    region="us-central1",
    memory=options.MemoryOption.MB_512,
    timeout_sec=120,
    max_instances=10,
)
def solve_holdem_spot(request: https_fn.Request) -> https_fn.Response:
    if request.method == "OPTIONS":
        return _response({"ok": True})
    if request.method != "POST":
        return _response({"error": "METHOD_NOT_ALLOWED"}, 405)

    raw_body = request.get_data(cache=False)
    if len(raw_body) > MAX_BODY_BYTES:
        return _response({"error": "PAYLOAD_TOO_LARGE"}, 413)

    try:
        payload = request.get_json(silent=False)
        return _response(solve_holdem(payload))
    except (TypeError, ValueError) as error:
        return _response({"error": "INVALID_REQUEST", "message": str(error)}, 400)
    except Exception as error:  # PokerKit can raise specialized card/range errors.
        return _response({"error": "CALCULATION_FAILED", "message": str(error)}, 422)
