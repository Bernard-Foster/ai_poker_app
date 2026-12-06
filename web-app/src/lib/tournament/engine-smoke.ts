import { TournamentEngine } from "@/lib/tournament/engine";

const tournament = new TournamentEngine({
  seed: 42,
  startingStackBb: 25,
  levelMinutes: 4,
  templateId: "calling-station",
});

tournament.start();
let snapshot = tournament.snapshot();

if (!snapshot.awaitingHero) {
  throw new Error("The tournament did not advance bots to the hero turn.");
}
if (snapshot.fieldSize !== 24 || snapshot.secondaryTablePlayers !== 12) {
  throw new Error("The tournament did not create the 24-player, two-table field.");
}
if (!snapshot.players[0].cards || snapshot.players[1].cards !== null) {
  throw new Error("Hero or opponent card visibility is incorrect.");
}
if (snapshot.legalActions.length === 0) {
  throw new Error("The hero received no legal actions.");
}

const startedAt = Date.now();
snapshot = tournament.snapshot(startedAt + 4.1 * 60_000);
if (snapshot.level !== 1) {
  throw new Error("Blind level changed in the middle of an active hand.");
}

tournament.act(snapshot.legalActions[0].type, undefined, startedAt + 4.2 * 60_000);
snapshot = tournament.snapshot(startedAt + 4.2 * 60_000);
if (!snapshot.handComplete) {
  throw new Error("Hero action did not advance the hand to completion.");
}

tournament.nextHand(startedAt + 4.3 * 60_000);
snapshot = tournament.snapshot(startedAt + 4.3 * 60_000);
if (snapshot.level !== 2) {
  throw new Error("Blind level did not advance at the next-hand boundary.");
}

console.log(
  JSON.stringify(
    {
      fieldSize: snapshot.fieldSize,
      remainingPlayers: snapshot.remainingPlayers,
      handNumber: snapshot.handNumber,
      currentPlayerSeat: snapshot.currentPlayerSeat,
      lastAction: snapshot.lastAction,
      pot: snapshot.pot,
      level: snapshot.level,
      smallBlind: snapshot.smallBlind,
      bigBlind: snapshot.bigBlind,
    },
    null,
    2,
  ),
);
