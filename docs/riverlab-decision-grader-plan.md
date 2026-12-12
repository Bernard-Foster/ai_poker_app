# RiverLab Decision Grader Plan

## Core Principle

"Good/bad" must grade the **decision process**, not the hand outcome. A bad call can win and a correct call can lose. Every grade must include a reason and confidence.

## Current Reality

The current bot policy is not a solver or a neutral decision tree. It is a stochastic, personality-driven heuristic:

- Nit intentionally over-folds.
- Calling Station intentionally calls too wide.
- Loose Aggressive intentionally bluffs too much.
- `variance` introduces randomness.
- It scores hand strength, position, stack depth, pot odds, and basic pressure.

Grading the Hero by "what this bot would do" would be wrong. It mixes two different questions:

1. What is strategically defensible?
2. What exploits this particular bot's leaks?

## Recommended Model

Create three grading layers.

### 1. Legality

- Was the action legal?
- Was the amount legal?
- Did the player act with the correct stack state?
- Confidence: high.
- This layer is authoritative.

### 2. RiverLab Reference Decision

- Use a deterministic training benchmark derived from a cleaned version of the policy.
- No personality mistakes.
- No randomness.
- Return `recommended`, `acceptable`, or `mistake`.
- Explain the factors: position, strength, pot odds, stack depth, board, and street.
- Initial confidence: medium.

### 3. Exploit Reference

- Use the opponent's known bot profile.
- Model tendencies such as fold-to-pressure, calling frequency, aggression, and bluff frequency.
- Produce an "effective exploit" grade rather than theoretically optimal play.
- Keep it separate from the neutral reference grade.
- Example: a marginal call can be wrong generally but profitable against an extremely passive betting profile.
- Confidence: profile-dependent.

The UI can simplify these into `Good`, `Acceptable`, or `Poor`, but the stored assessment must remain precise.

## Decision Snapshot

At every Hero action, store a full immutable snapshot:

- Tournament, hand, and action ID
- Street and board
- Hero cards
- Hero seat and button position
- Active and folded players
- Stack for every player
- Contributions and pot before action
- Amount to call and raise range
- Legal action kinds
- Opponent bot profile IDs
- Player action history on prior streets
- Decision duration and timestamp

This is the crucial missing piece. Current history reconstructs much of the hand, but it does not retain the exact legal-action menu and opponent state at each decision.

## Assessment Record

Each Hero action should receive:

```ts
assessment: {
  grade: "good" | "acceptable" | "poor";
  confidence: "high" | "medium" | "low";
  referenceAction: "fold" | "check" | "call" | "bet" | "raise";
  referenceAmount?: number;
  actualAction: "fold" | "check" | "call" | "bet" | "raise";
  actualAmount?: number;
  evidence: string[];
  policyVersion: number;
  requiresMoreData?: boolean;
}
```

Reasons should remain structured:

- "Pot odds required 33%; estimated equity was 26%."
- "The profile folds 82% to three-bets, supporting pressure."
- "The selected size committed too much stack for the remaining range."
- "No timing or result outcome was used in this grade."

## Outcome Separation

Track two independent things:

- **Decision grade**: generated before knowing the result.
- **Outcome**: chips won/lost and showdown result.

Do not use the result to revise the grade.

## Progress Aggregation

Aggregate grades into Progress:

- Good decision rate
- Poor decision rate by street
- Poor decisions by position
- Poor decisions by action type
- Good decision plus losing outcome frequency
- Average timing for good versus poor decisions
- Fast errors by street
- Slow correct decisions by street

This creates useful distinctions such as "Your river decisions are fast, but the fast ones are low quality."

## Current TXT Support

Current newer RiverLab files support:

- Action sequence
- Street
- Cards and board
- Pot before action
- Hero duration
- Timestamp
- Final result and pot awards

They do not fully support:

- Exact legal action menu
- Minimum/maximum raise amounts
- Active player count at the moment of action
- Opponent profile ID
- Reconstructed private ranges
- Exact stack context for every player at action time
- Structured assessment output

Therefore:

- New live hands must capture `DecisionSnapshot` and grade directly.
- New exports must include the snapshot through backward-compatible optional fields.
- Older exports may be replayed and timed but should receive `No grade: insufficient decision context`, not an invented assessment.

## Implementation Order

1. Add immutable `DecisionSnapshot` capture during tournament play.
2. Convert the bot policy into a deterministic evaluator that returns action scores and reasons.
3. Add grading for clear cases first: illegal, dominated sizing, forced all-ins, and obvious pot-odds mistakes.
4. Store assessment in hand history and export it.
5. Show decision grade in Hand Review.
6. Aggregate grades into Progress.
7. Add equity/range-based grading later.
8. Use Gemini only to explain the already-computed grade.

## Equity and Range Boundary

Equity/range-based grading is a later phase. It requires explicit opponent-range assumptions, blocker handling, side-pot-aware equity, and versioned calculation inputs. Until that layer exists, grades must not claim solver-backed accuracy.

## Important Boundary: Gemini

Gemini must not decide whether an action was good.

Gemini receives verified facts generated by the RiverLab evaluator and explains:

- Why the grade was assigned
- Which factors controlled the recommendation
- How the actual action differed from the reference
- Which uncertainty remains

Gemini output must not alter:

- The grade
- Confidence
- Reference action
- Reference amount
- Stored evidence

This keeps grading stable, testable, versioned, and reproducible.

## Acceptance Criteria

- Every graded action links to an immutable `DecisionSnapshot`.
- The same snapshot and policy version always produce the same grade.
- Hand outcomes do not change the stored grade.
- Bot personality inference remains separate from neutral reference grading.
- Old hand histories render `No grade` when required context is absent.
- Progress aggregates grade counts and timing by street, position, and action type.
- Gemini only receives and explains an existing verified assessment.
