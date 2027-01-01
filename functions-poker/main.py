from __future__ import annotations

import json
import logging
from typing import Any

import firebase_admin
from firebase_admin import auth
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
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
            "Cache-Control": "no-store",
        },
    )


def _calculate_equity(request: https_fn.Request) -> https_fn.Response:
    if request.method != "POST":
        return _response({"error": "METHOD_NOT_ALLOWED"}, 405)

    raw_body = request.get_data(cache=True)
    if len(raw_body) > MAX_BODY_BYTES:
        return _response({"error": "PAYLOAD_TOO_LARGE"}, 413)

    try:
        payload = request.get_json(silent=False)
        return _response(calculate_holdem_equity(payload))
    except (TypeError, ValueError) as error:
        return _response({"error": "INVALID_REQUEST", "message": str(error)}, 400)
    except Exception as error:  # PokerKit can raise specialized card/range errors.
        return _response({"error": "CALCULATION_FAILED", "message": str(error)}, 422)


def _solve_holdem_spot(request: https_fn.Request) -> https_fn.Response:
    if request.method != "POST":
        return _response({"error": "METHOD_NOT_ALLOWED"}, 405)

    raw_body = request.get_data(cache=True)
    if len(raw_body) > MAX_BODY_BYTES:
        return _response({"error": "PAYLOAD_TOO_LARGE"}, 413)

    try:
        payload = request.get_json(silent=False)
        return _response(solve_holdem(payload))
    except (TypeError, ValueError) as error:
        return _response({"error": "INVALID_REQUEST", "message": str(error)}, 400)
    except Exception as error:  # PokerKit can raise specialized card/range errors.
        return _response({"error": "CALCULATION_FAILED", "message": str(error)}, 422)


def _require_registered_user(request: https_fn.Request) -> https_fn.Response | None:
    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer ") or not authorization[7:].strip():
        return _response({"error": "UNAUTHENTICATED"}, 401)
    try:
        try:
            app = firebase_admin.get_app()
        except ValueError:
            app = firebase_admin.initialize_app()
        decoded = auth.verify_id_token(authorization[7:].strip(), app=app, check_revoked=True)
        if decoded.get("firebase", {}).get("sign_in_provider") == "anonymous":
            return _response({"error": "SIGN_UP_REQUIRED"}, 403)
        return None
    except (
        auth.InvalidIdTokenError,
        auth.ExpiredIdTokenError,
        auth.RevokedIdTokenError,
        auth.UserDisabledError,
        auth.UserNotFoundError,
        ValueError,
    ):
        return _response({"error": "UNAUTHENTICATED"}, 401)
    except Exception:
        logging.exception("Unable to verify worker authentication")
        return _response({"error": "AUTH_UNAVAILABLE"}, 503)


@https_fn.on_request(
    region="us-central1",
    memory=options.MemoryOption.MB_512,
    timeout_sec=120,
    max_instances=10,
)
def calculate_equity_secure(request: https_fn.Request) -> https_fn.Response:
    if request.method == "OPTIONS":
        return _response({"ok": True})
    error = _require_registered_user(request)
    return error if error is not None else _calculate_equity(request)


@https_fn.on_request(
    region="us-central1",
    memory=options.MemoryOption.MB_512,
    timeout_sec=120,
    max_instances=10,
)
def solve_holdem_spot_secure(request: https_fn.Request) -> https_fn.Response:
    if request.method == "OPTIONS":
        return _response({"ok": True})
    error = _require_registered_user(request)
    return error if error is not None else _solve_holdem_spot(request)
