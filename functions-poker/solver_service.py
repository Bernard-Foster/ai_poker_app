from __future__ import annotations

from dataclasses import dataclass
import math
import random
from typing import Any

from pokerkit import Card, StandardHighHand, parse_range

SOLVER_VERSION = 1
MAX_ITERATIONS = 100_000
DEFAULT_ITERATIONS = 10_000
BET_FRACTIONS = (0.33, 0.67, 1.0, None)


@dataclass(frozen=True)
class SolverState:
    actor: int
    pot: int
    stacks: tuple[int, int]
    contributed: tuple[int, int]
    pending_bet: int
    checked: bool
    terminal: bool = False


class RiverCfrSolver:
    def __init__(
        self,
        hero_hand: frozenset[Card],
        opponent_range: tuple[frozenset[Card], ...],
        board: tuple[Card, ...],
        pot: int,
        stacks: tuple[int, int],
        iterations: int,
        seed: int,
    ) -> None:
        self.hero_hand = hero_hand
        self.opponent_range = opponent_range
        self.board = board
        self.pot = pot
        self.stacks = stacks
        self.iterations = iterations
        self.random = random.Random(seed)
        self.regrets: dict[tuple[str, str], list[float]] = {}
        self.strategy_sums: dict[tuple[str, str], list[float]] = {}
        self.hand_strength_cache: dict[str, StandardHighHand] = {}
        self.compatible_opponents = tuple(
            hand for hand in opponent_range
            if len(hand) == 2 and not hand.intersection(hero_hand | set(board))
        )
        if not self.compatible_opponents:
            raise ValueError("Opponent range has no legal combos after removing blockers.")

    @staticmethod
    def _hand_key(cards: frozenset[Card]) -> str:
        return "".join(sorted(repr(card) for card in cards))

    def _strategy(self, key: tuple[str, str], action_count: int) -> list[float]:
        regrets = self.regrets.setdefault(key, [0.0] * action_count)
        positives = [max(value, 0.0) for value in regrets]
        total = sum(positives)
        if total > 0:
            return [value / total for value in positives]
        return [1 / action_count] * action_count

    def _legal_actions(self, state: SolverState) -> list[str]:
        actor = state.actor
        gap = max(0, state.pending_bet - state.contributed[actor])
        if gap > 0:
            actions = ["fold"]
            if state.stacks[actor] > 0:
                actions.append("call")
            return actions

        actions = ["check"]
        for fraction in BET_FRACTIONS:
            label, amount = self._bet_amount(state, fraction)
            if amount > 0:
                actions.append(label)
        return actions

    def _bet_amount(self, state: SolverState, fraction: float | None) -> tuple[str, int]:
        actor = state.actor
        stack = state.stacks[actor]
        if fraction is None:
            return "all-in", stack
        amount = min(stack, max(1, round(state.pot * fraction)))
        return f"bet-{int(fraction * 100)}", amount

    @staticmethod
    def _replace(values: tuple[int, int], index: int, value: int) -> tuple[int, int]:
        result = list(values)
        result[index] = value
        return result[0], result[1]

    def _apply_action(
        self,
        state: SolverState,
        action: str,
    ) -> SolverState:
        actor = state.actor
        opponent = 1 - actor
        if action == "check":
            if state.checked:
                return SolverState(actor, state.pot, state.stacks, state.contributed, 0, True, True)
            return SolverState(opponent, state.pot, state.stacks, state.contributed, 0, True)

        if action == "fold":
            return SolverState(opponent, state.pot, state.stacks, state.contributed, 0, False, True)

        if action == "call":
            gap = max(0, state.pending_bet - state.contributed[actor])
            amount = min(state.stacks[actor], gap)
            stacks = self._replace(state.stacks, actor, state.stacks[actor] - amount)
            contributed = self._replace(
                state.contributed,
                actor,
                state.contributed[actor] + amount,
            )
            return SolverState(actor, state.pot + amount, stacks, contributed, max(contributed), False, True)

        label, amount = self._bet_amount(
            state,
            None if action == "all-in" else int(action.split("-")[1]) / 100,
        )
        assert label == action
        stacks = self._replace(state.stacks, actor, state.stacks[actor] - amount)
        contributed = self._replace(
            state.contributed,
            actor,
            state.contributed[actor] + amount,
        )
        return SolverState(opponent, state.pot + amount, stacks, contributed, max(contributed), False)

    def _terminal_utility(
        self,
        state: SolverState,
        hero_hand: frozenset[Card],
        opponent_hand: frozenset[Card],
        last_action: str | None,
    ) -> float:
        hero_contribution = state.contributed[0]
        if last_action == "fold":
            winner = state.actor
            if winner == 0:
                return float(state.pot - hero_contribution)
            return -float(hero_contribution)

        hero_value = self.hand_strength_cache.setdefault(
            self._hand_key(hero_hand),
            StandardHighHand.from_game(hero_hand, self.board),
        )
        opponent_value = self.hand_strength_cache.setdefault(
            self._hand_key(opponent_hand),
            StandardHighHand.from_game(opponent_hand, self.board),
        )
        if hero_value > opponent_value:
            return float(state.pot - hero_contribution)
        if hero_value < opponent_value:
            return -float(hero_contribution)
        return float(state.pot) / 2 - hero_contribution

    def _cfr(
        self,
        state: SolverState,
        hero_hand: frozenset[Card],
        opponent_hand: frozenset[Card],
        reach: tuple[float, float],
        history: str,
        last_action: str | None,
    ) -> float:
        if state.terminal:
            return self._terminal_utility(state, hero_hand, opponent_hand, last_action)

        actor = state.actor
        private_hand = hero_hand if actor == 0 else opponent_hand
        actions = self._legal_actions(state)
        key = (history, self._hand_key(private_hand))
        strategy = self._strategy(key, len(actions))
        strategy_sum = self.strategy_sums.setdefault(key, [0.0] * len(actions))
        for index, probability in enumerate(strategy):
            strategy_sum[index] += reach[actor] * probability

        action_utilities: list[float] = []
        for action, probability in zip(actions, strategy):
            next_reach = list(reach)
            next_reach[actor] *= probability
            action_utilities.append(self._cfr(
                self._apply_action(state, action),
                hero_hand,
                opponent_hand,
                (next_reach[0], next_reach[1]),
                f"{history}/{action}",
                action,
            ))
        node_utility = sum(
            probability * action_utility
            for probability, action_utility in zip(strategy, action_utilities)
        )

        regrets = self.regrets[key]
        opponent_reach = reach[1 - actor]
        for index, action_utility in enumerate(action_utilities):
            regret = action_utility - node_utility if actor == 0 else node_utility - action_utility
            regrets[index] += opponent_reach * regret
        return node_utility

    def solve(self) -> dict[str, Any]:
        for _ in range(self.iterations):
            opponent_hand = self.random.choice(self.compatible_opponents)
            self._cfr(
                SolverState(0, self.pot, self.stacks, (0, 0), 0, False),
                self.hero_hand,
                opponent_hand,
                (1.0, 1.0),
                "root",
                None,
            )

        root_key = ("root", self._hand_key(self.hero_hand))
        root_state = SolverState(0, self.pot, self.stacks, (0, 0), 0, False)
        actions = self._legal_actions(root_state)
        sums = self.strategy_sums.get(root_key, [0.0] * len(actions))
        total = sum(sums)
        strategy = [value / total for value in sums] if total > 0 else [1 / len(actions)] * len(actions)
        action_evs = self._root_action_evs(actions)
        recommended_index = max(range(len(actions)), key=lambda index: action_evs[index])
        return {
            "solverVersion": SOLVER_VERSION,
            "method": "monte_carlo_cfr",
            "street": "river",
            "iterations": self.iterations,
            "heroHand": self._hand_key(self.hero_hand),
            "strategy": [
                {"action": action, "frequency": probability, "ev": action_evs[index]}
                for index, (action, probability) in enumerate(zip(actions, strategy))
            ],
            "recommendedAction": actions[recommended_index],
            "bestActionEv": action_evs[recommended_index],
            "opponentCombos": len(self.compatible_opponents),
            "abstraction": {
                "betSizes": ["33% pot", "67% pot", "100% pot", "all-in"],
                "raiseCap": 0,
                "streetSampling": "none-river-only",
            },
        }

    def _average_strategy_for(self, key: tuple[str, str], action_count: int) -> list[float]:
        sums = self.strategy_sums.get(key)
        if not sums or len(sums) != action_count or sum(sums) == 0:
            return [1 / action_count] * action_count
        total = sum(sums)
        return [value / total for value in sums]

    def _root_action_evs(self, actions: list[str]) -> list[float]:
        totals = [0.0] * len(actions)
        for opponent_hand in self.compatible_opponents:
            root = SolverState(0, self.pot, self.stacks, (0, 0), 0, False)
            for index, action in enumerate(actions):
                totals[index] += self._evaluate_average_strategy(
                    self._apply_action(root, action),
                    self.hero_hand,
                    opponent_hand,
                    f"root/{action}",
                    action,
                )
        return [round(total / len(self.compatible_opponents), 3) for total in totals]

    def _evaluate_average_strategy(
        self,
        state: SolverState,
        hero_hand: frozenset[Card],
        opponent_hand: frozenset[Card],
        history: str,
        last_action: str,
    ) -> float:
        if state.terminal:
            return self._terminal_utility(state, hero_hand, opponent_hand, last_action)
        actor = state.actor
        hand = hero_hand if actor == 0 else opponent_hand
        actions = self._legal_actions(state)
        strategy = self._average_strategy_for((history, self._hand_key(hand)), len(actions))
        return sum(
            probability * self._evaluate_average_strategy(
                self._apply_action(state, action),
                hero_hand,
                opponent_hand,
                f"{history}/{action}",
                action,
            )
            for action, probability in zip(actions, strategy)
        )


