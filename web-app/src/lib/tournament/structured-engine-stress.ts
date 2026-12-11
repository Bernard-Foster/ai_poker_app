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
  const histories = engine.history();
  const illegalAllInFolds = histories.flatMap((hand) =>
    hand.actions
      .filter((action) => action.type === "fold" && action.stackBefore === 0)
      .map((action) => ({ hand: hand.id, player: action.player })),
  );
  assert.equal(
    illegalAllInFolds.length,
    0,
    `${presetId}: an all-in player folded: ${JSON.stringify(illegalAllInFolds.slice(0, 3))}`,
  );
  const invalidHands = histories.filter((hand) => {
    const names = hand.players
      .filter((player) => player.startingStack > 0)
      .map((player) => player.name);
    const duplicateNames = new Set(names).size !== names.length;
    const zeroStackWinner = hand.winners.some((winner) =>
      (hand.players.find((player) => player.seat === winner.seat)
        ?.startingStack ?? 0) <= 0,
    );
    return duplicateNames || zeroStackWinner;
  });
  assert.equal(
    invalidHands.length,
    0,
    `${presetId}: invalid player identities: ${JSON.stringify(invalidHands.slice(0, 3).map((hand) => ({
      id: hand.id,
      players: hand.players.map((player) => ({
        seat: player.seat,
        name: player.name,
        startingStack: player.startingStack,
      })),
      winners: hand.winners,
    })))}`,
  );
  console.log(JSON.stringify({
    presetId,
    completedHands,
    heroWasEliminated,
    finalLevel: final.level,
  }));
}

console.log("Structured tournament stress test passed.");
