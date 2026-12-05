# AI Poker Dojo: Tournament Roadmap

## Product Vision

Build the Chess.com Game Review and Duolingo equivalent for poker tournament study.

The product turns real ClubWPT hand histories, manually entered casino hands, and generated scenarios into interactive lessons. Users replay their decisions, understand the best available action, practice similar spots, and measure whether their decision quality improves over time.

The app should distinguish between three outcomes that are often confused in poker:

- **Actual result:** What happened in the hand.
- **Decision quality:** Whether the action was sound against the stated assumptions.
- **Variance:** Why a correct decision can still lose chips.

A strong recommendation must be grounded in poker calculations. AI commentary explains the analysis; it should not invent the underlying answer.

## Core User Loop

```text
Import or create a hand
  -> Replay each decision point
  -> Inspect ranges, equity, odds, stacks, and sizing
  -> Retry the key decision
  -> Receive calculated feedback and AI coaching
  -> Practice similar generated spots
  -> Apply the skill online or in a casino
  -> Import the next session
  -> Measure recurring mistakes and improvement
```

## Primary Features

### 1. Hand History Replayer

The first MVP feature uses ClubWPT hand-history files.

Required capabilities:

- Import a ClubWPT `.txt` hand-history file.
- Parse the tournament, players, seats, stacks, blinds, positions, actions, board, and results.
- Split a file into individual hands.
- Replay forward, backward, street by street, action by action, or hand by hand.
- Reconstruct the pot and each player's stack at every decision point.
- Rebuild side pots and returned uncalled bets correctly.
- Hide opponent cards until a showdown unless the user explicitly reveals them.
- Identify and jump to the most consequential decisions.
- Support autoplay with adjustable speed.
- Allow the user to add notes and tags to a hand or decision.
- Preserve the original hand text for audit and parser debugging.
- Report unsupported log formats with useful diagnostics rather than silently guessing.

ClubWPT is the initial parser target. Other poker sites and manual entry can be added through separate parser adapters later.

### 2. Hand Review

Each imported hand becomes a Chess.com-style review.

For every hero decision, display:

- Position and street.
- Hero cards and visible board.
- Effective and absolute stack sizes.
- Current pot, bet to call, pot odds, and stack-to-pot ratio.
- Assumed hero and villain ranges.
- Legal actions and available sizing choices.
- Equity versus the selected range or ranges.
- Estimated expected value of plausible actions.
- EV loss relative to the best available line.

Use clear decision grades:

- **Excellent:** Best or effectively optimal line.
- **Good:** Reasonable line with little expected loss.
- **Leaky:** Avoidable range, action, or sizing error.
- **Bad:** Material expected-value or tournament-equity loss.

Feedback must be specific:

- Too loose or too tight for the displayed range.
- Calling when the hand cannot meet the required equity.
- Folding when the hand has enough equity to continue.
- Raising when weaker hands fold and stronger hands continue.
- Poor sizing that gives too-good a price, folds out value, or commits the wrong portion of the stack.

Do not score a result as a good decision merely because the player won.

### 3. Retry Mode

Replay the hand but stop before the user's original action. Hide the recommended answer until the user chooses a response.

The user can:

- Fold, check, call, bet, raise, or go all-in.
- Select a bet or raise size.
- Estimate the opponent range before receiving the full explanation.
- Retry the same decision immediately.
- Ask what changes if the opponent folds, calls, or raises.

A retry should show how the selected action compares with alternatives and explain the assumptions behind the result.

### 4. Scenario Dojo

Create repeatable scenarios for deliberate practice.

Editable scenario inputs:

- Tournament stage and field state.
- Number of players and table position.
- Hero and villain cards or ranges.
- Board and street.
- Blinds and antes.
- Pot, current bets, and side pots.
- Absolute and effective stacks.
- Previous actions.
- Player tendencies and range profiles.
- Random seed for reproducibility.

The scenario builder must prevent impossible states, including duplicate cards, negative stacks, invalid board sizes, and inconsistent pot totals.

Generated drills should vary one concept at a time where possible so the user can identify exactly what changed.

### 5. Lessons and Drills

A lesson follows a short, focused structure:

