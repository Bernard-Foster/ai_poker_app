# RiverLab Update Tree

This is the maintained index of product and engineering updates. One update ID is created for each user-visible or architecture-level change.

## ID Format

`RL-<major>.<minor>.<patch>-<sequence>`

Example: `RL-2.0.1-005`

- Patch release: bug fixes, compatibility fixes, or bounded internal improvements.
- Minor release: backward-compatible capability or scope expansion.
- Major release: breaking contract, architecture, or product behavior change.
- Branch: `fix/<scope>`, `feat/<scope>`, or `release/<major>.<minor>.<patch>`.
- Tag: `v<major>.<minor>.<patch>` after release verification.

## 2.0.1 Solver Foundation

| ID | Update | Status | Primary Surfaces | Validation |
| --- | --- | --- | --- | --- |
| RL-2.0.1-001 | Capture versioned tournament decision state before Hero acts. | Complete | `structured-engine.ts`, `history.ts` | Tournament history smoke tests |
| RL-2.0.1-002 | Add deterministic outcome-independent heuristic grading v1. | Complete | `grader.ts`, `grader-smoke.ts` | Grader smoke tests |
| RL-2.0.1-003 | Persist assessments and snapshots through TXT export/import and review. | Complete | History parser, review mapper, Decision Ledger | Parser and structured-engine smoke tests |
| RL-2.0.1-004 | Aggregate grades and grade/timing data in Progress. | Complete | `progress.ts`, dashboard UI | Structured-engine and Progress regression tests |
| RL-2.0.1-005 | Add a heads-up, range-aware, river-only Monte Carlo CFR engine. | Complete | `solver_service.py` | Deterministic solver contract tests |
| RL-2.0.1-006 | Expose solver through local, Firebase, and Next.js boundaries. | Complete | Worker handlers, `/api/solver` | HTTP tests and production build |
| RL-2.0.1-007 | Establish release versioning and documented technical boundaries. | Complete | Changelog, release notes, package metadata | Diff and release audit |

## 2.1.0 Multi-Street Solver

| ID | Update | Status | Primary Surfaces | Validation |
| --- | --- | --- | --- | --- |
| RL-2.1.0-001 | Replace river-root assumptions with a street-agnostic Hold'em CFR state and sampled future board transitions. | Complete for feature validation | `multi_street_solver_service.py`, worker endpoints, `/api/solver` | 20 worker tests and production Next.js build |
| RL-2.1.0-002 | Add convergence checkpoints, policy drift, EV drift, and a sampled heads-up best-response gap. | Complete for feature validation | Solver service and fixed fixtures | Deterministic diagnostics and 500-iteration benchmark |
| RL-2.1.0-003 | Add exact captured roots with action history, blinds, antes, contributions, stacks, pending bets, and Hero position. | Complete for feature validation | Snapshot v2, solver request mapper, worker root-state contract | 22 worker tests, tournament suite, production build |
| RL-2.1.0-004 | Add solver EV-loss grading with verified/provisional quality tiers and heuristic fallback. | Complete for feature validation | Tournament route, grading engine, history, Progress | Solver grading tests, bounded live requests, production action probe |
| RL-2.1.0-005 | Add the global legal/version footer and reproducible Firebase Hosting deployment target. | Complete for deployment | `layout.tsx`, `globals.css`, `firebase.json`, API proxies | Responsive preview, production builds, Firebase dry run |

## 2.2.0 Bot Intelligence

