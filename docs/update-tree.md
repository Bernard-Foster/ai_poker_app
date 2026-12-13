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

## Planned

| Target | Update | Status | Entry Criterion |
| --- | --- | --- | --- |
| 2.1.0 | Add solver convergence and best-response exploitability metrics. | Planned | Reproducible thresholds on fixed fixtures |
| 2.1.0 | Map supported tournament river decisions to explicit ranges and solver evidence. | Planned | Range policy and end-to-end grading contract |
| 2.2.0 | Add turn chance sampling and a second betting round. | Planned | Valid chance-node and card-conservation tests |
| 2.3.0 | Add flop-to-river transitions and richer betting abstractions. | Planned | Bounded runtime and convergence evidence |

## Update Workflow

1. Create the work branch as `feat/<scope>` or `fix/<scope>`.
2. Assign the next `RL-<target-version>-NNN` ID before implementation begins.
3. Record behavior, affected modules, compatibility risks, and validation in the release note.
4. Keep `CHANGELOG.md` user-facing; keep solver limits and technical evidence in `docs/releases/`.
5. Cut `release/<version>` only after focused tests and production validation pass.
6. Merge the release, create an annotated `v<version>` tag, and mark its update IDs as shipped.
