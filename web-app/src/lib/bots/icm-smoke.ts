import assert from "node:assert/strict";
import { applyIcmPolicy } from "@/lib/bots/icm";
import type { BotDecisionContext } from "@/lib/bots/policy";
import { botTemplates } from "@/lib/bots/templates";

const base: BotDecisionContext = {
  template: botTemplates.find((template) => template.id === "nit")!,
  holeCards: [],
  board: [],
  street: "flop",
  seat: 1,
  buttonSeat: 0,
  activePlayers: 5,
  activeSeats: [0, 1, 2, 3, 4],
  numSeats: 6,
  preflopRaises: 0,
  stack: 20_000,
  potBeforeAction: 2_000,
  amountToCall: 0,
  legalActions: ["check", "bet"],
  minimumBet: 500,
  maximumBet: 20_000,
};

const bubble = { ...base, tournament: {
  remainingPlayers: 22,
  fieldSize: 150,
  paidPlaces: 20,
  stackBb: 20,
  averageStackBb: 30,
} };
const ordinary = applyIcmPolicy({ check: 50, bet: 50 }, { ...base, tournament: {
  ...bubble.tournament,
  remainingPlayers: 100,
} }, false);
assert.equal(ordinary.diagnostics.stage, "field");
assert.deepEqual(ordinary.diagnostics.weightMultipliers, {});

const nitPressure = applyIcmPolicy({ fold: 30, check: 20, bet: 50 }, bubble, false);
const loosePressure = applyIcmPolicy({ fold: 30, check: 20, bet: 50 }, {
  ...bubble,
  template: botTemplates.find((template) => template.id === "loose-dunce")!,
}, false);
assert.equal(nitPressure.diagnostics.stage, "near-bubble");
assert(nitPressure.diagnostics.weightMultipliers.call! < loosePressure.diagnostics.weightMultipliers.call!);
assert(nitPressure.weights.bet! < loosePressure.weights.bet!);

const shortStack = applyIcmPolicy({ fold: 30, check: 20, raise: 50 }, {
  ...bubble,
  tournament: { ...bubble.tournament!, stackBb: 8 },
}, false);
assert(shortStack.diagnostics.weightMultipliers.raise! > 1);
assert(shortStack.diagnostics.sizingMultiplier > 1);

const strong = applyIcmPolicy({ fold: 5, call: 20, raise: 75 }, bubble, true);
assert.equal(strong.diagnostics.weightMultipliers.call, undefined);
assert.equal(strong.diagnostics.weightMultipliers.raise, undefined);

console.log("bot ICM smoke passed");
