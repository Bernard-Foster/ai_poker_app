import assert from "node:assert/strict";
import Card, { CardRank, CardSuit } from "poker-ts/dist/lib/card";
import PokerHand from "poker-ts/dist/lib/hand";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import { findTournamentPreset } from "@/lib/tournament/structures";
import type {
  TournamentHandResult,
  TournamentSnapshot,
} from "@/lib/tournament/engine";
import type { TournamentHandHistory } from "@/lib/tournament/history";

const preset = findTournamentPreset("heads-up-drill");
assert(preset);

const callRegression: StructuredTournamentEngine = new StructuredTournamentEngine({
  id: "heads-up-call-regression",
  seed: 1,
  templateId: "loose-aggressive",
  preset,
}, 1_700_000_000_000);
callRegression.start(1_700_000_000_000);
const opening: TournamentSnapshot = callRegression.snapshot(1_700_000_000_000);
const openingCall = opening.legalActions.find((action) => action.type === "call");
assert(openingCall);
assert.equal(openingCall.minAmount, 50);
assert.equal(openingCall.maxAmount, 50);
callRegression.act("call", openingCall.minAmount, 1_700_000_000_001);
const afterCall = callRegression.snapshot(1_700_000_000_001);
assert.equal(afterCall.handComplete, false,
  "a heads-up preflop call must not make the bot fold");
assert(afterCall.board.length >= 3 || afterCall.awaitingHero,
  "the hand must continue after the call closes preflop action");
for (let seed = 1; seed <= 100; seed += 1) {
  const engine: StructuredTournamentEngine = new StructuredTournamentEngine({
    id: `heads-up-settlement-${seed}`,
    seed,
    templateId: "loose-aggressive",
    preset,
  }, 1_700_000_000_000);
  engine.start(1_700_000_000_000);
  let now = 1_700_000_000_001;
  let actions = 0;

  while (actions < 50) {
    const snapshot: TournamentSnapshot = engine.snapshot(now);
    if (snapshot.handComplete) {
      const result: TournamentHandResult | null = snapshot.handResult;
      const history: TournamentHandHistory | undefined = engine.history()[0];
      assert(result);
      assert(history);
      const hero = result.players.find((player) => player.isHero);
      const bot = result.players.find((player) => !player.isHero);
      assert(hero);
      assert(bot);
      const heroHistory = history.players.find((player) => player.isHero);
      const botHistory = history.players.find((player) => !player.isHero);
      assert(heroHistory);
      assert(botHistory);
      const heroWon = result.winners.some((winner) => winner.name === "You");
      if (result.reason === "showdown") {
        const rankKeys: Record<string, keyof typeof CardRank> = {
          "2": "_2", "3": "_3", "4": "_4", "5": "_5", "6": "_6",
          "7": "_7", "8": "_8", "9": "_9", T: "T", J: "J", Q: "Q",
          K: "K", A: "A",
        };
        const suitKeys: Record<string, keyof typeof CardSuit> = {
          c: "CLUBS", d: "DIAMONDS", h: "HEARTS", s: "SPADES",
        };
        const best = (holeCards: typeof hero.holeCards) => PokerHand.of(
          [...holeCards, ...result.board].map((card) => new Card(
            CardRank[rankKeys[card.rank]],
            CardSuit[suitKeys[card.suit]],
          )),
        );
        const comparison = PokerHand.compare(
          best(hero.holeCards),
          best(bot.holeCards),
        );
        assert.equal(heroWon, comparison <= 0,
          `seed ${seed}: hero comparison ${comparison}`);
      }
      const openingCall = history.actions.find((action) =>
        action.player === "You" &&
        action.street === "preflop" &&
        action.type === "call",
      );
      assert(openingCall);
      assert.equal(openingCall.amount, 50);
      assert.equal(
        (heroHistory.endingStack ?? 0) + (botHistory.endingStack ?? 0),
        (heroHistory.startingStack ?? 0) + (botHistory.startingStack ?? 0),
        `seed ${seed}: chips changed`,
      );
      break;
    }
    if (!snapshot.awaitingHero) throw new Error(`seed ${seed}: stalled`);
    const action = snapshot.legalActions.find((candidate) =>
      candidate.type === "check",
    ) ?? snapshot.legalActions.find((candidate) => candidate.type === "call");
    if (!action) throw new Error(`seed ${seed}: no check/call action`);
    engine.act(action.type, action.minAmount, now);
    now += 1;
    actions += 1;
  }
  assert(actions < 50, `seed ${seed}: did not finish`);
}

console.log("heads-up settlement regression passed");
