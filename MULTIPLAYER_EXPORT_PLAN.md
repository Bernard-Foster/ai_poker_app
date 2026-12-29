# Multiplayer RiverLab Hand Export Plan

## Implementation Status

Implemented and validated on 2026-12-29.

- Authoritative start/completion metadata and exact winner awards are stored.
- Showdown cards are revealed publicly only for showdown contenders.
- Every action stores its post-action board/street and exact board transitions.
- Completed room action history is loaded in stable sequence order.
- `createMultiplayerHandExport` generates the existing RiverLab history format.
- Export text is parsed back and converted through the Import History review path
  before download.
- Completed rooms expose an Export `.txt` button; legacy rooms are non-exportable.
- Firestore emulator, converter smoke, two-client Playwright download, hosted
  two-account smoke, Functions build, and Next production build pass.

## Goal

Export a completed multiplayer hand as a RiverLab `.txt` file that the existing
Import History flow can parse and reconstruct. The authoritative Firebase backend
remains responsible for hand state, actions, revealed cards, and payouts. The
browser only converts that server data into `TournamentHandHistory` and reuses the
existing `tournamentHistoryToText` formatter.

## Current Contract Gap

The existing parser and formatter expect:

- RiverLab hand and table metadata
- starting and ending stacks
- button seat and blinds
- start/completion timestamps
- hole cards
- exact ordered actions with timestamps and street transitions
- final board
- winner payouts
- optional showdowns and pot-result lines

The multiplayer backend currently has final public stacks, action records, the
final board, and each player's private hole cards. It does not yet retain enough
public export metadata for starting stacks, lifecycle timestamps, winner awards,
revealed showdown cards, and board-deal milestones.

## Implementation Plan

### 1. Extend the Authoritative Contract

Modify `functions/src/lib/multiplayer-schema.ts` and mirror public fields in
`web-app/src/types/multiplayer.ts`.

Add to `MultiplayerPublicPlayer`:

```ts
startingHandStack: number;
```

Add to `MultiplayerPublicGame`:

```ts
handStartedAt: string | null;
handCompletedAt: string | null;
handResult: {
  reason: "folded" | "showdown";
  totalPot: number;
  winners: Array<{
    uid: string;
    seat: number;
    displayName: string;
    amountWon: number;
  }>;
  revealedCards: Record<string, PublicCard[]>;
} | null;
```

The action schema should also support exact street reconstruction. Prefer adding
a server-written deal record or a `board` snapshot to the transition record, so
Flop, Turn, and River can be reconstructed without deriving them from the final
board.

### 2. Populate Export Metadata on the Server

Modify `functions/src/lib/multiplayer-game.ts`.

At hand start:

- capture `startingHandStack` before blinds are posted
- set `handStartedAt` to the authoritative UTC timestamp
- clear `handCompletedAt` and `handResult`
- persist these values in the same transaction that deals the hand

On folded completion:

- capture the pot amount before it is reset to zero
- create the authoritative winner entry with the exact awarded amount
- leave `revealedCards` empty so folded opponent cards remain private

On showdown completion:

- read private cards only for non-folded contenders
- run the existing exact showdown and side-pot allocator
- record each winner's exact awarded amount
- reveal cards only for showdown contenders
- retain `totalPot` before payout

At any completion:

- set status to `complete`
- set `handCompletedAt`
- persist `handResult`, final stacks, board, and action in one transaction

Winner awards must come from the allocator. Do not infer payouts from final stack
deltas after the fact because split and side pots require exact award data.

### 3. Add Board Milestones

Choose one server-authoritative representation and use it consistently:

- preferred: append server-written `deal` records to the action collection
- alternative: add `board: PublicCard[]` to the action record that advances a
  street

The export must preserve exact preflop, flop, turn, and river ordering. It must
not infer action placement from only the final board because that loses when each
card became visible.

### 4. Expose Ordered Action History

Add a read-only helper in `web-app/src/client/gameClient.ts` that reads
`games/{gameId}/actions` and orders records numerically by `sequence`.

Requirements:

- only actions matching the active `handNumber` are returned
- no client writes are introduced
- existing Security Rules continue to restrict reads to game members
- action ordering never depends on Firestore iteration order

### 5. Implement the Export Converter

Create `web-app/src/lib/multiplayer/export.ts`.

Inputs:

```ts
export function createMultiplayerHandExport({
  game,
  actions,
  viewerUid,
  privatePlayer,
}: ...): {
  history: TournamentHandHistory;
  text: string;
  filename: string;
};
```

Conversion rules:

- `id`: `multiplayer-${game.gameId}-${game.handNumber}`
- `tournamentId`: `multiplayer-${game.gameId}`
- `tableId`: game ID
- `handNumber`: authoritative hand number
- `level`: `1`
- `ante`: `0`
- `buttonSeat`, blinds, and final board come from the public game
- `startingStack` comes from `startingHandStack`
- `endingStack` comes from the completed public player state
- the signed-in UID is `isHero`
- the hero's cards come from the private-player projection
- opponent cards come only from `handResult.revealedCards`
- folded opponents never receive exposed cards
- actions retain actor, seat, street, type, amount, pot-before, stack values, and
  UTC `createdAt`
