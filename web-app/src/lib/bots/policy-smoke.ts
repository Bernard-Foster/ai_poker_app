import {
  botTemplates,
  type BotTemplate,
} from "@/lib/bots/templates";
import {
  chooseBotDecision,
  type BotDecisionContext,
} from "@/lib/bots/policy";
import { classifyPostflopTexture } from "@/lib/bots/postflop-texture";

type DecisionRates = Record<"fold" | "check" | "call" | "bet" | "raise", number> & {
  template: string;
};

function decisionRate(
  template: BotTemplate,
  context: Omit<BotDecisionContext, "template">,
) {
  const results = Array.from({ length: 500 }, (_, index) =>
    chooseBotDecision(
      { ...context, template },
      () => (index + 1) / 501,
    ),
  );
  return Object.fromEntries(
    ["fold", "check", "call", "bet", "raise"].map((action) => [
      action,
      results.filter((result) => result.action === action).length / results.length,
    ]),
  ) as Record<"fold" | "check" | "call" | "bet" | "raise", number>;
}

const weakPreflop: Omit<BotDecisionContext, "template"> = {
  holeCards: [
    { rank: "6", suit: "h" },
    { rank: "5", suit: "h" },
  ],
  board: [],
  street: "preflop",
  seat: 3,
  buttonSeat: 3,
  activePlayers: 8,
  activeSeats: [0, 1, 2, 3, 4, 5, 6, 7],
  numSeats: 8,
  preflopRaises: 0,
  stack: 1_250,
  potBeforeAction: 75,
  amountToCall: 0,
  legalActions: ["fold", "check", "raise"],
  minimumBet: 100,
  maximumBet: 1_250,
};

const weakFacingBet: Omit<BotDecisionContext, "template"> = {
  ...weakPreflop,
  holeCards: [
    { rank: "7", suit: "c" },
    { rank: "2", suit: "d" },
  ],
  board: [
    { rank: "A", suit: "s" },
    { rank: "8", suit: "d" },
    { rank: "4", suit: "h" },
  ],
  street: "flop",
  potBeforeAction: 600,
  amountToCall: 150,
  legalActions: ["fold", "call", "raise"],
};

const preflopRates: DecisionRates[] = botTemplates.map((template) => ({
  template: template.shortName,
  ...decisionRate(template, weakPreflop),
}));
const pressureRates: DecisionRates[] = botTemplates.map((template) => ({
  template: template.shortName,
  ...decisionRate(template, weakFacingBet),
}));
const nitPreflop = preflopRates[0];
const duncePreflop = preflopRates[preflopRates.length - 1];
const nitCall = pressureRates[0];
const stationCall = pressureRates.find((entry) => entry.template === "Station")!;

if ((duncePreflop.raise ?? 0) <= (nitPreflop.raise ?? 0)) {
  throw new Error("Loose Dunce did not open wider than Nit.");
}
if ((stationCall.call ?? 0) <= (nitCall.call ?? 0)) {
  throw new Error("Calling Station did not continue wider than Nit.");
}
if ((stationCall.call ?? 0) < 0.15) {
  throw new Error("Calling Station did not exhibit a wider air-calling tendency.");
}
if ((nitCall.fold ?? 0) < 0.7) {
  throw new Error("Nit did not fold enough facing pressure with a weak hand.");
}
if ((duncePreflop.raise ?? 0) < 0.2) {
  throw new Error("Loose Dunce did not demonstrate wide, aggressive entry behavior.");
}

const rangeDecision = chooseBotDecision({
  ...weakPreflop,
  holeCards: [{ rank: "A", suit: "s" }, { rank: "K", suit: "s" }],
  template: botTemplates[4],
}, () => 0.1);
if (!rangeDecision.range || rangeDecision.range.rangeVersion !== 1) {
  throw new Error("Preflop decisions did not include versioned range diagnostics.");
}
if (rangeDecision.range.position !== "button" || rangeDecision.range.situation !== "unopened") {
  throw new Error("Preflop range position or situation was classified incorrectly.");
}
const diagnosticWeight = Object.values(rangeDecision.range.actionWeights)
  .reduce((total, weight) => total + (weight ?? 0), 0);
