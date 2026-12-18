# Bot Trace Run Examples

These files are deterministic completed-tournament exports with trace-v2 bot decisions.

## Runs

- `heads-up-1-seed-101.txt`: Heads-up tournament, seed 101.
- `heads-up-2-seed-202.txt`: Heads-up tournament, seed 202.
- `heads-up-3-seed-303.txt`: Heads-up tournament, seed 303.
- `six-seat-1-seed-404.txt`: Hero plus five mixed-profile bots, seed 404.
- `six-seat-2-seed-505.txt`: Hero plus five mixed-profile bots, seed 505.
- `six-seat-3-seed-606.txt`: Hero plus five mixed-profile bots, seed 606.

## Hero Policy

The export runner uses a deterministic passive Hero policy:

1. Check when legal.
2. Otherwise call when legal.
3. Otherwise fold when legal.

This isolates bot behavior and keeps run-to-run differences attributable to the tournament seed. All start, action, and completion timestamps come from the same engine clock and are serialized as UTC `Z` values; the fixed timeline begins at 2026-12-18 00:00:00 UTC for reproducible examples.

## Trace Contents

Every `BotTrace:` record is trace version 2 and contains the enforced lifecycle:

0. Raw engine snapshot.
1. Policy context.
2. Full classification derivation.
3. Base personality weights.
4. Exploit adjustment.
5. ICM adjustment.
6. Legal-action filter.
7. Weighted random selection.
8. Exact sizing.
9. Engine execution.
10. Completed-hand outcome.

The TXT files also include the normal RiverLab hand history, compact range/postflop/sizing/exploit/ICM diagnostics, and showdown results. Every hand contains one `HoleCards:` line per seat, so folded and uncontested bot hands retain exact cards just like showdown hands.

## Regenerate

From the repository root:

```sh
cd web-app
npx tsx src/scripts/export-bot-examples.ts
```
