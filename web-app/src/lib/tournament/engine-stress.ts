import { TournamentEngine } from "@/lib/tournament/engine";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

for (const seed of [1, 7, 42, 99, 2026]) {
  const tournament = new TournamentEngine({
    id: `stress-${seed}`,
    seed,
    startingStackBb: 25,
    levelMinutes: 4,
    templateId: seed % 2 ? "loose-dunce" : "nit",
  });
  let now = 1_700_000_000_000;
  tournament.start(now);
  let hands = 0;
  let snapshots = 0;
  let reachedFinalTable = false;
  let previousChips = 24 * 25 * 50;
  const expectedChips = 24 * 25 * 50;

  while (hands < 2_000) {
    const snapshot = tournament.snapshot(now);
    snapshots += 1;
    const hero = snapshot.players.find((player) => player.isHero);

    assert(snapshot.remainingPlayers >= 1 && snapshot.remainingPlayers <= 24, `${seed}: remaining players out of range`);
    assert(snapshot.players.length === 12, `${seed}: hero table seat count changed`);
    const visibleBotTypes = new Set(snapshot.players.filter((player) => !player.isHero && player.botType).map((player) => player.botType));
    if (snapshot.handNumber === 1) {
      assert(visibleBotTypes.size >= 4, `${seed}: hero table did not contain a mixed bot field`);
    }
    assert(snapshot.pot >= 0, `${seed}: negative pot`);
    assert(!hero || hero.stack >= 0, `${seed}: negative hero stack`);
    assert(snapshot.players.every((player) => player.stack >= 0), `${seed}: negative player stack`);
    assert(snapshot.smallBlind > 0 && snapshot.bigBlind >= snapshot.smallBlind, `${seed}: invalid blinds`);
    assert(snapshot.players.filter((player) => player.active).length <= 12, `${seed}: too many active table players`);
    assert(snapshot.levelSecondsRemaining >= 0 && snapshot.levelSecondsRemaining <= 240, `${seed}: invalid clock`);
    if (snapshot.chipsInPlay !== expectedChips) {
      console.error(JSON.stringify({ seed, hand: snapshot.handNumber, level: snapshot.level, ante: snapshot.ante, table: snapshot.tableId, remaining: snapshot.remainingPlayers, previousChips, chips: snapshot.chipsInPlay, pot: snapshot.pot, heroStack: hero?.stack, handComplete: snapshot.handComplete, lastAction: snapshot.lastAction, players: snapshot.players.filter((player) => player.active).map((player) => ({ name: player.name, stack: player.stack, contribution: player.contribution })) }));
    }
    assert(snapshot.chipsInPlay === expectedChips, `${seed}: chips changed from ${expectedChips} to ${snapshot.chipsInPlay}`);
    if (snapshot.tableId === "final-table") reachedFinalTable = true;
    previousChips = snapshot.chipsInPlay;

    if (snapshot.status === "complete") break;

    if (snapshot.handComplete) {
      hands += 1;
      now += 250_000;
      tournament.nextHand(now);
      continue;
    }

    if (snapshot.awaitingHero) {
      const action = snapshot.legalActions.find((candidate) => candidate.type === "check")
        ?? snapshot.legalActions.find((candidate) => candidate.type === "call")
        ?? snapshot.legalActions.find((candidate) => candidate.type === "fold")
        ?? snapshot.legalActions[0];
      assert(action, `${seed}: hero turn had no legal actions`);
      tournament.act(action.type, action.minAmount, now);
      continue;
    }

    assert(false, `${seed}: engine stalled without hero turn or completed hand`);
  }

  const final = tournament.snapshot(now);
  assert(reachedFinalTable, `${seed}: tournament never formed a final table`);
  assert(final.status === "complete", `${seed}: tournament did not complete`);
  console.log(JSON.stringify({ seed, hands, snapshots, reachedFinalTable, final: {
    status: final.status,
    remainingPlayers: final.remainingPlayers,
    heroTablePlayers: final.players.filter((player) => player.active).length,
    secondaryTablePlayers: final.secondaryTablePlayers,
    handNumber: final.handNumber,
    level: final.level,
  } }));
}
