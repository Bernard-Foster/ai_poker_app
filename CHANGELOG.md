# Changelog

RiverLab follows [Semantic Versioning](https://semver.org/) and [Keep a Changelog](https://keepachangelog.com/). Each numbered update is tracked in [the update tree](docs/update-tree.md).

## [Unreleased]

## [2.2.0] - 2026-12-30

### Added

- `RL-2.2.0-009`: Configurable tournament starting stacks, bet-sizing slider, visible dealer button, and animated move/deal status.
- `RL-2.2.0-010`: Export completed hands after elimination and export locally saved hands from History.
- `RL-2.2.0-011`: Server-side Firestore checkpoints with transactional revisions and seven-day expiry for tournament state.
- `RL-2.2.0-012`: Authenticated multiplayer rooms with server-authoritative play and completed-hand export.
- `RL-2.2.0-013`: Release metadata, documentation, and production hosting configuration.
- `RL-2.2.0-001`: Versioned, position-aware preflop bot ranges with personality-weighted legal decisions and persisted range diagnostics.
- `RL-2.2.0-002`: Board-texture, draw-aware, and made-hand postflop bot policy with explainable action diagnostics.
- `RL-2.2.0-003`: Bot Tells Progress analytics for observed VPIP, PFR, 3-bet, fold-to-3-bet, c-bet, continuation, and wet-board calling by profile and position, with sample-aware Dojo drill recommendations.
- `RL-2.2.0-004`: Pot-, SPR-, profile-, intent-, street-, and stack-aware bot sizing with legal bounds, short-stack all-ins, and persisted diagnostics.
- `RL-2.2.0-005`: Session-scoped, sample-gated exploit tendencies for Hero fold/call behavior, with positional c-bet evidence and separate persisted bot diagnostics.
- `RL-2.2.0-006`: Bounded ICM-aware personality and diagnostics-derived interactive bot-logic replay.
- `RL-2.2.0-007`: Trace-v2 persisted bot decision lifecycle with stages 0–10 and explicit exact hole cards for every player, including folded and uncontested bots.
- `RL-2.2.0-008`: IndexedDB tournament history with 500-hand/100 MB budgeted retention, legacy localStorage migration, byte/status reporting, and visible storage errors.
- `RL-2.1.0-001`: Street-agnostic Hold'em solver roots for preflop, flop, turn, and river using blocker-safe external runout sampling and street transitions.
- `RL-2.1.0-002`: Convergence checkpoints, policy drift, EV drift, sampled best-response gap, and explicit preliminary/converged quality status.
- `RL-2.1.0-003`: DecisionSnapshot schema v2 with exact action history, blinds, antes, Hero position, remaining stacks, total investment, current-street contributions, and captured legal state.
- `RL-2.1.0-004`: Converged solver EV-loss grading for captured heads-up decisions, exact action upgrades, range provenance, heuristic fallback, and solver/heuristic Progress metrics.
- Alternating external-sampling CFR and rollout-based action EV evaluation for bounded multi-street runtime.
- All-street solver contract and HTTP tests.
- `RL-2.1.0-005`: Global legal/version footer and Firebase Hosting production configuration.

### Changed

- `/solver` now routes to the `solve_holdem` implementation and accepts 0, 3, 4, or 5 public cards.
- The Firebase export is named `solve_holdem_spot` to match its all-street scope.

### Known limitations

- Refreshing the page does not restore the active tournament view.
- Browser hand history is subject to local retention and is not a cloud backup.
- Tournament-pressure logic is heuristic, not full ICM; solver grading has a separate, heads-up scope.

## [2.0.1] - 2026-12-12

### Added

- Versioned decision snapshots and deterministic heuristic assessments for tournament actions.
- Decision metadata export/import in RiverLab hand histories.
- Decision Ledger review UI and grade/pace reporting in Progress.
- Heads-up river Monte Carlo CFR foundation with explicit ranges, blockers, action EVs, and versioned betting abstraction.
- Local `/solver`, Firebase `solveRiverSpot`, and Next.js `/api/solver` endpoints.
- Solver contract, deterministic smoke, and HTTP integration tests.

### Changed

- The web package now reports RiverLab release version `2.0.1`.
- Solver and heuristic grading remain separate evidence paths so heuristic results cannot be presented as solver output.

### Known Boundaries

- The solver currently supports heads-up river decisions only.
- The abstraction uses check/bet/call/fold and fixed 33%, 67%, 100% pot, or all-in bets with no re-raises.
- Exploitability and convergence thresholds are not yet implemented.
- Gemini, when added to explanations, must not calculate, alter, or overwrite solver grades.

### Validation

- 12 Python worker tests pass.
- The exact river smoke is deterministic and returns normalized strategy frequencies with finite EVs.
- The Next.js production build compiles, typechecks, and exposes `/api/solver`.

[Unreleased]: https://github.com/Bernard-Foster/ai_poker_app/compare/v2.2.0...HEAD
[2.2.0]: https://github.com/Bernard-Foster/ai_poker_app/compare/v2.0.1...v2.2.0
[2.0.1]: https://github.com/Bernard-Foster/ai_poker_app/releases/tag/v2.0.1
