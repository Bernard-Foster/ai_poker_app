import assert from "node:assert/strict";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import { findTournamentPreset } from "@/lib/tournament/structures";

for (const presetId of ["heads-up-drill", "classic-24", "dania-20-turbo"]) {
  const preset = findTournamentPreset(presetId);
  assert(preset, `${presetId} preset is missing`);
  const engine = new StructuredTournamentEngine({
    id: `structured-stress-${presetId}`,
    seed: 2026,
    templateId: "loose-aggressive",
    preset,
  }, 1_700_000_000_000);
  let now = 1_700_000_000_000;
  engine.start(now);
  const expectedStartingChips = preset.fieldSize * preset.startingChips;
  let previousChips = expectedStartingChips;
  let completedHands = 0;
  let heroWasEliminated = false;

  while (completedHands < 1_500) {
    const snapshot = engine.snapshot(now);
    assert(snapshot.chipsInPlay >= previousChips, `${presetId}: chips were lost`);
    assert.equal(snapshot.chipsInPlay % preset.startingChips, 0);
    previousChips = snapshot.chipsInPlay;
    heroWasEliminated ||= snapshot.heroSeat < 0;
    if (snapshot.status === "complete") break;
    if (snapshot.handComplete) {
      completedHands += 1;
      now += 251_000;
      engine.nextHand(now);
      continue;
    }
    if (snapshot.awaitingHero) {
      const action = snapshot.legalActions.find(
        (candidate) => candidate.type === "check",
      ) ?? snapshot.legalActions.find(
        (candidate) => candidate.type === "call",
      ) ?? snapshot.legalActions.find(
        (candidate) => candidate.type === "fold",
      ) ?? snapshot.legalActions[0];
      assert(action, `${presetId}: hero action missing`);
      engine.act(action.type, action.minAmount, now);
      continue;
    }
    throw new Error(`${presetId}: engine stalled`);
  }

  const final = engine.snapshot(now);
  assert.equal(final.status, "complete", `${presetId}: did not complete`);
  assert.equal(final.remainingPlayers, 1);
  assert(final.chipsInPlay >= expectedStartingChips);
  console.log(JSON.stringify({
    presetId,
    completedHands,
    heroWasEliminated,
    finalLevel: final.level,
  }));
}

console.log("Structured tournament stress test passed.");
