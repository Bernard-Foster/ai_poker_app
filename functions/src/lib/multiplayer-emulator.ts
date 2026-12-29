import assert from "node:assert/strict";
import {initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {HttpsError} from "firebase-functions/v2/https";
import {
  createMultiplayerGame,
  getMultiplayerGame,
  joinMultiplayerGame,
  startMultiplayerGame,
  submitMultiplayerMove,
} from "./multiplayer-game";
import {
  MultiplayerInternalState,
  MultiplayerPrivatePlayer,
} from "./multiplayer-schema";

const projectId = "demo-riverlab-multiplayer";
initializeApp({projectId});
const firestore = getFirestore();

/** Exercises the authoritative create, deal, move, and completion path. */
async function run() {
  const waiting = await createMultiplayerGame(firestore, "host", {
    displayName: "Host",
    maxPlayers: 2,
    startingStack: 1_000,
    smallBlind: 50,
    bigBlind: 100,
  });
  const gameId = waiting.gameId;
  assert.equal(waiting.status, "waiting");
  const joined = await joinMultiplayerGame(firestore, "guest", {
    gameId,
    displayName: "Guest",
  });
  assert.equal(joined.players.length, 2);
  const restored = await getMultiplayerGame(firestore, "guest", {gameId});
  assert.equal(restored.gameId, gameId);
  await assert.rejects(
    getMultiplayerGame(firestore, "outsider", {gameId}),
    (error: unknown) =>
      error instanceof HttpsError && error.code === "permission-denied",
  );

  const running = await startMultiplayerGame(firestore, "host", {gameId});
  assert.equal(running.status, "running");
  assert.equal(running.pot, 150);
  assert.equal(running.currentPlayerUid, "host");
  const host = running.players.find((player) => player.uid === "host");
  assert.equal(host?.stack, 950);

  const hostPrivate = await readPrivate("host");
  const guestPrivate = await readPrivate("guest");
  assert.equal(hostPrivate.holeCards.length, 2);
  assert.equal(guestPrivate.holeCards.length, 2);
  const internal = (await firestore.collection("games").doc(gameId)
    .collection("privateState").doc("state").get())
    .data() as MultiplayerInternalState;
  assert.equal(internal.remainingDeck.length, 48);

  const onFlop = await submitMultiplayerMove(firestore, "host", {
    gameId,
    expectedRevision: running.revision,
    action: "call",
    amount: 50,
  });
  const flop = await submitMultiplayerMove(firestore, "guest", {
    gameId,
    expectedRevision: onFlop.revision,
    action: "check",
  });
  assert.equal(flop.street, "flop");
  assert.equal(flop.board.length, 3);
  assert.equal(flop.currentPlayerUid, "guest");

  await assert.rejects(
    submitMultiplayerMove(firestore, "host", {
      gameId,
      expectedRevision: running.revision,
      action: "check",
    }),
    (error: unknown) => error instanceof HttpsError && error.code === "aborted",
  );

  const complete = await submitMultiplayerMove(firestore, "guest", {
    gameId,
    expectedRevision: flop.revision,
    action: "fold",
  });
  assert.equal(complete.status, "complete");
  assert.equal(complete.currentPlayerUid, null);
  assert.equal(complete.pot, 0);

  assert.equal(await restStatus(`games/${gameId}`, "host"), 200);
  assert.equal(
    await restStatus(`games/${gameId}/privatePlayers/host`, "host"),
    200,
  );
  assert.equal(await restStatus(`games/${gameId}`, "outsider"), 403);
  assert.equal(
    await restStatus(`games/${gameId}/privateState/state`, "host"),
    403,
  );
  assert.equal(await restStatus(`games/${gameId}`, "host", "PATCH"), 403);
  console.log("multiplayer emulator integration passed");

  /**
   * Reads one player's server-written private projection.
   * @param {string} uid Player identity to read.
   * @return {Promise<MultiplayerPrivatePlayer>} Private player projection.
   */
  async function readPrivate(uid: string) {
    return (await firestore.collection("games").doc(gameId)
      .collection("privatePlayers").doc(uid).get())
      .data() as MultiplayerPrivatePlayer;
  }

  /**
   * Runs a Firestore REST operation with an emulator-authenticated UID.
   * @param {string} path Firestore document path.
   * @param {string} uid Emulated Firebase identity.
   * @param {string} method HTTP method to apply.
   * @return {Promise<number>} Firestore response status.
   */
  async function restStatus(
    path: string,
    uid: string,
    method: "GET" | "PATCH" = "GET",
  ) {
    const base = `http://localhost:8080/v1/projects/${projectId}/` +
      `databases/(default)/documents/${path}`;
    const response = await fetch(base, {
      method,
      headers: {
        "Authorization": `Bearer ${emulatorToken(uid)}`,
        "Content-Type": "application/json",
      },
      body: method === "PATCH" ? JSON.stringify({fields: {}}) : undefined,
    });
    return response.status;
  }
}

/**
 * Builds an unsigned token accepted only by the local emulator.
 * @param {string} uid Emulated Firebase identity.
 * @return {string} Unsigned emulator JWT.
 */
function emulatorToken(uid: string) {
  const header = Buffer.from(JSON.stringify({alg: "none", typ: "JWT"}))
    .toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: uid,
    user_id: uid,
    iat: 0,
    exp: 4_102_444_800,
    firebase: {sign_in_provider: "custom"},
  })).toString("base64url");
  return `${header}.${payload}.`;
}

void run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
