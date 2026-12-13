from __future__ import annotations

from dataclasses import dataclass
import random
from typing import Any

from pokerkit import Card, StandardHighHand, parse_range

SOLVER_VERSION = 2
MAX_ITERATIONS = 100_000
DEFAULT_ITERATIONS = 10_000
BET_FRACTIONS = (0.33, 0.67, 1.0, None)
STREETS = {0: "preflop", 3: "flop", 4: "turn", 5: "river"}
MAX_RAISES_PER_STREET = 1
MAX_EV_SAMPLES = 200
MAX_QUALITY_SAMPLES = 32
CONVERGENCE_CHECKPOINTS = (0.25, 0.5, 0.75, 1.0)
STRATEGY_DRIFT_THRESHOLD = 0.03
EV_DRIFT_POT_THRESHOLD = 0.02
BEST_RESPONSE_POT_THRESHOLD = 0.05


@dataclass(frozen=True)
class SolverScenario:
    opponent_hand: frozenset[Card]
    runout: tuple[Card, ...]


@dataclass(frozen=True)
class SolverRootState:
    actor: int
    stacks: tuple[int, int]
    contributed: tuple[int, int]
    invested: tuple[int, int]
    pending_bet: int
    raises_this_street: int
    checked: bool
    hero_position: str
    small_blind: int
    big_blind: int
    ante: int
    action_history: tuple[tuple[str, int, str, int], ...]


@dataclass(frozen=True)
class SolverState:
    actor: int
    pot: int
    stacks: tuple[int, int]
    contributed: tuple[int, int]
    invested: tuple[int, int]
    pending_bet: int
    raises_this_street: int
    checked: bool
    board: tuple[Card, ...]
    terminal: bool = False


