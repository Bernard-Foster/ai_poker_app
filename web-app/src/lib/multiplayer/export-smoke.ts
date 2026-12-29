import assert from "node:assert/strict";
import { createMultiplayerHandExport } from "@/lib/multiplayer/export";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";
import { historyToReviewTemplates } from "@/lib/tournament/history-review";
import type {
  MultiplayerActionRecord,
  MultiplayerPrivatePlayer,
  MultiplayerPublicGame,
  PublicCard,
} from "@/types/multiplayer";

const hostCards: PublicCard[] = [
  {rank: "A", suit: "s"},
  {rank: "K", suit: "h"},
];
const guestCards: PublicCard[] = [
  {rank: "Q", suit: "c"},
  {rank: "J", suit: "d"},
];
const board: PublicCard[] = [
  {rank: "A", suit: "d"},
  {rank: "7", suit: "c"},
  {rank: "2", suit: "s"},
  {rank: "9", suit: "h"},
  {rank: "3", suit: "d"},
];

function baseGame(): MultiplayerPublicGame {
  return {
    schemaVersion: 1,
    gameId: "export-room",
    hostUid: "host",
    status: "complete",
    revision: 10,
    playerUids: ["host", "guest"],
    maxPlayers: 2,
    handNumber: 1,
    smallBlind: 50,
    bigBlind: 100,
    minimumRaise: 100,
    street: "complete",
    board: [],
    pot: 0,
    buttonSeat: 0,
    currentPlayerUid: null,
    legalActions: [],
    players: [
      {
        uid: "host",
        seat: 0,
        displayName: "Host",
        stack: 900,
        startingHandStack: 1_000,
        streetContribution: 0,
        handContribution: 100,
        folded: true,
        allIn: false,
      },
      {
        uid: "guest",
        seat: 1,
        displayName: "Guest",
        stack: 1_100,
        startingHandStack: 1_000,
        streetContribution: 0,
        handContribution: 100,
        folded: false,
        allIn: false,
      },
    ],
    lastAction: null,
    handStartedAt: "2026-12-29T00:00:00.000Z",
    handCompletedAt: "2026-12-29T00:00:30.000Z",
    handResult: {
      reason: "folded",
      totalPot: 200,
      winners: [{
        uid: "guest",
        seat: 1,
        displayName: "Guest",
        amountWon: 200,
      }],
      revealedCards: {},
    },
    createdAt: "2026-12-29T00:00:00.000Z",
    updatedAt: "2026-12-29T00:00:30.000Z",
  };
}

function action(
  sequence: number,
  actorUid: string,
  street: MultiplayerActionRecord["street"],
  type: MultiplayerActionRecord["type"],
  amount: number | null,
  stackBefore: number,
  stackAfter: number,
  boardAfter: PublicCard[],
  streetAfter: MultiplayerActionRecord["streetAfter"],
  boardTransitions: MultiplayerActionRecord["boardTransitions"] = [],
): MultiplayerActionRecord {
  return {
    schemaVersion: 1,
    actionId: `${sequence}-${actorUid}`,
    gameId: "export-room",
    handNumber: 1,
    sequence,
    revision: sequence,
    actorUid,
    street,
    type,
    amount,
    potBefore: 150,
    stackBefore,
    stackAfter,
    boardAfter,
    boardTransitions,
    streetAfter,
    createdAt: `2026-12-29T00:00:${String(sequence).padStart(2, "0")}.000Z`,
  };
}

const privatePlayer: MultiplayerPrivatePlayer = {
  schemaVersion: 1,
  gameId: "export-room",
  uid: "host",
  handNumber: 1,
  holeCards: hostCards,
  updatedAt: "2026-12-29T00:00:00.000Z",
};

const foldedGame = baseGame();
foldedGame.board = board.slice(0, 3);
const foldedActions = [
  action(1, "host", "preflop", "call", 50, 950, 900, board.slice(0, 3),
    "flop", [{street: "flop", board: board.slice(0, 3)}]),
  action(2, "guest", "flop", "check", null, 900, 900, board.slice(0, 3),
    "flop"),
  action(3, "host", "flop", "fold", null, 900, 900, board.slice(0, 3),
    "complete"),
];
const foldedExport = createMultiplayerHandExport({
  game: foldedGame,
  actions: foldedActions,
  viewerUid: "host",
  privatePlayer,
});
const foldedParsed = parseRiverLabHistory(foldedExport.text);
assert.equal(foldedParsed.errors.length, 0);
assert.equal(foldedParsed.hands.length, 1);
assert.equal(foldedParsed.hands[0].actions.some((entry) =>
  entry.type === "showdown",
), false);
assert.equal(foldedParsed.hands[0].players[1].holeCards, undefined);
assert.equal(foldedParsed.hands[0].winners[0].amountWon, 200);
const foldedReviews = historyToReviewTemplates(foldedParsed.hands);
assert.equal(foldedReviews.errors.length, 0);
assert.equal(foldedReviews.templates.length, 1);

const showdownGame = baseGame();
showdownGame.board = board;
showdownGame.players = showdownGame.players.map((player) => ({
  ...player,
  folded: false,
  stack: player.uid === "host" ? 1_100 : 900,
}));
showdownGame.handResult = {
  reason: "showdown",
  totalPot: 200,
  winners: [{
    uid: "host",
    seat: 0,
    displayName: "Host",
    amountWon: 200,
  }],
  revealedCards: {
    host: hostCards,
    guest: guestCards,
  },
};
const showdownActions = [
  ...foldedActions.slice(0, 2),
  action(3, "host", "flop", "check", null, 900, 900, board.slice(0, 4),
    "turn", [{street: "turn", board: board.slice(0, 4)}]),
  action(4, "guest", "turn", "check", null, 900, 900,
    board.slice(0, 4), "turn"),
  action(5, "host", "turn", "check", null, 900, 900, board,
    "river", [{street: "river", board}]),
  action(6, "guest", "river", "check", null, 900, 900, board, "river"),
  action(7, "host", "river", "check", null, 900, 900, board, "complete"),
];
const showdownExport = createMultiplayerHandExport({
  game: showdownGame,
  actions: showdownActions,
  viewerUid: "host",
  privatePlayer,
});
const showdownParsed = parseRiverLabHistory(showdownExport.text);
assert.equal(showdownParsed.errors.length, 0);
assert.equal(showdownParsed.hands.length, 1);
assert.equal(showdownParsed.hands[0].actions.filter((entry) =>
  entry.type === "deal",
).length, 3);
assert.equal(showdownParsed.hands[0].actions.at(-1)?.type, "showdown");
assert.deepEqual(showdownParsed.hands[0].finalBoard, board);
assert.deepEqual(showdownParsed.hands[0].players[1].holeCards, guestCards);
assert.equal(showdownParsed.hands[0].winners[0].amountWon, 200);
const showdownReviews = historyToReviewTemplates(showdownParsed.hands);
assert.equal(showdownReviews.errors.length, 0);
assert.equal(showdownReviews.templates.length, 1);

console.log("multiplayer export round-trip smoke passed");
