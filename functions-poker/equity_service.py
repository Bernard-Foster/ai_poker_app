from __future__ import annotations

from typing import Any

from pokerkit import Card, Deck, StandardHighHand, calculate_equities, parse_range

MAX_PLAYERS = 9
MAX_ITERATIONS = 100_000
DEFAULT_ITERATIONS = 25_000


def parse_cards(value: str) -> tuple[Card, ...]:
    if not value:
        return ()
    if len(value) % 2:
        raise ValueError(
            "Board cards must use two characters per card, for example AsKdTc."
        )
    return Card.parse(value)


def validate_payload(payload: Any) -> tuple[list[str], str, int]:
    if not isinstance(payload, dict):
        raise ValueError("Request body must be a JSON object.")

    ranges = payload.get("ranges")
    if not isinstance(ranges, list) or not 2 <= len(ranges) <= MAX_PLAYERS:
        raise ValueError(f"ranges must contain between 2 and {MAX_PLAYERS} strings.")
    if not all(isinstance(item, str) and item.strip() for item in ranges):
        raise ValueError("Every range must be a non-empty string.")

    board = payload.get("board", "")
    if not isinstance(board, str):
        raise ValueError("board must be a card string.")
    board = "".join(board.split())
    if len(board) // 2 not in (0, 3, 4, 5):
        raise ValueError("A Hold'em board must contain 0, 3, 4, or 5 cards.")

    iterations = payload.get("iterations", DEFAULT_ITERATIONS)
    if not isinstance(iterations, int) or isinstance(iterations, bool):
        raise ValueError("iterations must be an integer.")
    if not 100 <= iterations <= MAX_ITERATIONS:
        raise ValueError(f"iterations must be between 100 and {MAX_ITERATIONS}.")

    return [item.strip() for item in ranges], board, iterations


def calculate_holdem_equity(payload: Any) -> dict[str, Any]:
    range_strings, board_string, iterations = validate_payload(payload)
    parsed_ranges = tuple(parse_range(item) for item in range_strings)
    board = parse_cards(board_string)

    raw_equities = calculate_equities(
        parsed_ranges,
        board,
        2,
        5,
        Deck.STANDARD,
        (StandardHighHand,),
        sample_count=iterations,
    )

    return {
        "equities": [float(value) for value in raw_equities],
        "iterations": iterations,
        "board": board_string,
        "players": len(parsed_ranges),
    }
