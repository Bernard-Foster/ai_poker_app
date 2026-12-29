/* eslint-disable valid-jsdoc */
import {randomInt} from "node:crypto";
import {FieldValue, Firestore} from "firebase-admin/firestore";
import {HttpsError} from "firebase-functions/v2/https";
import PokerCard, {CardRank, CardSuit} from "poker-ts/dist/lib/card";
import PokerHand from "poker-ts/dist/lib/hand";
import {nextActivePlayer} from "./game-logic";
import {
  CreateGameRequest,
  JoinGameRequest,
  MULTIPLAYER_SCHEMA_VERSION,
  MultiplayerActionRecord,
  MultiplayerInternalState,
  MultiplayerLegalAction,
  MultiplayerPublicGame,
  MultiplayerPublicPlayer,
  PublicCard,
  StartGameRequest,
  SubmitMoveRequest,
} from "./multiplayer-schema";

const ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"];
const suits = ["c", "d", "h", "s"];
const rankKeys: Record<string, keyof typeof CardRank> = {
  "2": "_2", "3": "_3", "4": "_4", "5": "_5", "6": "_6",
  "7": "_7", "8": "_8", "9": "_9", "T": "T", "J": "J", "Q": "Q",
  "K": "K", "A": "A",
};
const suitKeys: Record<string, keyof typeof CardSuit> = {
  c: "CLUBS", d: "DIAMONDS", h: "HEARTS", s: "SPADES",
};

/** @return {string} UTC timestamp for public projections. */
function isoNow() {
  return new Date().toISOString();
}

/** Creates a standard shuffled 52-card deck. */
function createDeck() {
  const deck: PublicCard[] = ranks.flatMap((rank) =>
    suits.map((suit) => ({rank, suit})),
  );
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]];
  }
  return deck;
}

/** @return {MultiplayerPublicPlayer} A new public player record. */
function publicPlayer(
  uid: string,
  displayName: string,
  seat: number,
  stack: number,
): MultiplayerPublicPlayer {
  return {
    uid,
    displayName,
    seat,
    stack,
    startingHandStack: stack,
    streetContribution: 0,
    handContribution: 0,
    folded: false,
    allIn: false,
  };
}

/** Builds legal actions for the next authoritative player. */
function legalActionsFor(
  game: MultiplayerPublicGame,
  player: MultiplayerPublicPlayer,
  actedPlayerUids: string[] = [],
): MultiplayerLegalAction[] {
  if (game.status !== "running" || player.folded || player.allIn) return [];
  const maximumContribution = Math.max(
    0,
    ...game.players.map((candidate) => candidate.streetContribution),
  );
  const amountToCall = Math.max(
    0,
    maximumContribution - player.streetContribution,
  );
  if (amountToCall === 0) {
    return [
      {type: "fold"},
      {type: "check"},
      {
        type: "bet",
        minAmount: Math.min(game.minimumRaise, player.stack),
        maxAmount: player.stack,
      },
    ];
  }
  const callAmount = Math.min(amountToCall, player.stack);
  const actions: MultiplayerLegalAction[] = [
    {type: "fold"},
    {type: "call", minAmount: callAmount, maxAmount: callAmount},
  ];
  const shortRaiseCompletedAction = actedPlayerUids.includes(player.uid) &&
    amountToCall < game.minimumRaise;
  if (player.stack > callAmount && !shortRaiseCompletedAction) {
    actions.push({
      type: "raise",
      minAmount: Math.min(
        player.stack,
        callAmount + game.minimumRaise,
      ),
      maxAmount: player.stack,
    });
  }
  return actions;
}

/** Advances one Hold'em street. */
function nextStreet(street: MultiplayerPublicGame["street"]) {
  if (street === "preflop") return "flop" as const;
  if (street === "flop") return "turn" as const;
  if (street === "turn") return "river" as const;
  return "complete" as const;
}

export type RankedHand = {
  uid: string;
  hand: PokerHand;
};