class HoldemCfrSolver:
    def __init__(
        self,
        hero_hand: frozenset[Card],
        opponent_range: tuple[frozenset[Card], ...],
        board: tuple[Card, ...],
        pot: int,
        stacks: tuple[int, int],
        iterations: int,
        seed: int,
        root_state: SolverRootState | None = None,
    ) -> None:
        self.hero_hand = hero_hand
        self.opponent_range = opponent_range
        self.initial_board = board
        self.pot = pot
        self.stacks = stacks
        self.iterations = iterations
        self.root_state = root_state
        self.random = random.Random(seed)
        self.regrets: dict[tuple[str, str], list[float]] = {}
        self.strategy_sums: dict[tuple[str, str], list[float]] = {}
        self.hand_strength_cache: dict[str, StandardHighHand] = {}
        blocked = hero_hand | set(board)
        self.compatible_opponents = tuple(
            hand for hand in opponent_range
            if len(hand) == 2 and not hand.intersection(blocked)
        )
        if not self.compatible_opponents:
            raise ValueError("Opponent range has no legal combos after removing blockers.")
        self.scenarios: list[SolverScenario] = []
        self.convergence_checkpoints: list[dict[str, Any]] = []
        self.previous_policy_snapshot: dict[tuple[str, str], tuple[float, ...]] | None = None

    @staticmethod
    def _replace(values: tuple[int, int], index: int, value: int) -> tuple[int, int]:
        result = list(values)
        result[index] = value
        return result[0], result[1]

    @staticmethod
    def _hand_key(cards: frozenset[Card]) -> str:
        return "".join(sorted(repr(card) for card in cards))

    @staticmethod
    def _board_key(board: tuple[Card, ...]) -> str:
        return "".join(repr(card) for card in board)

    def _root_history(self) -> str:
        if self.root_state is None or not self.root_state.action_history:
            return "root"
        encoded = ",".join(
            f"{street}:{actor}:{action}:{amount}"
            for street, actor, action, amount in self.root_state.action_history
        )
        return f"root[{encoded}]"

    def _street_name(self, board_size: int | None = None) -> str:
        return STREETS[len(self.initial_board) if board_size is None else board_size]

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
        actions: list[str] = []
        if gap > 0:
            actions.append("fold")
            actions.append("call")
            if state.raises_this_street < MAX_RAISES_PER_STREET:
                actions.extend(self._available_aggression_labels(state, raising=True))
            return actions

        actions.append("check")
        actions.extend(self._available_aggression_labels(state, raising=False))
        return actions

    def _available_aggression_labels(
        self,
        state: SolverState,
        raising: bool,
    ) -> list[str]:
        actions: list[str] = []
        actor = state.actor
        for fraction in BET_FRACTIONS:
            label, amount = self._aggression_amount(state, fraction, raising)
            if amount > 0 and label not in actions:
                actions.append(label)
        return actions

    def _aggression_amount(
        self,
        state: SolverState,
        fraction: float | None,
        raising: bool,
    ) -> tuple[str, int]:
        actor = state.actor
        stack = state.stacks[actor]
        prefix = "raise" if raising else "bet"
        if fraction is None:
            return "all-in", stack
        gap = max(0, state.pending_bet - state.contributed[actor]) if raising else 0
        target = min(stack, gap + max(1, round(state.pot * fraction)))
        return f"{prefix}-{int(fraction * 100)}", target

    def _root_state(self) -> SolverState:
        if self.root_state is None:
            return SolverState(
                actor=0,
                pot=self.pot,
                stacks=self.stacks,
                contributed=(0, 0),
                invested=(0, 0),
                pending_bet=0,
                raises_this_street=0,
                checked=False,
                board=self.initial_board,
            )
        return SolverState(
            actor=self.root_state.actor,
            pot=self.pot,
            stacks=self.root_state.stacks,
            contributed=self.root_state.contributed,
            invested=self.root_state.invested,
            pending_bet=self.root_state.pending_bet,
            raises_this_street=self.root_state.raises_this_street,
            checked=self.root_state.checked,
            board=self.initial_board,
        )

    def _sample_runout(self, opponent_hand: frozenset[Card]) -> tuple[Card, ...]:
        missing = 5 - len(self.initial_board)
        if missing == 0:
            return ()
        blocked = self.hero_hand | opponent_hand | set(self.initial_board)
        deck_text = "".join(
            f"{rank}{suit}"
            for rank in "23456789TJQKA"
            for suit in "cdhs"
        )
        deck = tuple(card for card in Card.parse(deck_text) if card not in blocked)
        return tuple(self.random.sample(deck, missing))

    def _advance_street(self, state: SolverState, runout: tuple[Card, ...]) -> SolverState:
        cards_needed = 3 if len(state.board) == 0 else 1
        dealt = len(state.board) - len(self.initial_board)
        if dealt < 0 or dealt + cards_needed > len(runout):
            raise RuntimeError("Solver chance sample does not contain the required runout.")
        next_board = state.board + runout[dealt:dealt + cards_needed]
        terminal = len(next_board) == 5
        return SolverState(
            actor=0,
            pot=state.pot,
            stacks=state.stacks,
            contributed=(0, 0),
            invested=state.invested,
            pending_bet=0,
            raises_this_street=0,
            checked=False,
            board=next_board,
            terminal=terminal,
        )

    def _complete_betting_round(
        self,
        state: SolverState,
        runout: tuple[Card, ...],
    ) -> SolverState:
        if len(state.board) == 5:
            return SolverState(
                state.actor,
                state.pot,
                state.stacks,
                state.contributed,
                state.invested,
                0,
                state.raises_this_street,
                True,
                state.board,
                True,
            )
        return self._advance_street(state, runout)

    def _apply_action(
        self,
        state: SolverState,
        action: str,
        runout: tuple[Card, ...],
    ) -> SolverState:
        actor = state.actor
        opponent = 1 - actor
        if action == "check":
            if state.checked:
                return self._complete_betting_round(state, runout)
            return SolverState(
                opponent,
                state.pot,
                state.stacks,
                state.contributed,
                state.invested,
                0,
                state.raises_this_street,
                True,
                state.board,
            )

        if action == "fold":
            return SolverState(
                opponent,
                state.pot,
                state.stacks,
                state.contributed,
                state.invested,
                0,
                state.raises_this_street,
                False,
                state.board,
                True,
            )

        if action == "call":
            gap = max(0, state.pending_bet - state.contributed[actor])
            amount = min(state.stacks[actor], gap)
            stacks = self._replace(state.stacks, actor, state.stacks[actor] - amount)
            contributed = self._replace(
                state.contributed,
                actor,
                state.contributed[actor] + amount,
            )
            invested = self._replace(
                state.invested,
                actor,
                state.invested[actor] + amount,
            )
            called = SolverState(
                actor,
                state.pot + amount,
                stacks,
                contributed,
                invested,
                max(contributed),
                state.raises_this_street,
                False,
                state.board,
            )
            return self._complete_betting_round(called, runout)

        raising = action.startswith("raise-")
        label, amount = self._aggression_amount(
            state,
            None if action == "all-in" else int(action.rsplit("-", 1)[1]) / 100,
            raising,
        )
        if label != action:
            raise AssertionError(f"Expected {label}, received {action}.")
        stacks = self._replace(state.stacks, actor, state.stacks[actor] - amount)
        contributed = self._replace(
            state.contributed,
            actor,
            state.contributed[actor] + amount,
        )
        invested = self._replace(
            state.invested,
            actor,
            state.invested[actor] + amount,
        )
        return SolverState(
            opponent,
            state.pot + amount,
            stacks,
            contributed,
            invested,
            max(contributed),
            state.raises_this_street + int(raising),
            False,
            state.board,
        )

    def _terminal_utility(
        self,
        state: SolverState,
        hero_hand: frozenset[Card],
        opponent_hand: frozenset[Card],
        last_action: str | None,
    ) -> float:
        hero_invested = state.invested[0]
        if last_action == "fold":
            winner = state.actor
            if winner == 0:
                return float(state.pot - hero_invested)
            return -float(hero_invested)

        hero_key = f"{self._hand_key(hero_hand)}|{self._board_key(state.board)}"
        opponent_key = f"{self._hand_key(opponent_hand)}|{self._board_key(state.board)}"
        hero_value = self.hand_strength_cache.setdefault(
            hero_key,
            StandardHighHand.from_game(hero_hand, state.board),
        )
        opponent_value = self.hand_strength_cache.setdefault(
            opponent_key,
            StandardHighHand.from_game(opponent_hand, state.board),
        )
        if hero_value > opponent_value:
            return float(state.pot - hero_invested)
        if hero_value < opponent_value:
            return -float(hero_invested)
        return float(state.pot) / 2 - hero_invested

    def _info_key(
        self,
        state: SolverState,
        history: str,
        private_hand: frozenset[Card],
    ) -> tuple[str, str]:
        public = f"{history}|{self._board_key(state.board)}|{state.pot}|{state.stacks}|{state.pending_bet}"
        return public, self._hand_key(private_hand)

    def _cfr(
        self,
        state: SolverState,
        hero_hand: frozenset[Card],
        scenario: SolverScenario,
        reach: tuple[float, float],
        history: str,
        last_action: str | None,
        traverser: int,
    ) -> float:
        if state.terminal:
            return self._terminal_utility(
                state,
                hero_hand,
                scenario.opponent_hand,
                last_action,
            )

        actor = state.actor
        private_hand = hero_hand if actor == 0 else scenario.opponent_hand
        actions = self._legal_actions(state)
        key = self._info_key(state, history, private_hand)
        strategy = self._strategy(key, len(actions))
        strategy_sum = self.strategy_sums.setdefault(key, [0.0] * len(actions))
        for index, probability in enumerate(strategy):
            strategy_sum[index] += reach[actor] * probability

        if actor != traverser:
            action_index = self.random.choices(
                range(len(actions)),
                weights=strategy,
                k=1,
            )[0]
            action = actions[action_index]
            next_reach = list(reach)
            next_reach[actor] *= strategy[action_index]
            return self._cfr(
                self._apply_action(state, action, scenario.runout),
                hero_hand,
                scenario,
                (next_reach[0], next_reach[1]),
                f"{history}/{action}",
                action,
                traverser,
            )

        action_utilities: list[float] = []
        for action, probability in zip(actions, strategy):
            next_reach = list(reach)
            next_reach[actor] *= probability
            action_utilities.append(self._cfr(
                self._apply_action(state, action, scenario.runout),
                hero_hand,
                scenario,
                (next_reach[0], next_reach[1]),
                f"{history}/{action}",
                action,
                traverser,
            ))
        node_utility = sum(
            probability * action_utility
            for probability, action_utility in zip(strategy, action_utilities)
        )
        opponent_reach = reach[1 - actor]
        regrets = self.regrets[key]
        for index, action_utility in enumerate(action_utilities):
            regret = (
                action_utility - node_utility
                if actor == 0
                else node_utility - action_utility
            )
            regrets[index] += opponent_reach * regret
        return node_utility

    def _average_strategy_for(
        self,
        key: tuple[str, str],
        action_count: int,
    ) -> list[float]:
        sums = self.strategy_sums.get(key)
        if not sums or len(sums) != action_count or sum(sums) == 0:
            return [1 / action_count] * action_count
        return [value / sum(sums) for value in sums]

    def _evaluate_average_strategy(
        self,
        state: SolverState,
        scenario: SolverScenario,
        history: str,
        last_action: str,
    ) -> float:
        if state.terminal:
            return self._terminal_utility(
                state,
                self.hero_hand,
                scenario.opponent_hand,
                last_action,
            )
        actor = state.actor
        private_hand = self.hero_hand if actor == 0 else scenario.opponent_hand
        actions = self._legal_actions(state)
        strategy = self._average_strategy_for(
            self._info_key(state, history, private_hand),
            len(actions),
        )
        action_index = self.random.choices(
            range(len(actions)),
            weights=strategy,
            k=1,
        )[0]
        action = actions[action_index]
        return self._evaluate_average_strategy(
            self._apply_action(state, action, scenario.runout),
            scenario,
            f"{history}/{action}",
            action,
        )

    def _root_action_evs(self, actions: list[str]) -> list[float]:
        scenarios = self.scenarios[-min(MAX_EV_SAMPLES, len(self.scenarios)):]
        totals = [0.0] * len(actions)
        for scenario in scenarios:
            for index, action in enumerate(actions):
                totals[index] += self._evaluate_average_strategy(
                    self._apply_action(self._root_state(), action, scenario.runout),
                    scenario,
                    f"{self._root_history()}/{action}",
                    action,
                )
        return [round(total / len(scenarios), 3) for total in totals]

    def _policy_snapshot(self) -> dict[tuple[str, str], tuple[float, ...]]:
        snapshot: dict[tuple[str, str], tuple[float, ...]] = {}
        for key, sums in self.strategy_sums.items():
            total = sum(sums)
            if total > 0:
                snapshot[key] = tuple(value / total for value in sums)
        return snapshot

    @staticmethod
    def _strategy_l1(left: tuple[float, ...], right: tuple[float, ...]) -> float:
        return sum(abs(a - b) for a, b in zip(left, right)) / 2

    def _policy_drift(
        self,
        current: dict[tuple[str, str], tuple[float, ...]],
    ) -> float:
        if self.previous_policy_snapshot is None:
            return 1.0
        shared = current.keys() & self.previous_policy_snapshot.keys()
        comparable = [
            self._strategy_l1(current[key], self.previous_policy_snapshot[key])
            for key in shared
            if len(current[key]) == len(self.previous_policy_snapshot[key])
        ]
        if not comparable:
            return 1.0
        return sum(comparable) / len(comparable)

    def _best_response_value(
        self,
        state: SolverState,
        scenario: SolverScenario,
        responder: int,
        history: str,
        last_action: str,
        rng: random.Random,
    ) -> float:
        if state.terminal:
            return self._terminal_utility(
                state,
                self.hero_hand,
                scenario.opponent_hand,
                last_action,
            )
        actor = state.actor
        private_hand = self.hero_hand if actor == 0 else scenario.opponent_hand
        actions = self._legal_actions(state)
        values = [
            self._best_response_value(
                self._apply_action(state, action, scenario.runout),
                scenario,
                responder,
                f"{history}/{action}",
                action,
                rng,
            )
            for action in actions
        ] if actor == responder else []
        if actor == responder:
            return max(values) if responder == 0 else min(values)

        strategy = self._average_strategy_for(
            self._info_key(state, history, private_hand),
            len(actions),
        )
        action_index = rng.choices(range(len(actions)), weights=strategy, k=1)[0]
        action = actions[action_index]
        return self._best_response_value(
            self._apply_action(state, action, scenario.runout),
            scenario,
            responder,
            f"{history}/{action}",
            action,
            rng,
        )

    def _sampled_best_response_gap(self) -> float:
        scenarios = self.scenarios[-min(MAX_QUALITY_SAMPLES, len(self.scenarios)):]
        if not scenarios:
            return float("inf")
        rng = random.Random(self.random.getrandbits(128))
        hero_best = 0.0
        opponent_best = 0.0
        for scenario in scenarios:
            hero_best += self._best_response_value(
                self._root_state(), scenario, 0, self._root_history(), "check", rng
            )
            opponent_best += self._best_response_value(
                self._root_state(), scenario, 1, self._root_history(), "check", rng
            )
        return max(0.0, round((hero_best - opponent_best) / (2 * len(scenarios)), 3))

    def _record_convergence_checkpoint(self, iteration: int) -> None:
        random_state = self.random.getstate()
        try:
            root_actions = self._legal_actions(self._root_state())
            root_key = self._info_key(
                self._root_state(),
                self._root_history(),
                self.hero_hand,
            )
            current_policy = self._policy_snapshot()
            root_strategy = current_policy.get(
                root_key,
                tuple(1 / len(root_actions) for _ in root_actions),
            )
            previous_checkpoint = self.convergence_checkpoints[-1] if self.convergence_checkpoints else None
            root_drift = 1.0 if previous_checkpoint is None else self._strategy_l1(
                root_strategy,
                tuple(item["frequency"] for item in previous_checkpoint["rootStrategy"]),
            )
            action_evs = self._root_action_evs(root_actions)
            best_action_ev = max(action_evs)
            previous_best_ev = (
                previous_checkpoint["bestActionEv"]
                if previous_checkpoint is not None
                else best_action_ev
            )
            self.convergence_checkpoints.append({
                "iteration": iteration,
                "strategyNodes": len(current_policy),
                "rootStrategy": [
                    {"action": action, "frequency": frequency}
                    for action, frequency in zip(root_actions, root_strategy)
                ],
                "rootActionEvs": action_evs,
                "bestActionEv": best_action_ev,
                "meanPolicyDrift": round(self._policy_drift(current_policy), 6),
                "rootStrategyDrift": round(root_drift, 6),
                "bestActionEvDrift": round(best_action_ev - previous_best_ev, 6),
                "sampledBestResponseGap": self._sampled_best_response_gap(),
            })
            self.previous_policy_snapshot = current_policy
        finally:
            self.random.setstate(random_state)

    def _quality_summary(self) -> dict[str, Any]:
        final = self.convergence_checkpoints[-1]
        normalized_ev_drift = abs(final["bestActionEvDrift"]) / max(1, self.pot)
        normalized_best_response = final["sampledBestResponseGap"] / max(1, self.pot)
        converged = (
            final["meanPolicyDrift"] <= STRATEGY_DRIFT_THRESHOLD
            and final["rootStrategyDrift"] <= STRATEGY_DRIFT_THRESHOLD
            and normalized_ev_drift <= EV_DRIFT_POT_THRESHOLD
            and normalized_best_response <= BEST_RESPONSE_POT_THRESHOLD
        )
        status = "converged" if converged else "preliminary"
        return {
            "diagnosticsVersion": 1,
            "status": status,
            "converged": converged,
            "sampleCount": min(MAX_QUALITY_SAMPLES, len(self.scenarios)),
            "finalMeanPolicyDrift": final["meanPolicyDrift"],
            "finalRootStrategyDrift": final["rootStrategyDrift"],
            "finalBestActionEvDrift": final["bestActionEvDrift"],
            "sampledBestResponseGap": final["sampledBestResponseGap"],
            "thresholds": {
                "meanPolicyDrift": STRATEGY_DRIFT_THRESHOLD,
                "rootStrategyDrift": STRATEGY_DRIFT_THRESHOLD,
                "bestActionEvDriftPotFraction": EV_DRIFT_POT_THRESHOLD,
                "bestResponseGapPotFraction": BEST_RESPONSE_POT_THRESHOLD,
            },
            "scope": "sampled best response against the current heads-up abstraction",
        }

    def solve(self) -> dict[str, Any]:
        checkpoint_iterations = {
            max(1, round(self.iterations * fraction))
            for fraction in CONVERGENCE_CHECKPOINTS
        }
        for iteration in range(1, self.iterations + 1):
            opponent_hand = self.random.choice(self.compatible_opponents)
            scenario = SolverScenario(opponent_hand, self._sample_runout(opponent_hand))
            self.scenarios.append(scenario)
            for traverser in (0, 1):
                self._cfr(
                    self._root_state(),
                    self.hero_hand,
                    scenario,
                    (1.0, 1.0),
                    self._root_history(),
                    None,
                    traverser,
                )
            if iteration in checkpoint_iterations:
                self._record_convergence_checkpoint(iteration)

        root_actions = self._legal_actions(self._root_state())
        root_key = self._info_key(
            self._root_state(),
            self._root_history(),
            self.hero_hand,
        )
        sums = self.strategy_sums.get(root_key, [0.0] * len(root_actions))
        total = sum(sums)
        strategy = (
            [value / total for value in sums]
            if total > 0
            else [1 / len(root_actions)] * len(root_actions)
        )
        action_evs = self._root_action_evs(root_actions)
        recommended_index = max(range(len(root_actions)), key=action_evs.__getitem__)
        return {
            "solverVersion": SOLVER_VERSION,
            "method": "external_sampling_cfr",
            "street": self._street_name(),
            "iterations": self.iterations,
            "heroHand": self._hand_key(self.hero_hand),
            "rootState": {
                "actor": self._root_state().actor,
                "stacks": list(self._root_state().stacks),
                "contributed": list(self._root_state().contributed),
                "invested": list(self._root_state().invested),
                "pendingBet": self._root_state().pending_bet,
                "raisesThisStreet": self._root_state().raises_this_street,
                "checked": self._root_state().checked,
                "heroPosition": (
                    self.root_state.hero_position if self.root_state else "unknown"
                ),
                "smallBlind": self.root_state.small_blind if self.root_state else 0,
                "bigBlind": self.root_state.big_blind if self.root_state else 0,
                "ante": self.root_state.ante if self.root_state else 0,
                "actionHistory": (
                    [
                        {
                            "street": street,
                            "actor": actor,
                            "action": action,
                            "amount": amount,
                        }
                        for street, actor, action, amount in self.root_state.action_history
                    ]
                    if self.root_state
                    else []
                ),
            },
            "strategy": [
                {
                    "action": action,
                    "frequency": probability,
                    "ev": action_evs[index],
                }
                for index, (action, probability) in enumerate(zip(root_actions, strategy))
            ],
            "recommendedAction": root_actions[recommended_index],
            "bestActionEv": action_evs[recommended_index],
            "opponentCombos": len(self.compatible_opponents),
            "quality": self._quality_summary(),
            "convergence": self.convergence_checkpoints,
            "abstraction": {
                "betSizes": ["33% pot", "67% pot", "100% pot", "all-in"],
                "raiseCap": MAX_RAISES_PER_STREET,
                "streetSampling": "external-runout-sampling",
                "supportedStreets": list(STREETS.values()),
            },
        }


