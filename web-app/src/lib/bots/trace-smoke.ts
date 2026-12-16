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
assert.equal(preflop.trace.traceVersion, 2);
assert.deepEqual(preflop.trace.stages.map((stage) => stage.kind), [
  "raw-context",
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
const classification = preflop.trace.stages.find((stage) => stage.kind === "classification");
assert.deepEqual(classification?.inputs.holeCards, ["As", "Ks"]);
assert.deepEqual(classification?.operations.rankInputs, [14, 13]);
assert.equal(classification?.operations.strengthFormula, "65.39999999999999 + 0 + 8 + 7 + 9");
assert.equal(classification?.outputs.handClass, "AKs");
assert.equal(classification?.outputs.position, "button");
assert.equal(classification?.outputs.situation, "unopened");
assert.equal(preflop.trace.stages[7].inputs.randomUnit, 0.25);
assert.equal(preflop.trace.stages[7].outputs.selectedAction, "raise");
assert.equal(preflop.trace.stages[8].outputs.finalAmount, preflop.amount);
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
const postflopClassification = postflop.trace.stages.find((stage) => stage.kind === "classification");
assert.deepEqual(postflopClassification?.operations.boardRanks, [14, 8, 3]);
assert.deepEqual(postflopClassification?.operations.strengthRankInputs, [14, 13, 14, 8, 3]);
assert(postflopClassification?.operations.strengthFormula);
assert.equal(postflopClassification?.outputs.exploitStrong, true);

const forced = chooseBotDecision({
  ...context,
  stack: 0,
  legalActions: ["call", "fold"],
  amountToCall: 100,
}, () => 0.5);
assert.equal(forced.action, "call");
assert.deepEqual(forced.trace?.stages.map((stage) => stage.kind), [
  "raw-context", "context", "classification", "base-weights", "exploit", "icm", "legal-filter", "selection", "sizing",
]);
assert.equal(forced.trace?.stages[7].operations.bypassWeightedPolicy, true);
assert.deepEqual(forced.trace?.stages[0].inputs.holeCards, ["As", "Ks"]);

console.log("bot decision trace smoke passed");
