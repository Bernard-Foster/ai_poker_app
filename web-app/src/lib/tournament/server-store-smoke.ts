import assert from "node:assert/strict";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import { findTournamentPreset } from "@/lib/tournament/structures";
import { createTournament, readTournament, updateTournament } from "@/lib/tournament/server-store";
import { GET, POST } from "@/app/api/tournament/route";

async function main() {
  assert(process.env.FIRESTORE_EMULATOR_HOST, "Firestore emulator is required");
  const preset = findTournamentPreset("classic-24");
  assert(preset);
  const now = Date.now();
  const game = new StructuredTournamentEngine({ preset, templateId: "nit", seed: 42 }, now);
  game.start(now);
  await createTournament(game);
  const { tournament: restored } = await readTournament(game.id);
  assert.deepEqual(restored.snapshot(now), game.snapshot(now));

  if (game.snapshot(now).awaitingHero) {
    const results = await Promise.allSettled([0, 1].map(() =>
      updateTournament(game.id, (tournament) => tournament.act("fold", undefined, now), 0),
    ));
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  }
  const { tournament: after } = await readTournament(game.id);
  const snapshot = after.snapshot(now);
  assert(snapshot.handComplete);
  assert(after instanceof StructuredTournamentEngine);
  assert(after.history().length > 0);
  const future = now + 251_000;
  await updateTournament(game.id, (tournament) => tournament.nextHand(future));
  const { tournament: levelTwo } = await readTournament(game.id);
  assert(levelTwo.snapshot(future).level >= 2);
  assert(levelTwo instanceof StructuredTournamentEngine);
  assert(levelTwo.history().length > 0);

  const start = await POST(new Request("http://localhost/api/tournament", {
    method: "POST",
    body: JSON.stringify({
      action: "start", startingStackBb: 100, levelMinutes: 4,
      templateId: "nit", presetId: "classic-24", seed: 42,
    }),
  }));
  assert.equal(start.status, 200);
  const started = (await start.json()).tournament;
  assert.equal(started.revision, 0);
  const act = () => POST(new Request("http://localhost/api/tournament", {
    method: "POST",
    body: JSON.stringify({
      action: "act", tournamentId: started.id, pokerAction: "fold", expectedRevision: 0,
    }),
  }));
  const firstAction = await act();
  assert.equal(firstAction.status, 200);
  assert.equal((await firstAction.json()).tournament.revision, 1);
  assert.equal((await act()).status, 409);
  const history = await GET(new Request(`http://localhost/api/tournament?tournamentId=${started.id}&history=true`));
  assert.equal(history.status, 200);
  assert((await history.json()).history.length > 0);
  console.log("Firestore tournament storage smoke test passed.");
}

void main();
