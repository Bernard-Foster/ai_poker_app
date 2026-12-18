import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import { tournamentHistoryToText } from "@/lib/tournament/history";
import {
  findTournamentPreset,
  type TournamentPreset,
} from "@/lib/tournament/structures";

const outputDirectory = resolve(process.cwd(), "..", "examples", "bot-trace-runs");
const startTime = Date.UTC(2026, 11, 18, 0, 0, 0);
const headsUp = findTournamentPreset("heads-up-drill");
const classic = findTournamentPreset("classic-24");
assert(headsUp);
assert(classic);

const sixHanded: TournamentPreset = {
  ...classic,
  id: "six-seat-bot-example",
  name: "Six-Seat Bot Example",
  description: "Hero plus five mixed-profile bots for trace export.",
  fieldSize: 6,
  seatsPerTable: 6,
  levels: classic.levels.map((level) => ({ ...level })),
  botMix: classic.botMix.map((entry) => ({ ...entry })),
};

function heroAction(engine: StructuredTournamentEngine, now: number) {
  const snapshot = engine.snapshot(now);
  if (!snapshot.awaitingHero) return false;
  const action = snapshot.legalActions.find((candidate) => candidate.type === "check") ??
    snapshot.legalActions.find((candidate) => candidate.type === "call") ??
    snapshot.legalActions.find((candidate) => candidate.type === "fold") ??
    snapshot.legalActions[0];
  assert(action, "Hero action missing");
  engine.act(action.type, action.minAmount, now);
  return true;
}

function runTournament(preset: TournamentPreset, seed: number, label: string) {
  const engine = new StructuredTournamentEngine({
    id: `${preset.id}-${seed}`,
    seed,
    templateId: "loose-aggressive",
    preset,
  }, startTime);
  let now = startTime;
  engine.start(now);
  let completedHands = 0;
  let safety = 0;

  while (safety < 100_000) {
    safety += 1;
    const snapshot = engine.snapshot(now);
    if (snapshot.status === "complete") break;
    if (snapshot.handComplete) {
      completedHands += 1;
      now += 251_000;
      engine.nextHand(now);
      continue;
    }
    if (heroAction(engine, now)) continue;
    throw new Error(`${label}: tournament stalled at hand ${snapshot.handNumber}`);
  }

  assert(engine.snapshot(now).status === "complete", `${label}: tournament did not complete`);
  const history = engine.history();
  completedHands = history.length;
  history.forEach((hand) => {
    hand.actions.filter((action) => action.botTrace).forEach((action) => {
      assert.equal(action.botTrace?.traceVersion, 2);
      assert.equal(action.botTrace?.stages.length, 11);
    });
  });
  return { history, completedHands };
}

async function main() {
  await mkdir(outputDirectory, { recursive: true });
  const runs = [
    ...[101, 202, 303].map((seed, index) => ({
      label: `heads-up-${index + 1}`,
      preset: headsUp!,
      seed,
    })),
    ...[404, 505, 606].map((seed, index) => ({
      label: `six-seat-${index + 1}`,
      preset: sixHanded,
      seed,
    })),
  ];

  for (const run of runs) {
    const result = runTournament(run.preset, run.seed, run.label);
    const text = result.history.map(tournamentHistoryToText).join("\n\n");
    const filePath = resolve(outputDirectory, `${run.label}-seed-${run.seed}.txt`);
    await writeFile(filePath, text, "utf8");
    console.log(JSON.stringify({
      file: filePath,
      seed: run.seed,
      hands: result.completedHands,
      bytes: Buffer.byteLength(text),
      completeTraceActions: result.history.reduce(
        (total, hand) => total + hand.actions.filter((action) => action.botTrace?.traceVersion === 2).length,
        0,
      ),
    }));
  }
}

void main();