def parse_solver_payload(payload: Any) -> tuple[frozenset[Card], tuple[frozenset[Card], ...], tuple[Card, ...], int, tuple[int, int], int, int]:
    if not isinstance(payload, dict):
        raise ValueError("Request body must be a JSON object.")
    hero = payload.get("hero")
    opponent_range = payload.get("opponentRange")
    board_text = payload.get("board")
    if not isinstance(hero, str) or len(hero) != 4:
        raise ValueError("hero must be an exact two-card hand such as AsKh.")
    if not isinstance(opponent_range, str) or not opponent_range.strip():
        raise ValueError("opponentRange must be a non-empty PokerStove range string.")
    if not isinstance(board_text, str) or len(board_text) != 10:
        raise ValueError("River solver requires a complete five-card board.")
    pot = payload.get("pot")
    stacks = payload.get("stacks")
    iterations = payload.get("iterations", DEFAULT_ITERATIONS)
    seed = payload.get("seed", 0)
    if not isinstance(pot, int) or isinstance(pot, bool) or pot <= 0:
        raise ValueError("pot must be a positive integer.")
    if not isinstance(stacks, list) or len(stacks) != 2 or not all(
        isinstance(stack, int) and not isinstance(stack, bool) and stack >= 0
        for stack in stacks
    ):
        raise ValueError("stacks must contain two non-negative integers.")
    if not isinstance(iterations, int) or isinstance(iterations, bool) or not 100 <= iterations <= MAX_ITERATIONS:
        raise ValueError(f"iterations must be between 100 and {MAX_ITERATIONS}.")
    if not isinstance(seed, int) or isinstance(seed, bool):
        raise ValueError("seed must be an integer.")
    hero_cards = frozenset(Card.parse(hero.replace(" ", "")))
    board_cards = tuple(Card.parse(board_text.replace(" ", "")))
    if len(board_cards) != 5 or len(set(board_cards)) != 5:
        raise ValueError("board must contain five unique cards.")
    if len(hero_cards) != 2 or hero_cards.intersection(board_cards):
        raise ValueError("hero contains invalid or blocked cards.")
    opponent_hands = tuple(parse_range(opponent_range.strip()))
    return hero_cards, opponent_hands, board_cards, pot, (stacks[0], stacks[1]), iterations, seed


def solve_river(payload: Any) -> dict[str, Any]:
    (
        hero_hand,
        opponent_range,
        board,
        pot,
        stacks,
        iterations,
        seed,
    ) = parse_solver_payload(payload)
    return RiverCfrSolver(
        hero_hand,
        opponent_range,
        board,
        pot,
        stacks,
        iterations,
        seed,
    ).solve()
