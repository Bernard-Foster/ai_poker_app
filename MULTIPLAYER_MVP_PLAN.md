# RiverLab Multiplayer MVP Plan

## Purpose

This document aligns future Copilot sessions with the Firebase multiplayer work in
this repository. Continue from the existing implementation. Do not replace the
existing RiverLab tournament engine or reintroduce the deleted client-authoritative
multiplayer prototype.

Branch for this work: `firebase-integration-feature`

## Progress Update (2026-12-29)

- Firestore rules and the default Functions codebase are deployed to
  `poker-app-7584b`.
- The hosted `getMultiplayerSession` callable is deployed and rejects
  unauthenticated requests with `401 UNAUTHENTICATED`.
- The web UI restores confirmed rooms from `sessionStorage` and invite URLs,
  without implicitly joining an invitee.
- Friendly Firebase error mapping, duplicate-request busy states, and a local
  Leave Room View action are implemented.
- The membership/outsider reconnect path is covered by the Firestore emulator
  integration test.
- The signed-out room gate and invite-prefill flow pass Playwright in
  `web-app/tests/multiplayer.spec.ts`.
- The two-browser Auth/Functions/Firestore emulator flow passes signup, create,
  join, private cards, call, check, fold, and synchronized completion in
  `web-app/tests/multiplayer-two-client.spec.ts`.
- Auth mode switching no longer steals password focus when Create Account is
  selected.
- Callable move validation accepts Firebase's `null` representation for omitted
  optional amounts, and the client omits amounts for fold/check/call requests.
- Emulator integration now covers a full preflop-to-river showdown, all-in board
  auto-runout, chip conservation, and a three-player unequal-stack side pot.
- The deterministic suite now covers split pots, odd-chip order, comparator
  direction, short/full all-in reopening, side-pot eligibility, and seat rotation.
- A real two-account hosted Firebase smoke completed a hand and verified
  owner-only hole-card reads before deleting its temporary room and Auth users.

## Current Architecture

The multiplayer MVP uses this server-authoritative flow:

1. The web client calls Cloud Functions through authenticated callable functions.
2. A Function transaction creates or updates Firestore multiplayer documents.
3. Public game state is stored at `games/{gameId}`.
4. Each player's hole cards are stored at
   `games/{gameId}/privatePlayers/{uid}`.
5. The deck and other server-only state are stored at
   `games/{gameId}/privateState/state`.
6. Every accepted move is appended to
   `games/{gameId}/actions/{actionId}`.
7. The web client subscribes to public game state and only the signed-in player's
   private-card document.

Clients never create, update, or delete multiplayer Firestore documents directly.

## Implemented Foundation

### Firebase Functions

- `functions/src/index.ts` exports authenticated callables:
  - `createMultiplayerSession`
  - `getMultiplayerSession`
  - `joinMultiplayerSession`
  - `startMultiplayerSession`
  - `submitMultiplayerMove`
- `functions/src/lib/multiplayer-schema.ts` defines public/private/internal types
  and request validators.
- `functions/src/lib/multiplayer-game.ts` implements:
  - server-generated game IDs
  - create and transactional join
  - host-only start
  - server shuffle and deal
  - private hole-card writes
  - blinds
  - turn and legal-action projection
  - revision and identity checks
  - action audit records
  - betting-round completion
  - flop, turn, and river dealing
  - fold-win completion
  - showdown evaluation
  - main/side pot awards and deterministic odd chips
  - minimum raise and short all-in raise tracking
- `functions/src/lib/game-logic.ts` contains active-player and runnable-state
  helpers.

### Firestore Security Rules

`firestore.rules` currently enforces:

- only game members may read public game state
- only the owning signed-in user may read their private cards
- no client may read internal deck state
- only game members may read action records
- all direct client multiplayer writes are denied

### Web Client

- `web-app/src/client/gameClient.ts` wraps the four callables and Firestore
  subscriptions.
- `web-app/src/types/multiplayer.ts` mirrors the public multiplayer contract.
- `web-app/src/components/multiplayer-view.tsx` provides:
  - authentication gate
  - display name input
  - create room
  - join room by game ID
  - copy invite URL
  - waiting room roster
  - host-only deal button
  - live pot, street, board, stacks, and turn display
  - owner-only hole cards
  - legal fold/check/call/bet/raise controls
- `web-app/src/components/poker-dashboard.tsx` includes Multiplayer navigation.

### Validation Completed

- Functions lint and TypeScript build pass.
- Multiplayer smoke test passes.
- Firestore emulator integration passes create/join/start/moves and rules checks.
- Web-focused lint passes.
- Next.js production build passes.
- Multiplayer desktop/mobile navigation and sign-in dialog were browser checked.

## MVP Definition

The multiplayer MVP is complete when two authenticated users can:

