import assert from "node:assert/strict";
import {assertRunnableState, nextActivePlayer} from "./game-logic";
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
      streetContribution: 100,
      handContribution: 100,
      folded: false,
      allIn: false,
    },
  ],
  lastAction: null,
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
assert.equal(nextActivePlayer(game.players, 0), "guest");
const foldedGuest = game.players.map((player) =>
  player.uid === "guest" ? {...player, folded: true} : player,
);
assert.equal(nextActivePlayer(foldedGuest, 0), "host");
assert.doesNotThrow(() => assertRunnableState(game));
assert.throws(
  () => assertRunnableState({...game, status: "waiting"}),
  /not running/,
);

console.log("multiplayer authoritative state smoke passed");
