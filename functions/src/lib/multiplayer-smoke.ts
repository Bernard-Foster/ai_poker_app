import assert from "node:assert/strict";
import PokerCard, {CardRank, CardSuit} from "poker-ts/dist/lib/card";
import PokerHand from "poker-ts/dist/lib/hand";
import {assertRunnableState, nextActivePlayer} from "./game-logic";
import {awardShowdownPots, RankedHand} from "./multiplayer-game";
import {
  MultiplayerPublicGame,
  validateCreateGameRequest,
  validateJoinGameRequest,
  validateSubmitMoveRequest,
} from "./multiplayer-schema";

const game: MultiplayerPublicGame = {
  schemaVersion: 1,
  gameId: "game-1",
  hostUid: "host",
  status: "running",
  revision: 3,
  playerUids: ["host", "guest"],
  maxPlayers: 6,
  smallBlind: 100,
  bigBlind: 200,
  minimumRaise: 200,
  handNumber: 1,
  street: "preflop",
  board: [],
  pot: 300,
  buttonSeat: 0,
  currentPlayerUid: "host",
  legalActions: [
    {type: "fold"},
    {type: "call", minAmount: 100, maxAmount: 100},
  ],
  players: [
    {
      uid: "host",
      seat: 0,
      displayName: "Host",
      stack: 9_900,
      startingHandStack: 10_000,
      streetContribution: 100,
      handContribution: 100,
      folded: false,
      allIn: false,
    },
    {
      uid: "guest",
      seat: 1,
      displayName: "Guest",
      stack: 9_900,
      startingHandStack: 10_000,
      streetContribution: 100,
      handContribution: 100,
      folded: false,
      allIn: false,
    },
  ],
  lastAction: null,
  handStartedAt: "2026-12-28T00:00:00.000Z",
  handCompletedAt: null,
  handResult: null,
  createdAt: "2026-12-28T00:00:00.000Z",
  updatedAt: "2026-12-28T00:00:00.000Z",
};

assert.equal(validateCreateGameRequest({displayName: "Host"}), true);
assert.equal(validateCreateGameRequest({
  displayName: "",
  maxPlayers: 10,
}), false);
assert.equal(validateJoinGameRequest({
  gameId: "game-1",
  displayName: "Guest",
}), true);
assert.equal(validateSubmitMoveRequest({
  gameId: "game-1",
  expectedRevision: 3,
  action: "call",
  amount: 100,
}), true);
assert.equal(validateSubmitMoveRequest({
  gameId: "game-1",
  expectedRevision: -1,
  action: "call",
}), false);
assert.equal(validateSubmitMoveRequest({
  gameId: "game-1",
  expectedRevision: 3,
  action: "call",
  amount: null,
}), true);
assert.equal(nextActivePlayer(game.players, 0), "guest");
const foldedGuest = game.players.map((player) =>
  player.uid === "guest" ? {...player, folded: true} : player,
);
assert.equal(nextActivePlayer(foldedGuest, 0), "host");
assert.equal(nextActivePlayer([
  {...game.players[0], seat: 0},
  {...game.players[1], seat: 4},
], 4), "host");
assert.equal(nextActivePlayer([
  {...game.players[0], uid: "seat-zero", seat: 0},
  {...game.players[1], uid: "seat-four", seat: 4, allIn: true},
], 0), "seat-zero");
assert.doesNotThrow(() => assertRunnableState(game));
assert.throws(
  () => assertRunnableState({...game, status: "waiting"}),
  /not running/,
);

const hand = (
  holeCards: Array<[keyof typeof CardRank, keyof typeof CardSuit]>,
  board: Array<[keyof typeof CardRank, keyof typeof CardSuit]>,
) => PokerHand.of([...holeCards, ...board].map(([rank, suit]) =>
  new PokerCard(CardRank[rank], CardSuit[suit]),
));
const board: Array<[keyof typeof CardRank, keyof typeof CardSuit]> = [
  ["Q", "SPADES"], ["J", "DIAMONDS"], ["T", "HEARTS"],
  ["_6", "SPADES"], ["_2", "CLUBS"],
];
const aces = hand([
  ["A", "CLUBS"], ["A", "DIAMONDS"],
], board);
const kings = hand([
  ["K", "CLUBS"], ["K", "HEARTS"],
], board);
const weak = hand([
  ["_3", "CLUBS"], ["_4", "CLUBS"],
], board);
const tiedRanked: RankedHand[] = [
  {uid: "first", hand: aces},
  {uid: "second", hand: aces},
  {uid: "third", hand: weak},
];
const potPlayers = tiedRanked.map((entry, seat) => ({
  uid: entry.uid,
  displayName: entry.uid,
  seat,
  stack: 0,
  startingHandStack: 33,
  streetContribution: 0,
  handContribution: 33,
  folded: false,
  allIn: true,
}));
const oddAwards = awardShowdownPots(potPlayers, tiedRanked, 2);
assert.equal(oddAwards[0].stack, 50);
assert.equal(oddAwards[1].stack, 49);
assert.equal(oddAwards[2].stack, 0);
assert.equal(oddAwards.reduce((total, player) => total + player.stack, 0), 99);

const sideAwards = awardShowdownPots([
  {...potPlayers[0], uid: "short", handContribution: 300},
  {...potPlayers[1], uid: "deep-weak", handContribution: 700},
  {...potPlayers[2], uid: "deep-strong", handContribution: 700},
], [
  {uid: "short", hand: aces},
  {uid: "deep-weak", hand: weak},
  {uid: "deep-strong", hand: kings},
], 0);
assert.equal(sideAwards[0].stack, 900);
assert.equal(sideAwards[1].stack, 0);
assert.equal(sideAwards[2].stack, 800);
assert.equal(
  sideAwards.reduce((total, player) => total + player.stack, 0),
  1_700,
);

console.log("multiplayer authoritative state smoke passed");
