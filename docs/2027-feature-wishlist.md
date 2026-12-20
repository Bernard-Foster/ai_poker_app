# 2027 Feature Wishlist

Two focus areas for 2027. Status: planning, no implementation yet.

## 1. Multiplayer tournaments (community)

Human-only and mixed human/bot tournaments, staying on Firebase for v1.

**Architecture**
- Server-authoritative engine in Cloud Functions (`functions-poker`): dealing, action validation, state advancement. Clients never see other players' hole cards.
- Firestore realtime state: a public table doc (board, pot, turn) plus a private per-player subcollection for hole cards, protected by security rules.
- Turn timers via Cloud Tasks (auto-fold / sit-out on timeout).
- Tournament state machine: registration, blind schedule, seating, table balancing, bust-out ordering.
- Bots are seats driven by a Function reusing existing bot intelligence. Tournament setting: `humansOnly | mixed` with a bot fill count; bots clearly labeled (or optionally hidden in a blind-play variant).
- If concurrency outgrows Firestore, move the game loop to Cloud Run with WebSockets. Keep the engine portable.

**Community features, in order**
1. Auth, profiles, friends list / invite codes.
2. Private tournaments via link, then public scheduled tournaments.
3. Leaderboards, ELO/points, hand history (builds on bot history storage).
4. Chat and emotes (needs moderation, so last).

**Open questions**
- Play chips only, or real money (real money adds major legal/compliance work)?
- Expected concurrency?
- Must the Flutter and web apps join the same tables?

## 2. Simple AR capabilities

AR is a view layer over the same shared table state.

**Scope, easiest first**
1. Table projection: virtual poker table on a real surface (plane detection).
2. Card-reveal moments: AR flop, big-pot chip stacks, winner celebration.
3. Physical-card scanning for live-game coaching (separate computer-vision problem, deferred).

**Platform**
- Flutter-first via ARKit/ARCore. WebXR is Android-Chrome-only in practice, so treat it as a stretch.
- The Next.js app remains the 2D client. AR and 2D players share one table.
- Keep the rendering layer separate from the engine from the start.

**Risks:** device fragmentation, 3D asset work (cards, chips, table), battery use.

## Suggested sequencing

- H1: engine and tournaments.
- H2: AR table view as a client on top. AR can prototype in parallel.
