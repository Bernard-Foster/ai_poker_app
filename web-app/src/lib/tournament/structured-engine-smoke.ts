import assert from "node:assert/strict";
import { tournamentHistoryToText } from "@/lib/tournament/history";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import {
  findTournamentPreset,
  tournamentPresets,
} from "@/lib/tournament/structures";

for (const presetId of [
  "heads-up-drill",
  "classic-24",
  "dania-20-turbo",
  "dania-150-deep-stack",
]) {
  const preset = findTournamentPreset(presetId);
  assert(preset, `${presetId} preset is missing`);
  const engine = new StructuredTournamentEngine({
    id: `structured-${presetId}`,
    seed: 42,
    templateId: "loose-aggressive",
    preset,
  }, 1_700_000_000_000);
  engine.start(1_700_000_000_000);
  const snapshot = engine.snapshot(1_700_000_000_000);
  assert.equal(snapshot.fieldSize, preset.fieldSize);
  assert.equal(snapshot.smallBlind, preset.levels[0].smallBlind);
  assert.equal(snapshot.bigBlind, preset.levels[0].bigBlind);
  assert(snapshot.remainingPlayers <= preset.fieldSize);
  assert(snapshot.remainingPlayers > 0);
}

for (const preset of tournamentPresets) {
  const tableCount = Math.ceil(preset.fieldSize / preset.seatsPerTable);
  assert(tableCount >= 1 && tableCount <= 150);
}

const headsUpPreset = findTournamentPreset("heads-up-drill");
assert(headsUpPreset);
const historyEngine = new StructuredTournamentEngine({
  id: "history-smoke",
  seed: 7,
  templateId: "calling-station",
  preset: headsUpPreset,
}, 1_700_000_000_000);
const now = 1_700_000_000_000;
historyEngine.start(now);
let moves = 0;
while (moves < 100) {
  const snapshot = historyEngine.snapshot(now);
  if (snapshot.handComplete) break;
  if (!snapshot.awaitingHero) throw new Error("History smoke stalled.");
  const action = snapshot.legalActions.find(
    (candidate) => candidate.type === "check",
  ) ?? snapshot.legalActions.find(
    (candidate) => candidate.type === "call",
  ) ?? snapshot.legalActions[0];
  assert(action);
  historyEngine.act(action.type, action.minAmount, now);
  moves += 1;
}
const hands = historyEngine.history();
assert.equal(hands.length, 1);
assert(hands[0].actions.some((action) => action.type === "showdown"));
assert.equal(hands[0].finalBoard.length, 5);
assert.equal(hands[0].players.length, 2);
assert(hands[0].actions.every((action) => action.sequence > 0));
assert(hands[0].winners.length > 0);
assert.equal(
  hands[0].players.reduce((total, player) => total + player.startingStack, 0),
  hands[0].players.reduce((total, player) => total + (player.endingStack ?? 0), 0),
);
const exported = tournamentHistoryToText(hands[0]);
assert(exported.includes("*** SHOWDOWN ***"));
assert(exported.includes("*** FLOP"));
assert(exported.includes("*** TURN"));
assert(exported.includes("*** RIVER"));

console.log("Structured tournament smoke test passed.");
