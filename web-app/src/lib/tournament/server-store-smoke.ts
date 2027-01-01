import assert from "node:assert/strict";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import { findTournamentPreset } from "@/lib/tournament/structures";
import { createTournament, readTournament, updateTournament } from "@/lib/tournament/server-store";
import { GET, POST } from "@/app/api/tournament/route";

async function main() {
  assert(process.env.FIRESTORE_EMULATOR_HOST, "Firestore emulator is required");
  assert(process.env.FIREBASE_AUTH_EMULATOR_HOST, "Auth emulator is required");
  async function signUp(email: string) {
    const response = await fetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "example-password", returnSecureToken: true }),
      },
    );
    assert(response.ok);
    return await response.json() as { localId: string; idToken: string };
  }
  const owner = await signUp("owner@example.test");
  const other = await signUp("other@example.test");
  const headers = { Authorization: `Bearer ${owner.idToken}` };
  const preset = findTournamentPreset("classic-24");
  assert(preset);
  const now = Date.now();
  const game = new StructuredTournamentEngine({ preset, templateId: "nit", seed: 42 }, now);
  game.start(now);
  await createTournament(game, owner.localId);
  const { tournament: restored } = await readTournament(game.id, owner.localId);
  assert.deepEqual(restored.snapshot(now), game.snapshot(now));
  await assert.rejects(readTournament(game.id, other.localId));
  await assert.rejects(updateTournament(game.id, other.localId, () => null));

  if (game.snapshot(now).awaitingHero) {
    const results = await Promise.allSettled([0, 1].map(() =>
      updateTournament(game.id, owner.localId, (tournament) => tournament.act("fold", undefined, now), 0),
    ));
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  }
  const { tournament: after } = await readTournament(game.id, owner.localId);
  const snapshot = after.snapshot(now);
  assert(snapshot.handComplete);
  assert(after instanceof StructuredTournamentEngine);
  assert(after.history().length > 0);
  const future = now + 251_000;
  await updateTournament(game.id, owner.localId, (tournament) => tournament.nextHand(future));
  const { tournament: levelTwo } = await readTournament(game.id, owner.localId);
  assert(levelTwo.snapshot(future).level >= 2);
  assert(levelTwo instanceof StructuredTournamentEngine);
  assert(levelTwo.history().length > 0);

  const start = await POST(new Request("http://localhost/api/tournament", {
    method: "POST",
    headers,
    body: JSON.stringify({
      action: "start", startingStackBb: 100, levelMinutes: 4,
      templateId: "nit", presetId: "classic-24", seed: 42,
    }),
  }));
  assert.equal(start.status, 200);
  const started = (await start.json()).tournament;
  assert.equal(started.revision, 0);
  const unauthenticated = await GET(new Request(`http://localhost/api/tournament?tournamentId=${started.id}`));
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.headers.get("cache-control"), "private, no-store");
  const denied = await GET(new Request(`http://localhost/api/tournament?tournamentId=${started.id}`, {
    headers: { Authorization: `Bearer ${other.idToken}` },
  }));
  assert.equal(denied.status, 404);
  assert.equal(denied.headers.get("cache-control"), "private, no-store");
  const owned = await GET(new Request(`http://localhost/api/tournament?tournamentId=${started.id}`, { headers }));
  assert.equal(owned.status, 200);
  assert.equal(owned.headers.get("cache-control"), "private, no-store");
  const act = () => POST(new Request("http://localhost/api/tournament", {
    method: "POST",
    headers,
    body: JSON.stringify({
      action: "act", tournamentId: started.id, pokerAction: "fold", expectedRevision: 0,
    }),
  }));
  const firstAction = await act();
  assert.equal(firstAction.status, 200);
  assert.equal((await firstAction.json()).tournament.revision, 1);
  assert.equal((await act()).status, 409);
  const history = await GET(new Request(`http://localhost/api/tournament?tournamentId=${started.id}&history=true`, { headers }));
  assert.equal(history.status, 200);
  assert((await history.json()).history.length > 0);
  console.log("Firestore tournament storage smoke test passed.");
}

void main();