| ID | Update | Status | Primary Surfaces | Validation |
| --- | --- | --- | --- | --- |
| RL-2.2.0-001 | Add versioned preflop ranges with normalized active-seat position, profile-weighted legal actions, and explainable history diagnostics. | Complete for deployment | Bot policy, tournament engines, history parser | Policy smoke, tournament smoke/stress, production build, live SSR revision |
| RL-2.2.0-002 | Add board-texture, draw, and made-hand postflop policy with normalized action weights and persisted diagnostics. | Complete for feature validation | Postflop policy, tournament engines, history parser | Texture smoke, history round-trip, stress suite, production build |
| RL-2.2.0-003 | Add history-derived Bot Tells analytics with profile/position grouping, exact opportunity denominators, and sample-gated Dojo drill recommendations. | Complete for feature validation | Progress analytics, bot drill selector, dashboard | Analytics and recommendation smoke, tournament suite, production build |
| RL-2.2.0-004 | Add sizing intelligence from pot, stack-to-pot ratio, value/bluff intent, profile, street, and short-stack constraints. | Complete for feature validation | Bot sizing policy, tournament engines, history diagnostics | Legal bounds, profile sizing, all-in, SPR, history round-trip, tournament suite |
| RL-2.2.0-005 | Add bounded exploit tendencies from accumulated Hero actions without changing neutral grading. | Complete for feature validation | Bot adaptation policy, both tournament engines, history diagnostics | Sample gates, fold/call/c-bet fixtures, policy integration, history round-trip, tournament suite |
| RL-2.2.0-006 | Add bounded ICM-aware personality plus interactive diagnostics-derived bot-decision replay. | Complete for feature validation | Tournament context, bot policy, history, dashboard replay | Bubble and short-stack fixtures, legacy replay test, history round-trip, production build |
| RL-2.2.0-007 | Record trace-v2 stages 0–10 from raw engine input through complete classification derivation, policy transforms, legal selection, sizing, engine execution, and hand outcome; replay exact stages verbatim. | Complete for feature validation | Bot policy, trace contract, tournament engine, history, trace-first replay | Complete-stage assertion, raw-classification formulas, execution/outcome fixtures, history round-trip, tournament suite, production build |
| RL-2.2.0-008 | Persist exact trace histories in IndexedDB with 500-hand/100 MB retention, legacy localStorage migration, and visible storage status/errors. | Complete for feature validation | History storage, Progress, History, tournament/import saves | IndexedDB migration/merge smoke, byte/hand eviction, owner isolation, tournament suite, production build |
| RL-2.2.0-009 | Add configurable starting stacks, bet sizing, dealer indicator, and move/deal loading feedback. | Complete for feature validation | Tournament dashboard, styles, tournament API | Starting-stack, dealer-button, and loading browser tests |
| RL-2.2.0-010 | Export completed tournament hands after elimination and recover saved hands from History. | Complete for feature validation | Tournament dashboard, history storage | Bust and saved-history export browser tests |
| RL-2.2.0-011 | Store active tournament checkpoints in Firestore with transactional revisions and expiry. | Complete for feature validation | Tournament API, checkpoint and server store | Checkpoint smoke, Firestore emulator, multi-instance and level-two preview probes |
| RL-2.2.0-012 | Add authenticated multiplayer rooms, server-authoritative hands, and completed-hand export. | Complete for feature validation | Multiplayer client, Functions, Firestore rules | Multiplayer emulator and export smoke tests |
| RL-2.2.0-013 | Publish release metadata, documentation, and hosting configuration. | Complete for feature validation | README, changelog, package metadata, Firebase Hosting | Type check, tests, production build; live verification required |

## Planned

| Target | Update | Status | Entry Criterion |
| --- | --- | --- | --- |
| 2.3.0 | Add multiway ranges and side-pot/ICM abstractions. | Planned | Tournament contract and range compatibility tests |
| 2.4.0 | Expand betting and raise abstractions with larger convergence benchmarks. | Planned | Bounded runtime and exploitability evidence |

## Update Workflow

1. Create the work branch as `feat/<scope>` or `fix/<scope>`.
2. Assign the next `RL-<target-version>-NNN` ID before implementation begins.
3. Record behavior, affected modules, compatibility risks, and validation in the release note.
4. Keep `CHANGELOG.md` user-facing; keep solver limits and technical evidence in `docs/releases/`.
5. Cut `release/<version>` only after focused tests and production validation pass.
6. Merge the release, create an annotated `v<version>` tag, and mark its update IDs as shipped.
