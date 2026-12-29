import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {getApps, initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import {MultiplayerPublicGame} from "./multiplayer-schema";

const projectId = "poker-app-7584b";
const apiKey = "AIzaSyC_7FJWE7BN1APwSR7AgLzqV_oV0DqJCu8";
const region = "us-central1";
const runId = randomUUID();
const users: Array<{uid: string}> = [];
let gameId: string | null = null;

if (getApps().length === 0) initializeApp({projectId});

/**
 * Creates a temporary hosted Auth user for the multiplayer smoke.
 * @param {string} label Display label and email prefix.
 * @return {Promise<object>} Temporary UID and ID token.
 */
async function createUser(label: string) {
  const email = `riverlab-${label}-${runId}@example.test`;
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`,
    {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        email,
        password: randomUUID(),
        displayName: label,
        returnSecureToken: true,
      }),
    },
  );
  const body = await response.json() as {
    localId?: string;
    idToken?: string;
    error?: {message?: string};
  };
  if (!response.ok || !body.localId || !body.idToken) {
    throw new Error(body.error?.message ?? "Could not create test user.");
  }
  users.push({uid: body.localId});
  return {uid: body.localId, token: body.idToken};
}

/**
 * Calls a deployed multiplayer Function with a real Auth ID token.
 * @param {string} name Exported callable name.
 * @param {string} token Auth ID token.
 * @param {object} data Callable payload.
 * @return {Promise<T>} Callable result.
 */
async function callable<T>(name: string, token: string, data: object) {
  const response = await fetch(
    `https://${region}-${projectId}.cloudfunctions.net/${name}`,
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({data}),
    },
  );
  const body = await response.json() as {
    result?: T;
    error?: {message?: string};
  };
  if (!response.ok || !body.result) {
    throw new Error(body.error?.message ?? `${name} failed.`);
  }
  return body.result;
}

/**
 * Reads one hosted Firestore document with a user's ID token.
 * @param {string} path Firestore document path.
 * @param {string} token Auth ID token.
 * @return {Promise<Response>} Firestore REST response.
 */
async function readDocument(path: string, token: string) {
  return fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/` +
      `databases/(default)/documents/${path}`,
    {headers: {"Authorization": `Bearer ${token}`}},
  );
}

/** Executes and cleans up one real two-account hosted hand. */
async function run() {
  try {
    const host = await createUser("host");
    const guest = await createUser("guest");
    const created = await callable<MultiplayerPublicGame>(
      "createMultiplayerSession",
      host.token,
      {displayName: "Hosted Host", maxPlayers: 2},
    );
    gameId = created.gameId;
    const joined = await callable<MultiplayerPublicGame>(
      "joinMultiplayerSession",
      guest.token,
      {gameId, displayName: "Hosted Guest"},
    );
    assert.equal(joined.players.length, 2);

    let game = await callable<MultiplayerPublicGame>(
      "startMultiplayerSession",
      host.token,
      {gameId},
    );
    assert.equal(game.status, "running");
    assert.equal(game.players[0].startingHandStack, 10_000);
    assert(game.handStartedAt?.endsWith("Z"));
    assert.equal(game.handResult, null);
    const ownCards = await readDocument(
      `games/${gameId}/privatePlayers/${host.uid}`,
      host.token,
    );
    assert.equal(ownCards.status, 200);
    const forbiddenCards = await readDocument(
      `games/${gameId}/privatePlayers/${guest.uid}`,
      host.token,
    );
    assert.equal(forbiddenCards.status, 403);

    game = await callable<MultiplayerPublicGame>(
      "submitMultiplayerMove",
      host.token,
      {gameId, expectedRevision: game.revision, action: "call"},
    );
    assert.equal(game.street, "flop");
    game = await callable<MultiplayerPublicGame>(
      "submitMultiplayerMove",
      guest.token,
      {gameId, expectedRevision: game.revision, action: "fold"},
    );
    assert.equal(game.status, "complete");
    assert.equal(game.currentPlayerUid, null);
    assert.equal(game.pot, 0);
    assert(game.handCompletedAt?.endsWith("Z"));
    assert.equal(game.handResult?.reason, "folded");
    assert.equal(game.handResult?.winners.length, 1);
    assert.deepEqual(game.handResult?.revealedCards, {});
    const actionSnapshot = await getFirestore().collection("games").doc(gameId)
      .collection("actions").orderBy("sequence", "asc").get();
    assert.equal(actionSnapshot.docs.length, 2);
    assert.equal(actionSnapshot.docs[0].data().boardTransitions.length, 1);
    assert.equal(
      actionSnapshot.docs[0].data().boardTransitions[0].street,
      "flop",
    );
    console.log("hosted multiplayer smoke passed");
  } finally {
    if (gameId) {
      await getFirestore().recursiveDelete(
        getFirestore().collection("games").doc(gameId),
      );
    }
    await Promise.all(users.map(async (user) => {
      await getAuth().deleteUser(user.uid);
    }));
  }
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