- deal records become `TournamentHistoryAction` entries of type `deal`
- showdown records become `showdown` actions and copy revealed cards to players
- folded completion has no showdown action
- winners and winner amounts come only from `handResult`

For the first MVP, one combined Main pot result is acceptable only if its total and
all winner awards are exact. Before broad release, persist exact pot slices when
side-pot labels must be reconstructed.

### 6. Validate the Export Before Download

The converter must:

1. call `tournamentHistoryToText(history)`
2. call `parseRiverLabHistory(text)`
3. require exactly one parsed hand and no parser errors
4. compare player count, seats, names, starting stacks, final board, actions,
   winner count, and winner amounts
5. throw a clear error if the output is incomplete

This guarantees the downloaded file can be selected through the existing Import
History flow.

### 7. Add the Completed-Room UI

Modify `web-app/src/components/multiplayer-view.tsx`.

- fetch action history only for a completed hand
- show Export `.txt` only when result, actions, and hero cards are available
- disable export while data is loading
- generate a Blob and download it as
  `riverlab-multiplayer-${handNumber}-${gameId}.txt`
- display a concise error if the room predates export metadata or round-trip
  verification fails
- keep running hands non-exportable

### 8. Backend Tests

Extend `functions/src/lib/multiplayer-emulator.ts` to assert:

- starting stacks are captured before blinds
- start/completion timestamps exist and use valid UTC values
- folded winner metadata awards the full pre-payout pot
- showdown payout metadata matches the exact allocator results
- side-pot winner awards sum to the original pot
- folded opponent cards are absent from public result data
- showdown contenders' revealed cards match their private projections
- action records retain stable sequence, hand number, actor, street, timestamp,
  pot-before, stack-before, and stack-after values
- board-deal milestones reconstruct Flop, Turn, and River exactly

### 9. Converter and E2E Tests

Create `web-app/src/lib/multiplayer/export-smoke.ts` with synthetic folded and
showdown examples.

Assert:

- RiverLab header and metadata
- exact table/blinds/button/timestamps
- hero and revealed showdown cards
- ordered action street/type/amount values
- final board
- winner amounts
- parser round trip with exactly one hand and no errors

Extend `web-app/tests/multiplayer-two-client.spec.ts` so it:

1. completes a multiplayer hand
2. clicks Export `.txt`
3. captures the browser download
4. checks the deterministic filename
5. reads the text
6. verifies RiverLab header, board/action/winner markers
7. optionally feeds it through the parser/import path

### 10. Compatibility for Existing Rooms

Existing rooms created before export metadata should remain readable but may not
be exportable. The client should show:

> This room was created before hand export support and cannot be exported.

Do not guess missing starting stacks, reveal hidden cards, or construct a
misleading history.

### 11. Deploy and Hosted Smoke

After validation:

- deploy only `functions:default`
- keep direct client writes denied
- keep privateState inaccessible
- run the hosted two-account smoke with cleanup
- complete a hand and confirm the public export metadata plus action history can
  be converted to a valid RiverLab hand
- verify Function logs never print deck or hole-card data
- deploy Hosting only after the web build and E2E download test pass

## Validation Commands

```bash
cd functions
npm run lint
npm run build
node lib/lib/multiplayer-smoke.js
```

Firestore integration:

```bash
cd ..
JAVA_HOME=/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home \
  firebase emulators:exec \
  --project demo-riverlab-multiplayer \
  --only firestore \
  "node functions/lib/lib/multiplayer-emulator.js"
```

Web converter and build:

```bash
cd web-app
npx tsx src/lib/multiplayer/export-smoke.ts
npx eslint src/lib/multiplayer/export.ts \
  src/client/gameClient.ts \
  src/components/multiplayer-view.tsx \
  src/types/multiplayer.ts
npm run build
npx playwright test tests/multiplayer-two-client.spec.ts
```

## Commit Boundary

Stage only:

- export schema/server metadata files
- web contract/client/converter/UI files
- export unit/emulator/E2E tests
- `MULTIPLAYER_EXPORT_PLAN.md`
- the related multiplayer section in `MULTIPLAYER_MVP_PLAN.md`

Explicitly exclude unrelated local work:

- `.clinerules`
- `.cline/`
- `.vscode/`
- `web-app/test-results/`
- `web-app/tests/navigation.spec.ts`
- `web-app/tests/smoke.spec.ts`

Commit with:

```bash
git commit -m "feat(multiplayer): add RiverLab hand export"
```

Push `firebase-integration-feature` to `origin` after all verification commands
pass.

## Decisions

- The server remains authoritative.
- Reuse `tournamentHistoryToText` and `parseRiverLabHistory`; do not create a
  second history format.
- Export only completed hands.
- Folded opponents' cards remain private.
- Prefer exact side-pot `potResults` in `handResult` if the allocator already has
  the boundaries; otherwise the first MVP may flatten awards into one Main pot
  only with exact total payouts.
- Do not include multi-hand continuation, bot trace export, Gemini explanations,
  or tournament-level multiplayer in this task.