1. create and join a room
2. see the waiting-room roster update live
3. start one Hold'em hand
4. see only their own hole cards
5. make only legal actions on their turn
6. progress preflop through river
7. finish by fold or showdown
8. see correct final stacks and pot state
9. reconnect and recover the latest room state after refresh
10. receive useful authentication, permission, stale-revision, and callable errors

One playable hand per room is sufficient for this MVP.

## Remaining Work

### 1. Deploy and Smoke-Test the Real Firebase Backend (Deployed)

The rules and default Functions codebase are deployed to `poker-app-7584b`, and
the hosted unauthenticated authentication boundary has been verified.

Hosted smoke complete: the repeatable script uses two temporary production Auth
users, completes one hand, verifies owner-only private cards, and cleans up.

Tasks:

- Confirm Firebase CLI project selection with `firebase use`.
- Deploy only the multiplayer dependencies first:
  - Firestore rules
  - default Functions codebase
- Verify callables appear in `us-central1`:
  - `createMultiplayerSession`
  - `joinMultiplayerSession`
  - `startMultiplayerSession`
  - `submitMultiplayerMove`
- Confirm callable CORS/App Check behavior for the local and hosted web origins.
- Verify email/password authentication is enabled in the Firebase project.
- Inspect Function logs for cold-start and transaction errors.
- Do not deploy the unrelated Python `poker` codebase as part of this slice.

Commands:

```bash
firebase use poker-app-7584b
firebase deploy --only firestore:rules
firebase deploy --only functions:default
```

Validation:

- create room succeeds from the production Firebase project
- unauthenticated callable request is rejected
- a second signed-in account can join
- direct client writes remain denied

### 2. Complete Invite and Reconnect Flow (Mostly Complete)

The UI now checks existing membership through `getMultiplayerSession`, restores a
confirmed room from `sessionStorage` or an invite URL, keeps a new invitee on the
explicit join path, and supports leaving the local room view.

Remaining: complete browser-level two-account refresh and invite testing.

Tasks:

- If the signed-in user is already in `playerUids`, restore the room subscription.
- If the user is not a member, keep the invite ID prefilled and show one explicit
  Join Room action.
- Persist the active game ID in `sessionStorage` for same-tab refresh recovery.
- Add a Leave Room View action that unsubscribes locally without mutating server
  membership in this MVP.
- Add a return-to-create-room control.
- Prevent invite hydration from starting private-state subscriptions before a
  successful join.

Suggested client shape:

- keep `enteredGameId` as form state
- keep `activeGameId` as confirmed server membership state
- subscribe only to `activeGameId`
- clear `activeGameId` when the selected room is intentionally left

Validation:

- create then refresh preserves the room
- copy invite and open in another account shows the prefilled join flow
- unauthenticated invite opens the sign-in gate without Firestore permission errors
- a stale/nonexistent game ID displays a useful not-found message

### 3. Strengthen Error and Loading States (Partially Complete)

Friendly error mapping, request busy states, and latest-state subscriptions are
implemented. Remaining improvements are copy feedback, richer subscription
status, and polished stale-revision retry feedback.

Tasks:

- Add concise user-facing messages for Firebase error codes:
  - unauthenticated
  - permission-denied
  - not-found
  - aborted/stale revision
  - failed-precondition
  - resource-exhausted/full room
- On stale revision, keep the live subscription authoritative and allow the user
  to retry against the latest revision rather than manually refreshing.
- Disable duplicate create/join/start/move requests while busy.
- Add copying feedback for the invite button.
- Add subscription connection/error status without dumping raw Firebase messages.
- Preserve the latest valid game state when a request fails.

Validation:

- double-clicking an action does not submit duplicate revisions
- stale-revision response leaves the UI on the latest subscription state
- no raw stack traces or implementation details appear in the interface

### 4. Expand Betting and Showdown Regression Coverage (Complete for MVP)

The suite covers fold completion, check-around through river showdown, all-in
auto-runout, two-player chip conservation, reconnect authorization, non-contiguous
turn order, short/full raise reopening, comparator direction, split pots,
odd-chip order, and a three-player main/side pot with unequal stacks.

Add focused tests for:

- heads-up button/small blind and first preflop action
- three-player first action and postflop order
- fold completion when one contender remains
- check-around on every street
- minimum call, minimum bet, minimum raise, and oversized raise
- short all-in raise that does not fully reopen betting
- full raise that does reopen betting
- all-in auto-runout through the board
- river showdown winner
- split-pot tie
- three-player side pot with one all-in player
- deterministic odd-chip assignment
- zero-stack and already-folded players skipped correctly
- conservation of chips before and after the hand

Prefer pure unit helpers where practical; retain emulator integration for Firestore
transaction behavior.

Validation:

- `npm run lint` and `npm run build` pass in `functions`
- all existing smoke tests remain green
- new assertions prove total player stacks plus pot is unchanged except at payout