/** Evaluates a seven-card Hold'em showdown hand. */
function evaluateCards(holeCards: PublicCard[], board: PublicCard[]) {
  return PokerHand.of([...holeCards, ...board].map((card) =>
    new PokerCard(
      CardRank[rankKeys[card.rank]],
      CardSuit[suitKeys[card.suit]],
    ),
  ));
}

/** Returns every tied best hand eligible for a side pot. */
function showdownWinners(ranked: RankedHand[], eligibleUids: Set<string>) {
  let winners: RankedHand[] = [];
  ranked.filter((entry) => eligibleUids.has(entry.uid)).forEach((candidate) => {
    if (winners.length === 0) {
      winners = [candidate];
      return;
    }
    const comparison = PokerHand.compare(candidate.hand, winners[0].hand);
    if (comparison < 0) winners = [candidate];
    else if (comparison === 0) winners.push(candidate);
  });
  return winners;
}

/** Distributes main and side pots, starting odd chips left of the button. */
export function awardShowdownPots(
  players: MultiplayerPublicPlayer[],
  ranked: RankedHand[],
  buttonSeat: number,
) {
  const awards = new Map(players.map((player) => [player.uid, 0]));
  const levels = [...new Set(players.map((player) => player.handContribution))]
    .filter((level) => level > 0)
    .sort((left, right) => left - right);
  let previousLevel = 0;
  levels.forEach((level) => {
    const contributors = players.filter((player) =>
      player.handContribution >= level,
    );
    const potAmount = (level - previousLevel) * contributors.length;
    const eligibleUids = new Set(contributors
      .filter((player) => !player.folded)
      .map((player) => player.uid));
    const winners = showdownWinners(ranked, eligibleUids)
      .sort((left, right) => {
        const leftSeat = players.find((player) =>
          player.uid === left.uid,
        )?.seat ?? 0;
        const rightSeat = players.find((player) =>
          player.uid === right.uid,
        )?.seat ?? 0;
        const seatDistance = (seat: number) =>
          (seat - buttonSeat - 1 + players.length) % players.length;
        return seatDistance(leftSeat) - seatDistance(rightSeat);
      });
    if (winners.length === 0) {
      throw new HttpsError("internal", "Side pot has no eligible winner.");
    }
    const share = Math.floor(potAmount / winners.length);
    const remainder = potAmount % winners.length;
    winners.forEach((winner, index) => {
      awards.set(
        winner.uid,
        (awards.get(winner.uid) ?? 0) + share + (index < remainder ? 1 : 0),
      );
    });
    previousLevel = level;
  });
  return players.map((player) => ({
    ...player,
    stack: player.stack + (awards.get(player.uid) ?? 0),
  }));
}

