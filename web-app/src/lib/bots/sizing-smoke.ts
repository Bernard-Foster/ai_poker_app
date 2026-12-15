import assert from "node:assert/strict";
import { chooseBotDecision, type BotDecisionContext } from "@/lib/bots/policy";
import { botTemplates } from "@/lib/bots/templates";

const base: Omit<BotDecisionContext, "template"> = {
  holeCards: [{ rank: "A", suit: "s" }, { rank: "A", suit: "h" }],
  board: [],
  street: "preflop",
  seat: 3,
  buttonSeat: 3,
  activePlayers: 6,
  activeSeats: [0, 1, 2, 3, 4, 5],
  numSeats: 6,
  preflopRaises: 0,
  stack: 5_000,
  potBeforeAction: 1_000,
  amountToCall: 0,
  legalActions: ["fold", "check", "raise"],
  minimumBet: 200,
  maximumBet: 5_000,
};

const nit = chooseBotDecision({ ...base, template: botTemplates[0] }, () => 0);
const aggressive = chooseBotDecision({ ...base, template: botTemplates[4] }, () => 0);
assert.equal(nit.action, "raise");
assert.equal(aggressive.action, "raise");
assert(nit.amount !== undefined && nit.amount >= base.minimumBet && nit.amount <= base.maximumBet);
assert(aggressive.amount !== undefined && aggressive.amount > nit.amount);
assert.equal(nit.sizing?.intent, "value");

const facingRaise = chooseBotDecision({
  ...base,
  template: botTemplates[4],
  preflopRaises: 1,
  amountToCall: 600,
  potBeforeAction: 900,
  minimumBet: 1_200,
  maximumBet: 5_000,
}, () => 0.99);
assert(facingRaise.amount !== undefined && facingRaise.amount >= 1_200);
assert(facingRaise.amount! <= facingRaise.sizing!.maximumAmount);

const shortStack = chooseBotDecision({
  ...base,
  template: botTemplates[4],
  stack: 240,
  potBeforeAction: 200,
  minimumBet: 100,
  maximumBet: 240,
}, () => 0);
assert.equal(shortStack.amount, 240);
assert.equal(shortStack.sizing?.allIn, true);
assert.equal(shortStack.sizing?.shortStack, true);

const postflopValue = chooseBotDecision({
  ...base,
  template: botTemplates[4],
  board: [{ rank: "A", suit: "c" }, { rank: "7", suit: "d" }, { rank: "2", suit: "s" }],
  street: "flop",
  potBeforeAction: 1_000,
  amountToCall: 0,
  legalActions: ["check", "bet"],
  minimumBet: 100,
  maximumBet: 4_000,
}, () => 0.99);
assert.equal(postflopValue.action, "bet");
assert.equal(postflopValue.sizing?.intent, "value");
assert(postflopValue.sizing && postflopValue.sizing.potFraction >= 0.5);

const postflopPressure = chooseBotDecision({
  ...base,
  holeCards: [{ rank: "9", suit: "c" }, { rank: "8", suit: "c" }],
  template: botTemplates[5],
  board: [{ rank: "A", suit: "s" }, { rank: "7", suit: "d" }, { rank: "2", suit: "h" }],
  street: "flop",
  potBeforeAction: 1_000,
  amountToCall: 0,
  legalActions: ["check", "bet"],
  minimumBet: 100,
  maximumBet: 4_000,
}, () => 0.99);
assert.equal(postflopPressure.sizing?.intent, "pressure");

console.log("bot sizing smoke passed");
