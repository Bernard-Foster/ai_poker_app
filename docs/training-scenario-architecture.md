# Training Scenario Architecture

## Purpose

RiverLab uses one versioned scenario contract for hand replay, action drills, imported hands, tournament snapshots, and AI coaching. The contract separates the verified poker state from the lesson presentation and from dynamic "what-if" outcomes.

## Two Modes, One Scenario

### Replay

Replay presents the canonical line from a real or authored hand. Street controls reveal decisions already reconstructed from that line.

- Does not mutate the underlying hand.
- Disables streets with no reconstructed decision.
- Shows the action actually recommended for each snapshot.
- Supports user scoring and AI explanation.

### What-if

What-if is a deterministic directed graph. An action moves the learner to a new decision node, a fold terminal, or a completion terminal.

- Calling, folding, raising, betting, and checking may create different future nodes.
- Later pot, equity, range, and legal actions belong to the selected branch.
- A branch can terminate early without inventing unseen streets.
- Every action is labeled `recommended`, `acceptable`, or `mistake` for feedback and scoring.

## Master Record

A scenario has five layers:

1. **Intent**: ID, title, topic, learning goal, difficulty, stage, and tags.
2. **Hand state**: cards, board, players, stacks, table metadata, and source.
3. **Canonical replay**: verified street decisions on the recorded line.
4. **Branch graph**: optional deterministic alternatives rooted at an entry decision.
5. **Coaching**: range context, concept, feedback, uncertainty, and practice focus.

`ReviewTemplate` is the product-facing wrapper. `PracticeGraph` is the versioned branch engine contract.

## Graph Contract

A practice graph contains:

- `schemaVersion`: content migration version.
- `slug` and `version`: stable identity and immutable content revision.
- `entryNodeId`: starting decision.
- `nodes`: deterministic decision states.

Every node contains:

- Street and title.
- Prompt and visible board-card count.
- Pot, amount to call, hero equity, and required equity.
- Legal action list.
- A concise coach concept.

Every action contains:

- Stable action ID and display label.
- Poker action kind and optional amount.
- Pedagogical assessment.
- Immediate feedback.
- `nextNodeId` or terminal outcome.

## Validation Gates

Scenario content must be rejected when:

- The entry node or a transition target is missing.
- Node or action IDs are duplicated.
- A continuing action has no target.
- A terminal action has a target.
- A node lacks a recommended action.
- Equity, board-card count, pot, or call amount is outside valid bounds.
- A replay decision is not legal in its reconstructed snapshot.
- PokerKit equity and RiverLab action facts disagree.

The runtime schema in `web-app/src/lib/reviews/practice.ts` enforces graph integrity. Poker and reconstruction validation remain upstream in the hand-review pipeline.

## Execution Rules

The client sends a selection to the deterministic branch engine. The engine:

1. Resolves the legal action at the current node.
2. Appends an immutable history step.
3. Moves to the target node or terminal state.
4. Calculates branch score from all decisions, including the final decision.

The engine must stay pure. It must not call PokerKit, Gemini, Firebase, random number generation, or network services.

## Fact Ownership

- **PokerKit** owns range equity, ties, card removal, and showdown calculation.
- **RiverLab** owns reconstruction, legal actions, pot odds, action alternatives, grades, graph validity, and branch state.
- **Gemini** owns explanation only. It receives verified facts and cannot select actions, recalculate values, mutate a hand, or choose a branch.
- **The UI** renders supplied values and never invents poker metrics.

## Authoring Workflow

1. Define the learning goal and one primary concept.
2. Create or import a canonical `DecisionSnapshot` for every replay checkpoint.
3. Resolve ranges and calculate verified equity through PokerKit.
4. Evaluate legal actions and mark the recommended action.
5. Author feedback for each action without changing the verified calculation.
6. Add only high-value alternate branches that teach a real consequence.
7. Give each new graph version a new integer version.
8. Validate schema and graph tests before publishing.
9. Review Replay and What-if in the browser on desktop and mobile.

## Scaling Rules

- Keep lessons focused on one concept. Link several graphs for a curriculum path.
- Reuse nodes when two action lines reach the same verified state.
- Do not duplicate an entire graph for cosmetic copy changes; bump content version and update only the affected node.
- Keep branch width intentional. Most nodes should offer two or three meaningful choices.
- Use terminal nodes for fold or hand completion rather than fabricated later streets.
- Persist session history as `{graphSlug, graphVersion, nodeId, actionId}` so an old learner attempt remains reproducible.

## Future Skill: Range Prediction Calibration

Add a lesson mode that asks the learner to estimate the opponent's range before each new street is revealed. The learner should assign hand groups to value, continue/call, bluff, and fold buckets, then explain the key assumption in one sentence.

After the next action or board card appears, RiverLab should score the estimate against the verified range model:

- Track which predicted combos survive, narrow, or are contradicted.
- Show calibration by category, not only whether the final action guess was correct.
- Replay the same hand at the turn and river to reveal how the range changes.
- Aggregate predictions across many hands by opponent profile, position, bet size, and board texture.
- Surface persistent tendencies such as over-narrowing bluffs, ignoring thin value, or failing to remove blocker combos.
- Keep the verified solver/PokerKit result hidden until the learner locks the estimate.

This is a later development track. It should reuse the review template and branch graph, but it must not block the current Replay, What-if, or Hand Review work.

## Current Implementation

- Graph schema: `web-app/src/lib/reviews/practice.ts`
- Deterministic engine: `web-app/src/lib/reviews/branch-engine.ts`
- Reference graph: `web-app/src/lib/reviews/branch-fixtures.ts`
- Engine smoke test: `web-app/src/lib/reviews/branch-smoke.ts`
- Product master record: `web-app/src/lib/reviews/templates.ts`
- Replay and What-if UI: `web-app/src/components/poker-dashboard.tsx`