### 5. Add Two-Client End-to-End Tests (Complete for Emulator Flow)

`web-app/tests/multiplayer-two-client.spec.ts` now proves the actual UI, Auth,
callable, Firestore rules, private-card, turn, fold, and completion boundary with
two isolated browser contexts. The separate hosted smoke also completes one real
two-account hand and cleans up its temporary Auth users and room.

Tasks:

- Extend Playwright with two isolated browser contexts/accounts.
- Create a test account pair or use Firebase Auth emulator accounts in CI.
- Test through the UI:
  1. host signs in and creates a room
  2. guest opens copied invite and joins
  3. both see the roster
  4. host deals
  5. each sees exactly two private cards
  6. only the current player sees enabled legal actions
  7. complete a short fold-win hand
  8. both see complete status and winner stacks
- Add assertions that guest cannot access host private-card data through the
  browser/client contract.

If Firebase Auth/Functions emulator wiring is needed, add a documented local
emulator command before changing production behavior.

Validation:

- repeatable two-context Playwright test passes
- no shared credentials or real-user data are committed

### 6. Complete One-Hand Room Lifecycle

The current room ends in `complete` and cannot deal another hand. That is allowed
for the first MVP, but the UI should handle completion deliberately.

Tasks:

- Show the winner/result clearly from the accepted action or final stacks.
- Add a reset-to-lobby or close-room action on the server if another hand is not
  part of MVP.
- If reset/redeal is implemented, require host authorization, rotate the button,
  reject active `running` state, reset contributions/board/deck/private cards, and
  preserve stack balances.
- Decide and document whether a completed room is immutable or host-resettable.

Recommended MVP decision: keep `complete` immutable and provide “Create another
room” in the UI. Multi-hand continuation is deferred.

### 7. Add Operational Guardrails

Tasks:

- Set callable `maxInstances` only after verifying quota/cost expectations.
- Add room creation rate limiting or a create-room cooldown.
- Add a maximum room age and cleanup strategy before broad release.
- Add request payload size limits and preserve current validation bounds.
- Add structured server logs without logging hole cards or deck contents.
- Confirm no Firestore indexes are required for the current document subscriptions.

These are required for broad sharing, but not required to prove the two-user MVP.

## Explicitly Deferred

Do not include these in the first multiplayer MVP unless the scope is changed:

- RiverLab bot players in multiplayer rooms
- bot trace stage 0-10 serialization into multiplayer actions
- Gemini explanations during multiplayer play
- tournament blind schedules and ICM
- multi-hand table continuation
- sitting out, seat reassignment, or player departure
- spectator mode
- reconnect grace periods and automatic timeouts
- chat
- leaderboard or matchmaking
- production cleanup jobs and anti-cheat beyond callable authentication

Keep the existing `StructuredTournamentEngine` as the source of truth for the
single-player/bot product. A later shared engine package may merge the two paths,
but the MVP should not attempt that refactor now.

## Files Future Copilot Sessions Should Preserve

Do not overwrite unrelated local work in:

- `.clinerules`
- `.cline/skills/ui-search/`
- `.cline/skills/ui-test/`
- `web-app/tests/navigation.spec.ts`
- `web-app/tests/smoke.spec.ts`
- `web-app/test-results/`

Before committing multiplayer work, stage only the explicit multiplayer files and
review `git diff --cached`.

## Recommended Execution Order

1. Deploy and verify the real callable/rules backend.
2. Add invite/reconnect behavior.
3. Improve errors and stale-revision recovery.
4. Add betting and side-pot unit regressions.
5. Add the two-client Playwright flow.
6. Decide immutable completion versus host reset; recommended MVP behavior is
   immutable completed room plus Create Another Room.
7. Run final Functions tests/build, web lint/build, emulator integration, and
   Playwright tests.
8. Commit and push only the complete multiplayer slice.
9. Then begin bot/tournament integration on a separate scoped task.

## Final Validation Gate

Do not call the multiplayer MVP complete until these commands/checks pass:

```bash
cd functions
npm run lint
npm run build
node lib/lib/multiplayer-smoke.js

cd ../web-app
npx eslint src/components/multiplayer-view.tsx \
  src/client/gameClient.ts \
  src/types/multiplayer.ts
npm run build
npx playwright test tests/navigation.spec.ts \
  tests/multiplayer.spec.ts \
  tests/multiplayer-two-client.spec.ts
```

Also run the Firestore emulator integration from the repository root:

```bash
JAVA_HOME=/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home \
  firebase emulators:exec \
  --project demo-riverlab-multiplayer \
  --only firestore \
  "node functions/lib/lib/multiplayer-emulator.js"
```

Finally, complete one real two-account hosted Firebase hand and verify the Cloud
Function logs do not expose deck or hole-card data.
