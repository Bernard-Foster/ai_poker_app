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
  assert.equal(host?.startingHandStack, 1_000);
  assert(running.handStartedAt?.endsWith("Z"));
  assert.equal(running.handCompletedAt, null);
  assert.equal(running.handResult, null);

  const hostPrivate = await readPrivate("host");
  const guestPrivate = await readPrivate("guest");
  assert.equal(hostPrivate.holeCards.length, 2);
  assert.equal(guestPrivate.holeCards.length, 2);
  const internal = (await firestore.collection("games").doc(gameId)
    .collection("privateState").doc("state").get())
    .data() as MultiplayerInternalState;
  assert.equal(internal.remainingDeck.length, 48);

  const flop = await submitMultiplayerMove(firestore, "host", {
    gameId,
    expectedRevision: running.revision,
    action: "call",
    amount: 50,
  });
  assert.equal(flop.street, "flop");
  assert.equal(flop.board.length, 3);
  assert.equal(flop.lastAction?.boardAfter.length, 3);
  assert.equal(flop.lastAction?.boardTransitions.length, 1);
  assert.equal(flop.lastAction?.boardTransitions[0].street, "flop");
  assert.equal(flop.lastAction?.boardTransitions[0].board.length, 3);
  assert.equal(flop.lastAction?.streetAfter, "flop");
  assert.equal(flop.currentPlayerUid, "guest");
  const afterGuestCheck = await submitMultiplayerMove(firestore, "guest", {
    gameId,
    expectedRevision: flop.revision,
    action: "check",
  });
  assert.equal(afterGuestCheck.currentPlayerUid, "host");

  await assert.rejects(
    submitMultiplayerMove(firestore, "host", {
      gameId,
      expectedRevision: running.revision,
      action: "check",
    }),
    (error: unknown) => error instanceof HttpsError && error.code === "aborted",
  );

  const complete = await submitMultiplayerMove(firestore, "host", {
    gameId,
    expectedRevision: afterGuestCheck.revision,
    action: "fold",
  });
  assert.equal(complete.status, "complete");
  assert.equal(complete.currentPlayerUid, null);
  assert.equal(complete.pot, 0);
  assert(complete.handCompletedAt?.endsWith("Z"));
  assert.equal(complete.handResult?.reason, "folded");
  assert.equal(complete.handResult?.totalPot, 200);
  assert.equal(complete.handResult?.winners[0].uid, "guest");
  assert.equal(complete.handResult?.winners[0].amountWon, 200);
  assert.deepEqual(complete.handResult?.revealedCards, {});

  const showdownWaiting = await createMultiplayerGame(firestore, "show-host", {
    displayName: "Showdown Host",
    maxPlayers: 2,
    startingStack: 1_000,
    smallBlind: 50,
    bigBlind: 100,
  });
  const showdownGameId = showdownWaiting.gameId;
  await joinMultiplayerGame(firestore, "show-guest", {
    gameId: showdownGameId,
    displayName: "Showdown Guest",
  });
  let showdown = await startMultiplayerGame(firestore, "show-host", {
    gameId: showdownGameId,
  });
  showdown = await submitMultiplayerMove(firestore, "show-host", {
    gameId: showdownGameId,
    expectedRevision: showdown.revision,
    action: "call",
  });
  assert.equal(showdown.street, "flop");
  for (const expectedStreet of ["turn", "river", "complete"] as const) {
    showdown = await submitMultiplayerMove(firestore, "show-guest", {
      gameId: showdownGameId,
      expectedRevision: showdown.revision,
      action: "check",
    });
    showdown = await submitMultiplayerMove(firestore, "show-host", {
      gameId: showdownGameId,
      expectedRevision: showdown.revision,
      action: "check",
    });
    assert.equal(showdown.street, expectedStreet);
  }
  assert.equal(showdown.status, "complete");
  assert.equal(showdown.board.length, 5);
  assert.equal(showdown.pot, 0);
  assert.equal(showdown.handResult?.reason, "showdown");
  assert.equal(showdown.handResult?.totalPot, 200);
  assert.equal(
    showdown.handResult?.winners.reduce(
      (total, winner) => total + winner.amountWon,
      0,
    ),
    200,
  );
  assert.equal(
    Object.keys(showdown.handResult?.revealedCards ?? {}).length,
    2,
  );
  assert.equal(
    showdown.players.reduce((total, player) => total + player.stack, 0),
    2_000,
  );

  const allInWaiting = await createMultiplayerGame(firestore, "allin-host", {
    displayName: "All-in Host",
    maxPlayers: 2,
    startingStack: 1_000,
    smallBlind: 50,
    bigBlind: 100,
  });
  const allInGameId = allInWaiting.gameId;
  await joinMultiplayerGame(firestore, "allin-guest", {
    gameId: allInGameId,
    displayName: "All-in Guest",
  });
  let allIn = await startMultiplayerGame(firestore, "allin-host", {
    gameId: allInGameId,
  });
  allIn = await submitMultiplayerMove(firestore, "allin-host", {
    gameId: allInGameId,
    expectedRevision: allIn.revision,
    action: "raise",
    amount: 950,
  });
  allIn = await submitMultiplayerMove(firestore, "allin-guest", {
    gameId: allInGameId,
    expectedRevision: allIn.revision,
    action: "call",
  });
  assert.equal(allIn.status, "complete");
  assert.equal(allIn.street, "complete");
  assert.equal(allIn.board.length, 5);
  assert.equal(allIn.currentPlayerUid, null);
  assert.equal(allIn.legalActions.length, 0);
  assert.equal(allIn.pot, 0);
  assert.equal(
    allIn.players.reduce((total, player) => total + player.stack, 0),
    2_000,
  );

  for (const raiseCase of [
    {short: true, stack: 150, amount: 150, canRaise: false},
    {short: false, stack: 200, amount: 200, canRaise: true},
  ]) {
    const prefix = raiseCase.short ? "short-raise" : "full-raise";
    const waiting = await createMultiplayerGame(
      firestore,
      `${prefix}-button`,
      {
        displayName: "Button",
        maxPlayers: 3,
        startingStack: 1_000,
        smallBlind: 50,
        bigBlind: 100,
      },
    );
    const raiseGameId = waiting.gameId;
    await joinMultiplayerGame(firestore, `${prefix}-small`, {
      gameId: raiseGameId,
      displayName: "Small Blind",
    });
    await joinMultiplayerGame(firestore, `${prefix}-big`, {
      gameId: raiseGameId,
      displayName: "Big Blind",
    });
    const raiseRef = firestore.collection("games").doc(raiseGameId);
    const raiseSnapshot = await raiseRef.get();
    const raiseData = raiseSnapshot.data();
    if (!raiseData) throw new Error("Raise test game is missing.");
    await raiseRef.update({
      players: raiseData.players.map((player: {
        uid: string;
        stack: number;
      }) => ({
        ...player,
        stack: player.uid === `${prefix}-button` ?
          raiseCase.stack : player.stack,
      })),
    });
    let raiseState = await startMultiplayerGame(
      firestore,
      `${prefix}-button`,
      {gameId: raiseGameId},
    );
    assert.equal(raiseState.currentPlayerUid, `${prefix}-button`);
    raiseState = await submitMultiplayerMove(firestore, `${prefix}-button`, {
      gameId: raiseGameId,
      expectedRevision: raiseState.revision,
      action: "raise",
      amount: raiseCase.amount,
    });
    assert.equal(raiseState.currentPlayerUid, `${prefix}-small`);
    raiseState = await submitMultiplayerMove(firestore, `${prefix}-small`, {
      gameId: raiseGameId,
      expectedRevision: raiseState.revision,
      action: "call",
    });
    assert.equal(raiseState.currentPlayerUid, `${prefix}-big`);
    const reopenRaise = raiseState.legalActions.find((action) =>
      action.type === "raise",
    );
    assert.equal(!!reopenRaise, raiseCase.canRaise);
  }

  const sidePotWaiting = await createMultiplayerGame(firestore, "side-short", {
    displayName: "Side Short",
    maxPlayers: 3,
    startingStack: 300,
    smallBlind: 50,
    bigBlind: 100,
  });
  const sidePotGameId = sidePotWaiting.gameId;
  await joinMultiplayerGame(firestore, "side-one", {
    gameId: sidePotGameId,
    displayName: "Side One",
  });
  await joinMultiplayerGame(firestore, "side-two", {
    gameId: sidePotGameId,
    displayName: "Side Two",
  });
  const sidePotRef = firestore.collection("games").doc(sidePotGameId);
  const sidePotSnapshot = await sidePotRef.get();
  const sidePotData = sidePotSnapshot.data();
  if (!sidePotData) throw new Error("Side-pot game is missing.");
  await sidePotRef.update({
    players: sidePotData.players.map((player: {
      uid: string;
      stack: number;
    }) => ({
      ...player,
      stack: player.uid === "side-short" ? 300 : 1_000,
    })),
  });
  let sidePot = await startMultiplayerGame(firestore, "side-short", {
    gameId: sidePotGameId,
  });
  sidePot = await submitMultiplayerMove(firestore, "side-short", {
    gameId: sidePotGameId,
    expectedRevision: sidePot.revision,
    action: "raise",
    amount: 300,
  });
  sidePot = await submitMultiplayerMove(firestore, "side-one", {
    gameId: sidePotGameId,
    expectedRevision: sidePot.revision,
    action: "call",
  });
  sidePot = await submitMultiplayerMove(firestore, "side-two", {
    gameId: sidePotGameId,
    expectedRevision: sidePot.revision,
    action: "call",
  });
  assert.equal(sidePot.street, "flop");
  sidePot = await submitMultiplayerMove(firestore, "side-one", {
    gameId: sidePotGameId,
    expectedRevision: sidePot.revision,
    action: "bet",
    amount: 700,
  });
  sidePot = await submitMultiplayerMove(firestore, "side-two", {
    gameId: sidePotGameId,
    expectedRevision: sidePot.revision,
    action: "call",
  });
  assert.equal(sidePot.status, "complete", JSON.stringify({
    street: sidePot.street,
    pot: sidePot.pot,
    currentPlayerUid: sidePot.currentPlayerUid,
    players: sidePot.players,
  }));
  assert.equal(sidePot.street, "complete");
  assert.equal(sidePot.board.length, 5);
  assert.equal(sidePot.pot, 0);
  assert.equal(
    sidePot.players.reduce((total, player) => total + player.stack, 0),
    2_300,
  );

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
