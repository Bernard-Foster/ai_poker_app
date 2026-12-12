# Bot Preflop Range Upgrade Plan

## Goal

A preflop range model is the first strategic bot upgrade. It changes entry decisions without pretending to make postflop play solver-level.

The result should make bot play more coherent, position-aware, and recognizable while preserving each personality's characteristic leak.

## Proposed Preflop Model

Add a per-profile range system with four contexts:

- Unopened pot: `open`
- Facing an open: `fold`, `call`, `3-bet`
- Facing a 3-bet: `fold`, `call`, `4-bet`
- Blinds/heads-up: separate defense and steal ranges

Each hand class receives weighted behavior:

```ts
type HandWeight = {
  hand: string;       // "AA", "AKs", "KQo"
  open: number;       // 0-100
  call: number;
  threeBet: number;
  fold: number;
};
```

## Position Model

Ranges vary by position:

- Early position: narrow
- Middle position: moderate
- Cutoff/button: wide
- Small blind: polarized steal/defense
- Big blind: wide defense

The position model must work from heads-up through 10-max. Position groups should be normalized from seat distance to the button rather than hard-coded table size assumptions.

## Preserve Personality

Personality remains separate from strategic range construction.

- Nit: narrower opening and higher fold frequency
- Calling Station: broad flat-calling range and fewer 3-bets
- Loose Passive: wider calls and limited raising
- Loose Aggressive: wider opens and polarized 3-bets
- Loose Dunce: extremely wide, but still structurally coherent

A useful model is:

```text
effective range = base position range + profile tendency modifier
```

The bot's personality variables should influence how often it selects a legal range bucket. They must not bypass the range with an unrelated hand-strength score.

## Human Behavior Improvements

Ranges prevent problems such as:

- Bots repeatedly re-raising unrelated junk
- Calling decisions changing randomly hand-to-hand for the same card class
- Preflop behavior unrelated to position
- Aggressive personalities having no recognizable strategy
- A player facing a profile that cannot be analyzed or predicted

Bots may still vary through weighted frequencies, but their actions become internally consistent.

## Decision Flow

At each preflop action:

1. Normalize the exact two-card hand to a hand class.
2. Determine relative position from the button and table size.
3. Determine the preflop situation: unopened, versus open, versus 3-bet, blind defense, or heads-up.
4. Load the active position/profile range.
5. Inspect the action weights for the hand class.
6. Remove actions that are not legal in the current table state.
7. Select from the remaining weighted legal actions deterministically using the engine RNG.
8. Apply the action and retain the range decision in history.

Postflop policy remains unchanged in the MVP.

## Range Versioning

Every range configuration must carry a version:

```ts
rangeVersion: 1
```

Range changes must update the version so historical decisions can be compared to the policy that produced them.

## History and Progress

Record at each preflop decision:

- Hand class
- Relative position
- Active position group
- Active preflop situation
- Active range ID and version
- Legal actions
- Selected range bucket
- Action frequency for the selected action
- Bot profile ID
- Actual action and amount

This enables later analysis such as:

- "You over-folded against this LAG's 42% button opening range."
- "Calling Station flat-called wider than its baseline."
- Range participation by position
- Three-bet frequency by profile
- Hero versus profile range pressure

## Progress Aggregation

After range data is captured, Progress can add:

- VPIP and PFR by bot profile and position
- Call-versus-3-bet frequency
- Fold-to-3-bet frequency
- Four-bet frequency
- Range coverage by hand class
- Hero decisions against profile-specific ranges

Do not infer strategic quality from range usage alone. That remains a later evaluator/solver responsibility.

## MVP Scope

1. Hand-class matcher: `AKs`, `AQo`, pairs, off-suit, and suited.
2. Position groups from 2-max through 10-max.
3. Six personality range profiles.
4. Weighted open/call/3-bet/fold behavior.
5. Keep current postflop policy unchanged.
6. Store range ID, range version, position, hand class, and selected bucket in history.
7. Add range-policy smoke tests.
8. Add policy diagnostics showing selected legal bucket and normalized frequency.

## Out of Scope for MVP

- Solver-backed postflop ranges
- Equity calculation during bot selection
- Dynamic opponent-specific range adaptation
- ICM solver integration
- Gemini-generated range decisions
- Full Game Theory Optimal claims

## Determinism and Testing

The same cards, profile, position, legal actions, range version, and RNG input must produce the same preflop decision.

Required smoke tests:

- A Nit opens fewer hand classes from early position than a Loose Aggressive opens from the button.
- Calling Station flat-calls more of its defense range than it 3-bets.
- A 6-max early-position range is narrower than a cutoff/button range.
- Heads-up defense and steal ranges differ from full-ring ranges.
- Illegal actions are removed before weighted selection.
- Zero-stack all-in behavior remains unchanged and never folds.
- History retains range version, position, hand class, and selected bucket.

## Acceptance Criteria

- Every preflop bot action is explainable by an active range and selected bucket.
- Personality changes frequencies inside coherent structural ranges.
- Position changes range width in the expected direction.
- Postflop behavior remains unchanged.
- Current hand history and TXT imports remain backward compatible.
- Range policy remains deterministic and versioned.
- No solver-backed or AI-generated strategic claims are made by this MVP.
