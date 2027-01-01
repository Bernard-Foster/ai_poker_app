const assert = require("node:assert/strict");
const functions = require("./lib/index");

const requests = [
  ["createMultiplayerSession", {displayName: "Player", maxPlayers: 2}],
  ["joinMultiplayerSession", {gameId: "test-game", displayName: "Player"}],
  ["getMultiplayerSession", {gameId: "test-game"}],
  ["startMultiplayerSession", {gameId: "test-game"}],
  ["submitMultiplayerMove", {gameId: "test-game", expectedRevision: 0, action: "fold"}],
];

async function main() {
  for (const [name, data] of requests) {
    await assert.rejects(
      functions[name].run({data}),
      (error) => error.code === "unauthenticated",
    );
    await assert.rejects(
      functions[name].run({
        data,
        auth: {uid: "guest", token: {firebase: {sign_in_provider: "anonymous"}}},
      }),
      (error) => error.code === "permission-denied",
    );
  }
  console.log("Multiplayer authentication smoke passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