/** Creates the public session and the host's private card document. */
export async function createMultiplayerGame(
  firestore: Firestore,
  uid: string,
  request: CreateGameRequest,
) {
  const gameRef = firestore.collection("games").doc();
  const now = isoNow();
  const startingStack = request.startingStack ?? 10_000;
  const player = publicPlayer(
    uid,
    request.displayName.trim(),
    0,
    startingStack,
  );
  const game: MultiplayerPublicGame = {
    schemaVersion: MULTIPLAYER_SCHEMA_VERSION,
    gameId: gameRef.id,
    hostUid: uid,
    status: "waiting",
    revision: 0,
    playerUids: [uid],
    maxPlayers: request.maxPlayers ?? 6,
    handNumber: 0,
    smallBlind: request.smallBlind ?? 50,
    bigBlind: request.bigBlind ?? 100,
    minimumRaise: request.bigBlind ?? 100,
    street: "waiting",
    board: [],
    pot: 0,
    buttonSeat: null,
    currentPlayerUid: null,
    legalActions: [],
    players: [player],
    lastAction: null,
    handStartedAt: null,
    handCompletedAt: null,
    handResult: null,
    createdAt: now,
    updatedAt: now,
  };
  await firestore.runTransaction(async (transaction) => {
    transaction.create(gameRef, {
      ...game,
      serverCreatedAt: FieldValue.serverTimestamp(),
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
    transaction.create(gameRef.collection("privatePlayers").doc(uid), {
      schemaVersion: MULTIPLAYER_SCHEMA_VERSION,
      gameId: gameRef.id,
      uid,
      handNumber: 0,
      holeCards: [],
      updatedAt: now,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
  });
  return game;
}

/** Atomically joins an open session and creates private-card storage. */
export async function joinMultiplayerGame(
  firestore: Firestore,
  uid: string,
  request: JoinGameRequest,
) {
  const gameRef = firestore.collection("games").doc(request.gameId);
  return firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(gameRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Game not found.");
    }
    const game = snapshot.data() as MultiplayerPublicGame;
    if (game.status !== "waiting") {
      throw new HttpsError("failed-precondition", "Game already started.");
    }
    if (game.playerUids.includes(uid)) return game;
    if (game.players.length >= game.maxPlayers) {
      throw new HttpsError("resource-exhausted", "Game is full.");
    }
    const seat = [...Array(game.maxPlayers).keys()].find((candidate) =>
      !game.players.some((player) => player.seat === candidate),
    );
    if (seat === undefined) {
      throw new HttpsError("resource-exhausted", "No seat is available.");
    }
    const now = isoNow();
    const updated: MultiplayerPublicGame = {
      ...game,
      revision: game.revision + 1,
      playerUids: [...game.playerUids, uid],
      players: [...game.players, publicPlayer(
        uid,
        request.displayName.trim(),
        seat,
        game.players[0]?.stack ?? 10_000,
      )],
      updatedAt: now,
    };
    transaction.update(gameRef, {
      revision: updated.revision,
      playerUids: updated.playerUids,
      players: updated.players,
      updatedAt: updated.updatedAt,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
    transaction.create(gameRef.collection("privatePlayers").doc(uid), {
      schemaVersion: MULTIPLAYER_SCHEMA_VERSION,
      gameId: game.gameId,
      uid,
      handNumber: game.handNumber,
      holeCards: [],
      updatedAt: now,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
    return updated;
  });
}

/** Returns a room only when the authenticated player is already a member. */
export async function getMultiplayerGame(
  firestore: Firestore,
  uid: string,
  request: StartGameRequest,
) {
  const snapshot = await firestore.collection("games")
    .doc(request.gameId).get();
  if (!snapshot.exists) {
    throw new HttpsError("not-found", "Game not found.");
  }
  const game = snapshot.data() as MultiplayerPublicGame;
  if (!game.playerUids.includes(uid)) {
    throw new HttpsError("permission-denied", "Player is not in this game.");
  }
  return game;
}

/** Starts a hand, deals private cards, posts blinds, and sets the turn. */
export async function startMultiplayerGame(
  firestore: Firestore,
  uid: string,
  request: StartGameRequest,
) {
  const gameRef = firestore.collection("games").doc(request.gameId);
  return firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(gameRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Game not found.");
    }
    const game = snapshot.data() as MultiplayerPublicGame;
    if (game.hostUid !== uid) {
      throw new HttpsError("permission-denied", "Only the host can start.");
    }
    if (game.status !== "waiting") {
      throw new HttpsError("failed-precondition", "Game already started.");
    }
    if (game.players.length < 2) {
      throw new HttpsError("failed-precondition", "Two players are required.");
    }
    const deck = createDeck();
    const cardsByUid = new Map<string, PublicCard[]>();
    game.players.forEach((player) => {
      const first = deck.pop();
      const second = deck.pop();
      if (!first || !second) {
        throw new HttpsError(
          "internal", "Not enough cards to deal.",
        );
      }
      cardsByUid.set(player.uid, [first, second]);
    });
    const buttonSeat = 0;
    const smallBlindSeat = game.players.length === 2 ?
      buttonSeat : (buttonSeat + 1) % game.players.length;
    const bigBlindSeat = (smallBlindSeat + 1) % game.players.length;
    const players = game.players.map((player) => {
      const contribution = player.seat === smallBlindSeat ?
        Math.min(game.smallBlind, player.stack) :
        player.seat === bigBlindSeat ?
          Math.min(game.bigBlind, player.stack) : 0;
      return {
        ...player,
        stack: Math.max(0, player.stack - contribution),
        startingHandStack: player.stack,
        streetContribution: contribution,
        handContribution: contribution,
        folded: false,
        allIn: contribution > 0 && contribution === player.stack,
      };
    });
    const firstToActSeat = game.players.length === 2 ?
      smallBlindSeat : (bigBlindSeat + 1) % game.players.length;
    const now = isoNow();
    const updated: MultiplayerPublicGame = {
      ...game,
      status: "running",
      revision: game.revision + 1,
      handNumber: game.handNumber + 1,
      street: "preflop",
      board: [],
      pot: players.reduce(
        (total, player) => total + player.streetContribution,
        0,
      ),
      buttonSeat,
      currentPlayerUid: players.find((player) =>
        player.seat === firstToActSeat,
      )?.uid ?? null,
      players,
      lastAction: null,
      handStartedAt: now,
      handCompletedAt: null,
      handResult: null,
      updatedAt: now,
    };
    const actor = updated.players.find((player) =>
      player.uid === updated.currentPlayerUid,
    );
    updated.legalActions = actor ? legalActionsFor(updated, actor) : [];
    transaction.update(gameRef, {
      status: updated.status,
      revision: updated.revision,
      handNumber: updated.handNumber,
      street: updated.street,
      board: updated.board,
      pot: updated.pot,
      buttonSeat: updated.buttonSeat,
      currentPlayerUid: updated.currentPlayerUid,
      legalActions: updated.legalActions,
      players: updated.players,
      lastAction: updated.lastAction,
      handStartedAt: updated.handStartedAt,
      handCompletedAt: updated.handCompletedAt,
      handResult: updated.handResult,
      updatedAt: updated.updatedAt,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
    const internal: MultiplayerInternalState = {
      schemaVersion: MULTIPLAYER_SCHEMA_VERSION,
      gameId: game.gameId,
      remainingDeck: deck,
      actedPlayerUids: [players.find((player) =>
        player.seat === bigBlindSeat,
      )?.uid].filter((playerUid): playerUid is string => !!playerUid),
    };
    transaction.set(gameRef.collection("privateState").doc("state"), {
      ...internal,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
    game.playerUids.forEach((playerUid) => {
      transaction.set(
        gameRef.collection("privatePlayers").doc(playerUid),
        {
          schemaVersion: MULTIPLAYER_SCHEMA_VERSION,
          gameId: game.gameId,
          uid: playerUid,
          handNumber: updated.handNumber,
          holeCards: cardsByUid.get(playerUid) ?? [],
          updatedAt: now,
          serverUpdatedAt: FieldValue.serverTimestamp(),
        },
      );
    });
    return updated;
  });
}

/** Resolves an action amount against authoritative legal bounds. */
function legalAmount(game: MultiplayerPublicGame, request: SubmitMoveRequest) {
  const legal = game.legalActions.find((action) =>
    action.type === request.action,
  );
  if (!legal) {
    throw new HttpsError(
      "failed-precondition",
      `${request.action} is not legal.`,
    );
  }
  const amount = request.amount ?? legal.minAmount ?? null;
  if (amount !== null && legal.minAmount !== undefined &&
      amount < legal.minAmount) {
    throw new HttpsError(
      "failed-precondition",
      "Move amount is below the legal minimum.",
    );
  }
  if (amount !== null && legal.maxAmount !== undefined &&
      amount > legal.maxAmount) {
    throw new HttpsError(
      "failed-precondition",
      "Move amount exceeds the legal maximum.",
    );
  }
  return amount;
}

/** Atomically records a legal server-authoritative player move. */
export async function submitMultiplayerMove(
  firestore: Firestore,
  uid: string,
  request: SubmitMoveRequest,
) {
  const gameRef = firestore.collection("games").doc(request.gameId);
  return firestore.runTransaction(async (transaction) => {
    const internalRef = gameRef.collection("privateState").doc("state");
    const [snapshot, internalSnapshot] = await Promise.all([
      transaction.get(gameRef),
      transaction.get(internalRef),
    ]);
    if (!snapshot.exists || !internalSnapshot.exists) {
      throw new HttpsError("not-found", "Game not found.");
    }
    const game = snapshot.data() as MultiplayerPublicGame;
    const internal = internalSnapshot.data() as MultiplayerInternalState;
    if (!game.playerUids.includes(uid)) {
      throw new HttpsError("permission-denied", "Player is not in this game.");
    }
    if (game.revision !== request.expectedRevision) {
      throw new HttpsError(
        "aborted",
        "Game state changed; retry with the latest revision.",
      );
    }
    if (game.status !== "running" || game.currentPlayerUid !== uid) {
      throw new HttpsError(
        "failed-precondition",
        "It is not this player's turn.",
      );
    }
    const actor = game.players.find((player) => player.uid === uid);
    if (!actor) {
      throw new HttpsError("failed-precondition", "Player state is missing.");
    }
    const amount = legalAmount(game, request);
    const requiredContribution = amount ?? 0;
    if (requiredContribution > actor.stack) {
      throw new HttpsError(
        "failed-precondition",
        "Player cannot commit more than the stack.",
      );
    }
    const now = isoNow();
    const actionId = `${game.revision + 1}-${uid}`;
    const action: MultiplayerActionRecord = {
      schemaVersion: MULTIPLAYER_SCHEMA_VERSION,
      actionId,
      gameId: game.gameId,
      handNumber: game.handNumber,
      sequence: game.revision + 1,
      revision: game.revision + 1,
      actorUid: uid,
      street: game.street,
      type: request.action,
      amount,
      potBefore: game.pot,
      stackBefore: actor.stack,
      stackAfter: actor.stack - requiredContribution,
      boardAfter: [],
      boardTransitions: [],
      streetAfter: game.street,
      createdAt: now,
    };
    let players = game.players.map((player) => player.uid === uid ? {
      ...player,
      stack: action.stackAfter,
      streetContribution: player.streetContribution + requiredContribution,
      handContribution: player.handContribution + requiredContribution,
      folded: request.action === "fold" ? true : player.folded,
      allIn: action.stackAfter === 0 && requiredContribution > 0,
    } : player);
    let actedPlayerUids = internal.actedPlayerUids.filter(
      (playerUid) => playerUid !== uid,
    );
    actedPlayerUids.push(uid);
    let minimumRaise = game.minimumRaise;
    if (request.action === "bet" || request.action === "raise") {
      const previousMaximum = Math.max(
        0,
        ...game.players.map((player) => player.streetContribution),
      );
      const targetContribution = actor.streetContribution +
        requiredContribution;
      const raiseSize = targetContribution - previousMaximum;
      const fullRaise = request.action === "bet" ||
        raiseSize >= game.minimumRaise;
      if (fullRaise) {
        minimumRaise = Math.max(game.bigBlind, raiseSize);
        actedPlayerUids = [uid];
      }
    }
    let street = game.street;
    let board = [...game.board];
    const deck = [...internal.remainingDeck];
    let pot = game.pot + requiredContribution;
    let status: MultiplayerPublicGame["status"] = game.status;
    let currentPlayerUid: string | null = nextActivePlayer(players, actor.seat);
    let legalActions: MultiplayerLegalAction[] = [];
    let handResult: MultiplayerPublicGame["handResult"] = null;
    let handCompletedAt: string | null = null;

    const contenders = players.filter((player) => !player.folded);
    if (contenders.length === 1) {
      const winner = contenders[0];
      const completedPot = pot;
      players = players.map((player) => player.uid === winner.uid ? {
        ...player,
        stack: player.stack + completedPot,
      } : player);
      pot = 0;
      status = "complete";
      street = "complete";
      currentPlayerUid = null;
      handCompletedAt = now;
      handResult = {
        reason: "folded",
        totalPot: completedPot,
        winners: [{
          uid: winner.uid,
          seat: winner.seat,
          displayName: winner.displayName,
          amountWon: completedPot,
        }],
        revealedCards: {},
      };
    } else {
      const maximumContribution = Math.max(
        ...players.map((player) => player.streetContribution),
      );
      const roundComplete = players
        .filter((player) => !player.folded && !player.allIn)
        .every((player) =>
          actedPlayerUids.includes(player.uid) &&
          player.streetContribution === maximumContribution,
        );
      if (roundComplete) {
        let autoAdvance = true;
        while (autoAdvance && status === "running") {
          if (street === "river") {
            const showdownRefs = players
              .filter((player) => !player.folded)
              .map((player) =>
                gameRef.collection("privatePlayers").doc(player.uid),
              );
            const privateSnapshots = await transaction.getAll(...showdownRefs);
            const privateCards = privateSnapshots.map((privateSnapshot) => {
              const privateData = privateSnapshot.data() as {
                uid: string;
                holeCards: PublicCard[];
              };
              return privateData;
            });
            const ranked = privateCards.map((privateData) => ({
              uid: privateData.uid,
              hand: evaluateCards(privateData.holeCards, board),
            }));
            const completedPot = pot;
            const beforeAward = new Map(
              players.map((player) => [player.uid, player.stack]),
            );
            players = awardShowdownPots(
              players,
              ranked,
              game.buttonSeat ?? 0,
            );
            handCompletedAt = now;
            handResult = {
              reason: "showdown",
              totalPot: completedPot,
              winners: players.flatMap((player) => {
                const amountWon = player.stack -
                  (beforeAward.get(player.uid) ?? player.stack);
                return amountWon > 0 ? [{
                  uid: player.uid,
                  seat: player.seat,
                  displayName: player.displayName,
                  amountWon,
                }] : [];
              }),
              revealedCards: Object.fromEntries(
                privateCards.map((privateData) => [
                  privateData.uid,
                  privateData.holeCards,
                ]),
              ),
            };
            pot = 0;
            status = "complete";
            street = "complete";
            currentPlayerUid = null;
            autoAdvance = false;
          } else {
            street = nextStreet(street);
            const drawCount = street === "flop" ? 3 : 1;
            board = [...board, ...deck.splice(-drawCount)];
            if (street === "flop" || street === "turn" || street === "river") {
              action.boardTransitions.push({
                street,
                board: [...board],
              });
            }
            players = players.map((player) => ({
              ...player,
              streetContribution: 0,
            }));
            actedPlayerUids = [];
            minimumRaise = game.bigBlind;
            currentPlayerUid = nextActivePlayer(players, game.buttonSeat ?? 0);
            autoAdvance = currentPlayerUid === null;
          }
        }
        if (status === "running") {
          const nextActor = players.find((player) =>
            player.uid === currentPlayerUid,
          );
          const nextState = {...game, status, street, players, pot};
          legalActions = nextActor ?
            legalActionsFor(nextState, nextActor, actedPlayerUids) : [];
        }
      } else {
        const nextActor = players.find((player) =>
          player.uid === currentPlayerUid,
        );
        const nextState = {...game, status, street, players, pot};
        legalActions = nextActor ?
          legalActionsFor(nextState, nextActor, actedPlayerUids) : [];
      }
    }
    action.boardAfter = [...board];
    action.streetAfter = street;
    const updated: MultiplayerPublicGame = {
      ...game,
      status,
      revision: game.revision + 1,
      street,
      board,
      pot,
      minimumRaise,
      players,
      currentPlayerUid,
      legalActions,
      lastAction: action,
      handCompletedAt,
      handResult,
      updatedAt: now,
    };
    transaction.update(gameRef, {
      status: updated.status,
      revision: updated.revision,
      street: updated.street,
      board: updated.board,
      pot: updated.pot,
      minimumRaise: updated.minimumRaise,
      players: updated.players,
      currentPlayerUid: updated.currentPlayerUid,
      legalActions: updated.legalActions,
      lastAction: updated.lastAction,
      handCompletedAt: updated.handCompletedAt,
      handResult: updated.handResult,
      updatedAt: updated.updatedAt,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
    transaction.update(internalRef, {
      remainingDeck: deck,
      actedPlayerUids,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });
    transaction.create(gameRef.collection("actions").doc(actionId), {
      ...action,
      serverCreatedAt: FieldValue.serverTimestamp(),
    });
    return updated;
  });
}
