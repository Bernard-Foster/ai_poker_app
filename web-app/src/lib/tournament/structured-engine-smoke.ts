import assert from "node:assert/strict";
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

console.log("Structured tournament smoke test passed.");