```text
Introduce one skill
  -> Guided example
  -> 5-10 decisions
  -> Immediate explanation
  -> Retry missed spots
  -> Similar-situation practice
  -> Stage challenge
  -> Review a personal hand using the skill
```

A decision presents enough context to make a reasoned choice:

- Hero hand and position.
- Opponent position and range.
- Board and prior action.
- Stack depth and pot state.
- Legal action choices.

The feedback should explain the answer without requiring the user to reverse-engineer hidden assumptions.

### 6. Personalized Improvement Journal

Users save reviewed hands and decisions to build a personal leak database.

Track:

- Accuracy by skill and tournament stage.
- Average EV loss in chips and big blinds.
- Missed value, over-bluffing, over-folding, over-calling, and sizing errors.
- Position, stack depth, board texture, and action category.
- Mistakes repeated across multiple sessions.
- Recent lessons completed and concepts due for review.
- Before-and-after performance on generated practice sets.

Use spaced repetition: a mistake returns after an interval in a similar but not identical scenario. Unlocking progression should be based on understanding and decision quality, not simply completing screens.

## Road to the Final Table

The main curriculum walks through the changing skills of a tournament from deep-stacked play to heads-up.

### Stage 1: Early Stage

Core themes:

- Opening ranges by position.
- Deep-stack planning and implied odds.
- Speculative hands and multiway play.
- Avoiding marginal confrontations.
- Chip preservation without unnecessary passivity.
- Basic pot odds and profitable continuation.

### Stage 2: Middle Stage

Core themes:

- Rising blinds and antes.
- 3-betting and big-blind defense.
- C-bet selection by board texture and range advantage.
- Stack-to-pot ratio planning.
- Exploiting player pools and individual tendencies.
- Defending against and executing late-position aggression.

### Stage 3: Approaching the Money

Core themes:

- Bubble dynamics.
- Attacking medium stacks as a big stack.
- Protecting a medium stack from unnecessary elimination.
- Short-stack push/fold interactions.
- Pay jumps and tournament-equity tradeoffs.
- Recognizing when survival is more valuable than adding chips.

### Stage 4: In the Money

Core themes:

- Laddering without becoming exploitable.
- Blind steals and resteals.
- Short-stack push/fold decisions.
- Choosing productive confrontations.
- Risk premiums as pay jumps change.
- Adjusting calling and shoving ranges to stack configuration.

### Stage 5: Final Two Tables

Core themes:

- Table dynamics and average-stack context.
- Final-table qualification pressure.
- Applying pressure at a sustainable frequency.
- Identifying who can call and who cannot.
- Avoiding marginal bust-outs before a major jump.
- ICM-aware three-way all-in decisions.

### Stage 6: Final Table

Core themes:

- Big-stack, medium-stack, and short-stack strategy.
- ICM pressure by seat and payout position.
- Positional leverage during multiway pots.
- Attacking stacks with meaningful risk premiums.
- Adjusting to opponents with different survival incentives.
- Distinguishing chip EV from tournament-dollar EV.

### Stage 7: Heads-Up

Core themes:

- Wide opening and defending ranges.
- Limp-versus-raise strategy.
- Adapting to one opponent.
- Small and polarized 3-bet strategies.
- Postflop board coverage and bluff/value balance.
- Short-stack push/fold play.
- Taking advantage of an opponent's fixed tendencies.

## Stack-Depth Tracks

Tournament-stage lessons should also be available through stack-depth tracks:

- Deep stacked.
- 40-60 BB.
- 20-40 BB.
- 10-20 BB.
- Push/fold stack.

This lets users practice the same concept at different stack depths and revisit the exact weakness exposed by their real hands.

## Tournament Challenge

The capstone experience is a **Championship Run**.

The user faces a sequence of curated or generated decision points from early stage through heads-up. The run is not a one-off quiz; it produces a report covering:

- Decision quality by stage.
- Skills mastered and concepts needing review.
- Largest estimated EV losses.
- Range or sizing errors.
- ICM decisions.
- Recommended rematch lessons.

A seed can reproduce the same run for content, comparison, or community challenges.

## Content and Real-Game Experiments

The app should support a public improvement project:

