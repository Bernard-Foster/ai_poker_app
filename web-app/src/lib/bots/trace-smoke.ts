import assert from "node:assert/strict";
import { chooseBotDecision, type BotDecisionContext } from "@/lib/bots/policy";
import { botTemplates } from "@/lib/bots/templates";

const context: BotDecisionContext = {
  template: botTemplates.find((template) => template.id === "loose-aggressive")!,
  holeCards: [{ rank: "A", suit: "s" }, { rank: "K", suit: "s" }],
  board: [],
  street: "preflop",
  seat: 3,
  buttonSeat: 3,
  activePlayers: 6,
  activeSeats: [0, 1, 2, 3, 4, 5],
  numSeats: 6,
  preflopRaises: 0,
  stack: 4_000,
  potBeforeAction: 600,
  amountToCall: 0,
  legalActions: ["fold", "check", "raise"],
  minimumBet: 200,
  maximumBet: 4_000,
  heroTendencies: {
    facingBetOpportunities: 6,
    foldsFacingBet: 5,
    callsFacingBet: 1,
    preflopOpportunities: 10,
    preflopVoluntaryEntries: 3,
    cBetOpportunities: 2,
    cBets: 1,
    cBetsByPosition: { button: { opportunities: 2, bets: 1 } },
  },
  tournament: {
    remainingPlayers: 22,
    fieldSize: 150,
    paidPlaces: 20,
    stackBb: 20,
    averageStackBb: 28,
  },
};

const preflop = chooseBotDecision(context, () => 0.25);
assert.equal(preflop.action, "raise");
assert(preflop.trace);
assert.equal(preflop.trace.traceVersion, 1);
assert.deepEqual(preflop.trace.stages.map((stage) => stage.kind), [
  "context",
  "classification",
  "base-weights",
  "exploit",
  "icm",
  "legal-filter",
  "selection",
  "sizing",
]);
assert.deepEqual(preflop.trace.stages[0].inputs.holeCards, ["As", "Ks"]);
assert.equal(preflop.trace.stages[6].inputs.randomUnit, 0.25);
assert.equal(preflop.trace.stages[6].outputs.selectedAction, "raise");
assert.equal(preflop.trace.stages[7].outputs.finalAmount, preflop.amount);
assert.equal(preflop.trace.selectedAmount, preflop.amount);

const postflop = chooseBotDecision({
  ...context,
  board: [{ rank: "A", suit: "c" }, { rank: "8", suit: "d" }, { rank: "3", suit: "s" }],
  street: "flop",
  potBeforeAction: 1_000,
  legalActions: ["check", "bet"],
  minimumBet: 100,
  maximumBet: 3_000,
}, () => 0.99);
assert(postflop.trace);
assert.deepEqual(postflop.trace.stages[0].inputs.holeCards, ["As", "Ks"]);
assert.deepEqual(postflop.trace.stages[0].inputs.board, ["Ac", "8d", "3s"]);
const classification = postflop.trace.stages.find((stage) => stage.kind === "classification");
assert(classification?.operations.strengthFormula);
assert.equal(classification?.outputs.exploitStrong, true);

const forced = chooseBotDecision({
  ...context,
  stack: 0,
  legalActions: ["call", "fold"],
  amountToCall: 100,
}, () => 0.5);
assert.equal(forced.action, "call");
assert.equal(forced.trace?.stages.at(-1)?.operations.bypassWeightedPolicy, true);
assert.deepEqual(forced.trace?.stages[0].inputs.holeCards, ["As", "Ks"]);

console.log("bot decision trace smoke passed");