def parse_holdem_solver_payload(
    payload: Any,
) -> tuple[
    frozenset[Card],
    tuple[frozenset[Card], ...],
    tuple[Card, ...],
    int,
    tuple[int, int],
    int,
    int,
    SolverRootState | None,
]:
    if not isinstance(payload, dict):
        raise ValueError("Request body must be a JSON object.")
    hero = payload.get("hero")
    opponent_range = payload.get("opponentRange")
    board_text = payload.get("board")
    if not isinstance(hero, str) or len(hero.replace(" ", "")) != 4:
        raise ValueError("hero must be an exact two-card hand such as AsKh.")
    if not isinstance(opponent_range, str) or not opponent_range.strip():
        raise ValueError("opponentRange must be a non-empty PokerStove range string.")
    if not isinstance(board_text, str):
        raise ValueError("board must be a card string for preflop, flop, turn, or river.")
    board_text = board_text.replace(" ", "")
    if len(board_text) not in (0, 6, 8, 10):
        raise ValueError("board must contain 0, 3, 4, or 5 cards.")

    pot = payload.get("pot")
    stacks = payload.get("stacks")
    iterations = payload.get("iterations", DEFAULT_ITERATIONS)
    seed = payload.get("seed", 0)
    if not isinstance(pot, int) or isinstance(pot, bool) or pot <= 0:
        raise ValueError("pot must be a positive integer.")
    if not isinstance(stacks, list) or len(stacks) != 2 or not all(
        isinstance(stack, int) and not isinstance(stack, bool) and stack > 0
        for stack in stacks
    ):
        raise ValueError("stacks must contain two positive integers.")
    if (
        not isinstance(iterations, int)
        or isinstance(iterations, bool)
        or not 100 <= iterations <= MAX_ITERATIONS
    ):
        raise ValueError(f"iterations must be between 100 and {MAX_ITERATIONS}.")
    if not isinstance(seed, int) or isinstance(seed, bool):
        raise ValueError("seed must be an integer.")

    root_state: SolverRootState | None = None
    root_payload = payload.get("rootState")
    if root_payload is not None:
        if not isinstance(root_payload, dict):
            raise ValueError("rootState must be an object.")
        actor = root_payload.get("actor")
        root_stacks = root_payload.get("stacks")
        contributed = root_payload.get("contributed")
        invested = root_payload.get("invested")
        pending_bet = root_payload.get("pendingBet")
        raises_this_street = root_payload.get("raisesThisStreet")
        checked = root_payload.get("checked")
        hero_position = root_payload.get("heroPosition", "unknown")
        small_blind = root_payload.get("smallBlind", 0)
        big_blind = root_payload.get("bigBlind", 0)
        ante = root_payload.get("ante", 0)
        history_payload = root_payload.get("actionHistory", [])
        if actor != 0:
            raise ValueError("rootState.actor must be 0 because Hero is the solver actor.")
        for field_name, values, allow_zero in (
            ("stacks", root_stacks, False),
            ("contributed", contributed, True),
            ("invested", invested, True),
        ):
            if not isinstance(values, list) or len(values) != 2 or not all(
                isinstance(value, int)
                and not isinstance(value, bool)
                and (value >= 0 if allow_zero else value > 0)
                for value in values
            ):
                qualifier = "non-negative" if allow_zero else "positive"
                raise ValueError(f"rootState.{field_name} must contain two {qualifier} integers.")
        if tuple(root_stacks) != (stacks[0], stacks[1]):
            raise ValueError("rootState.stacks must match the top-level stacks.")
        if (
            not isinstance(pending_bet, int)
            or isinstance(pending_bet, bool)
            or pending_bet < 0
            or not isinstance(raises_this_street, int)
            or isinstance(raises_this_street, bool)
            or not 0 <= raises_this_street <= MAX_RAISES_PER_STREET
            or not isinstance(checked, bool)
            or not isinstance(hero_position, str)
            or not hero_position.strip()
            or len(hero_position) > 16
            or any(
                not isinstance(value, int) or isinstance(value, bool) or value < 0
                for value in (small_blind, big_blind, ante)
            )
        ):
            raise ValueError("rootState has invalid betting, blind, or position fields.")
        if any(contribution > investment for contribution, investment in zip(contributed, invested)):
            raise ValueError("rootState.contributed cannot exceed invested chips.")
        if pending_bet != max(contributed):
            raise ValueError("rootState.pendingBet must equal the largest street contribution.")
        if not isinstance(history_payload, list) or len(history_payload) > 256:
            raise ValueError("rootState.actionHistory must be an array of at most 256 actions.")
        action_history: list[tuple[str, int, str, int]] = []
        allowed_actions = {"post", "fold", "check", "call", "bet", "raise", "all-in"}
        for item in history_payload:
            if not isinstance(item, dict):
                raise ValueError("Each rootState.actionHistory entry must be an object.")
            street = item.get("street")
            history_actor = item.get("actor")
            action = item.get("action")
            amount = item.get("amount", 0)
            if (
                street not in STREETS.values()
                or history_actor not in (0, 1)
                or action not in allowed_actions
                or not isinstance(amount, int)
                or isinstance(amount, bool)
                or amount < 0
            ):
                raise ValueError("rootState.actionHistory contains an invalid action.")
            action_history.append((street, history_actor, action, amount))
        root_state = SolverRootState(
            actor=actor,
            stacks=(root_stacks[0], root_stacks[1]),
            contributed=(contributed[0], contributed[1]),
            invested=(invested[0], invested[1]),
            pending_bet=pending_bet,
            raises_this_street=raises_this_street,
            checked=checked,
            hero_position=hero_position.strip(),
            small_blind=small_blind,
            big_blind=big_blind,
            ante=ante,
            action_history=tuple(action_history),
        )

    hero_cards = frozenset(Card.parse(hero.replace(" ", "")))
    board_cards = tuple(Card.parse(board_text)) if board_text else ()
    if len(hero_cards) != 2:
        raise ValueError("hero contains invalid cards.")
    if len(board_cards) not in STREETS or len(set(board_cards)) != len(board_cards):
        raise ValueError("board must contain 0, 3, 4, or 5 unique cards.")
    if hero_cards.intersection(board_cards):
        raise ValueError("hero cards are blocked by the board.")
    opponent_hands = tuple(parse_range(opponent_range.strip()))
    return (
        hero_cards,
        opponent_hands,
        board_cards,
        pot,
        (stacks[0], stacks[1]),
        iterations,
        seed,
        root_state,
    )


def solve_holdem(payload: Any) -> dict[str, Any]:
    return HoldemCfrSolver(*parse_holdem_solver_payload(payload)).solve()