1. Import or record a real online or casino hand.
2. Explain the initial instinct and reasoning.
3. Run the poker analysis with visible assumptions.
4. Retry the decision in the dojo.
5. Complete generated practice based on the same mistake.
6. Apply the concept in a later session.
7. Compare decision metrics across time.

For honest evaluation, long-term profit must not be presented as the only measure. Track process metrics, sample size, game conditions, and variance alongside results.

## Analysis Architecture

### Deterministic Poker Layer

Use explicit, testable calculations for:

- Card and deck integrity.
- Legal actions and state transitions.
- Betting rounds and all-in handling.
- Pot, side-pot, and uncalled-bet allocation.
- Hand strength and winners.
- Range parsing and card removal.
- Equity and ties.
- Pot odds, minimum defense frequency, and stack-to-pot ratio.
- Tournament ICM where payout and stack data are sufficient.

### Coaching Layer

Use AI for:

- Plain-language explanation of calculated findings.
- Summarizing decision context.
- Identifying concepts to practice.
- Generating lesson variants from structured scenario constraints.
- Comparing the user's stated reasoning with the actual spot.

AI output should receive structured facts such as legal actions, equities, EV estimates, and range assumptions. It should not be the sole source of those values.

## Shared Domain Model

A durable core should model:

- Tournament metadata and payout structure.
- Players, positions, stacks, and statuses.
- Cards, ranges, decks, and boards.
- Streets and actions.
- Contributions, main pots, side pots, and returned bets.
- Decision snapshots.
- Analysis assumptions and confidence.
- Review grades and coaching explanations.
- Lesson attempts and spaced-review schedules.

Replay, manual scenarios, drills, and future multiplayer should share these concepts without sharing UI state.

## Trust and Credibility Requirements

- Show assumptions beside every recommendation.
- Separate certain facts from estimates.
- Disclose range sensitivity when a small range change alters the answer.
- Separate chip EV, tournament EV, and exploitative adjustments.
- Mark unsupported parser details instead of fabricating them.
- Avoid claiming solver precision when using a limited model.
- Preserve reproducibility through saved ranges, evaluator settings, and scenario seeds.
- Include automated rule tests for betting, payouts, side pots, ties, and dead bets.

## Development Order

### Phase 1: Reliable Replay MVP

1. Adopt the ClubWPT history format as a documented parser contract.
2. Create immutable hand and decision snapshot models.
3. Parse representative hands, including folds, all-ins, split pots, and side pots.
4. Build action-by-action replay from parsed snapshots.
5. Add parser and reconstruction tests.
6. Expose hand import and playback from the home screen.

### Phase 2: Decision Analysis

1. Add pot odds, equity, SPR, and required-equity views.
2. Add range assumptions and sensitivity checks.
3. Calculate and compare basic action EV.
4. Add retry mode and specific error feedback.
5. Save hands, notes, tags, and review summaries.

### Phase 3: Tournament Dojo

1. Build the curriculum schema and lesson progress model.
2. Create early-stage lessons and generated drills.
3. Add spaced repetition and personal mistake queues.
4. Expand the curriculum through the final table and heads-up.
5. Build the Championship Run experience.

### Phase 4: AI Coach

1. Define strict structured prompts from verified poker state.
2. Explain assumptions, choices, and EV loss in natural language.
3. Let users state their reasoning and receive targeted feedback.
4. Generate similar drills while preserving evaluator-valid constraints.

### Phase 5: Future Multiplayer

Live multiplayer tournaments are intentionally later. They require an authoritative server, authentication, matchmaking, reconnects, timers, persistence, anti-cheat measures, tournament clocks, and spectator support. The replay and dojo should remain useful without this service.

## MVP Acceptance Criteria

A successful first release can:

- Import a representative ClubWPT hand-history file.
- List and replay every parsed hand.
- Display correct cards, actions, board, stacks, pot, and winner state at each step.
- Stop before a selected hero action for retry.
- Calculate and show enough facts to explain a fold, call, or raise decision.
- Turn one missed decision into a repeatable similar drill.
- Save the review and display basic progress.
- Complete these tasks without requiring live multiplayer or a separate server deployment.

## Product Principle

The app is not primarily a tournament game. It is a personal poker improvement system built from real decisions. The central promise is:

> Import what you played, understand the decision, practice the pattern, and verify improvement in the next real game.