if (Math.abs(diagnosticWeight - 1) > 1e-9) {
  throw new Error("Range diagnostics did not normalize legal action frequencies.");
}
const stationDefense = chooseBotDecision({
  ...weakPreflop,
  holeCards: [{ rank: "A", suit: "s" }, { rank: "J", suit: "s" }],
  template: botTemplates.find((template) => template.id === "calling-station")!,
  amountToCall: 150,
  preflopRaises: 1,
  legalActions: ["fold", "call", "raise"],
}, () => 0.35);
if (stationDefense.action !== "call" || stationDefense.range?.situation !== "facing-open") {
  throw new Error("Calling Station did not use its broad legal call bucket versus an open.");
}
const earlyPosition = chooseBotDecision({
  ...weakPreflop,
  seat: 6,
  holeCards: [{ rank: "K", suit: "s" }, { rank: "J", suit: "d" }],
  template: botTemplates.find((template) => template.id === "nit")!,
}, () => 0.25);
if (earlyPosition.range?.position !== "early") {
  throw new Error("Active seat normalization did not identify early position.");
}
const legalOnly = chooseBotDecision({
  ...weakPreflop,
  holeCards: [{ rank: "A", suit: "s" }, { rank: "A", suit: "d" }],
  template: botTemplates[0],
  legalActions: ["check"],
}, () => 0);
if (legalOnly.action !== "check") {
  throw new Error("Range policy selected an illegal action.");
}

const flushTexture = classifyPostflopTexture(
  [{ rank: "A", suit: "s" }, { rank: "J", suit: "s" }],
  [{ rank: "K", suit: "s" }, { rank: "7", suit: "s" }, { rank: "2", suit: "d" }],
);
if (flushTexture.draw !== "flush-draw" || flushTexture.boardTexture !== "dry") {
  throw new Error("Flush-draw texture classification is incorrect.");
}
const wetTexture = classifyPostflopTexture(
  [{ rank: "A", suit: "c" }, { rank: "K", suit: "d" }],
  [{ rank: "J", suit: "h" }, { rank: "T", suit: "h" }, { rank: "8", suit: "h" }],
);
if (wetTexture.boardTexture !== "wet" || !wetTexture.monotone) {
  throw new Error("Wet monotone connected board was not classified as wet.");
}
const drawDefense = chooseBotDecision({
  ...weakFacingBet,
  template: botTemplates.find((template) => template.id === "calling-station")!,
  holeCards: [{ rank: "A", suit: "s" }, { rank: "J", suit: "s" }],
  board: [{ rank: "K", suit: "s" }, { rank: "7", suit: "s" }, { rank: "2", suit: "d" }],
  amountToCall: 75,
  potBeforeAction: 400,
}, () => 0.2);
if (drawDefense.action !== "call" || drawDefense.postflop?.draw !== "flush-draw") {
  throw new Error("Calling Station did not continue with a flush draw.");
}
const dryBluff = chooseBotDecision({
  ...weakFacingBet,
  template: botTemplates.find((template) => template.id === "loose-aggressive")!,
  holeCards: [{ rank: "Q", suit: "c" }, { rank: "J", suit: "d" }],
  board: [{ rank: "A", suit: "s" }, { rank: "8", suit: "d" }, { rank: "3", suit: "h" }],
  amountToCall: 0,
  legalActions: ["check", "bet"],
}, () => 0.9);
if (dryBluff.action !== "bet" || dryBluff.postflop?.boardTexture !== "dry") {
  throw new Error("Loose Aggressive did not bluff the dry high-card board.");
}
const strongValue = chooseBotDecision({
  ...weakFacingBet,
  template: botTemplates.find((template) => template.id === "tight-passive")!,
  holeCards: [{ rank: "A", suit: "c" }, { rank: "A", suit: "d" }],
  board: [{ rank: "A", suit: "h" }, { rank: "8", suit: "d" }, { rank: "3", suit: "c" }],
  amountToCall: 0,
  legalActions: ["check", "bet"],
}, () => 0);
if (strongValue.postflop?.madeClass !== "two-pair-plus" ||
  strongValue.postflop.policyVersion !== 1) {
  throw new Error("Strong made-hand postflop diagnostics are missing.");
}

const allInBlindDecision = chooseBotDecision({
  ...weakFacingBet,
  template: botTemplates[0],
  stack: 0,
}, () => 0);
if (allInBlindDecision.action === "fold") {
  throw new Error("A zero-stack all-in player was allowed to fold.");
}

console.log(JSON.stringify({ preflopRates, pressureRates }, null, 2));
