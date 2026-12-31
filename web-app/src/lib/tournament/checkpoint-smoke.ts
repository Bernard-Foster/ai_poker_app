import assert from "node:assert/strict";
import { decodeTournament, encodeTournament } from "@/lib/tournament/checkpoint";
import { TournamentEngine } from "@/lib/tournament/engine";
import { findTournamentPreset } from "@/lib/tournament/structures";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";

const now = 1_700_000_000_000;
const preset = findTournamentPreset("classic-24");
assert(preset);
const headsUp = findTournamentPreset("heads-up-drill");
assert(headsUp);

for (const engine of [
  new StructuredTournamentEngine({ preset: headsUp, templateId: "nit", seed: 42 }, now),
  new TournamentEngine({ startingStackBb: 100, levelMinutes: 4, templateId: "nit", seed: 42 }, now),
]) {
  engine.start(now);
  let restored = decodeTournament(encodeTournament(engine));
  if (engine instanceof StructuredTournamentEngine) {
    assert.deepEqual(restored.snapshot(now), engine.snapshot(now));
  }
  while (engine.snapshot(now).awaitingHero) {
    const snapshot = engine.snapshot(now);
    const action = snapshot.legalActions.find((item) => item.type === "check") ??
      snapshot.legalActions.find((item) => item.type === "call") ??
      snapshot.legalActions[0];
    assert(action);
    engine.act(action.type, action.minAmount, now);
    restored.act(action.type, action.minAmount, now);
    assert.deepEqual(restored.snapshot(now), engine.snapshot(now));
    if (engine instanceof StructuredTournamentEngine && restored instanceof StructuredTournamentEngine) {
      assert.deepEqual(restored.history(), engine.history());
    }
    restored = decodeTournament(encodeTournament(restored));
    if (engine instanceof TournamentEngine) break;
  }
}

let tournament = new StructuredTournamentEngine({ preset, templateId: "nit", seed: 2026 }, now);
tournament.start(now);
let time = now;
for (let steps = 0; steps < 1000; steps += 1) {
  const before = tournament.snapshot(time);
  const checkpoint = encodeTournament(tournament);
  assert(checkpoint.byteLength < 8 * 1024 * 1024, "checkpoint exceeds storage budget");
  const restored = decodeTournament(checkpoint);
  assert(restored instanceof StructuredTournamentEngine);
  assert.deepEqual(restored.snapshot(time), before);
  assert.deepEqual(restored.history(), tournament.history());
  tournament = restored;
  if (before.status === "complete") break;
  if (before.handComplete) {
    time += 251_000;
    tournament.nextHand(time);
  } else {
    assert(before.awaitingHero);
    const action = before.legalActions.find((item) => item.type === "check") ??
      before.legalActions.find((item) => item.type === "call") ??
      before.legalActions[0];
    assert(action);
    tournament.act(action.type, action.minAmount, time);
  }
}
assert.equal(tournament.snapshot(time).status, "complete");
assert(tournament.snapshot(time).level > 2);
assert(tournament.history().length > 0);
console.log("Tournament checkpoint smoke test passed.");
