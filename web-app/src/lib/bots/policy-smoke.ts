import {
  botTemplates,
  type BotTemplate,
} from "@/lib/bots/templates";
import {
  chooseBotDecision,
  type BotDecisionContext,
} from "@/lib/bots/policy";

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
    { rank: "7", suit: "c" },
    { rank: "2", suit: "d" },
  ],
  board: [],
  street: "preflop",
  seat: 3,
  buttonSeat: 8,
  activePlayers: 8,
  stack: 1_250,
  potBeforeAction: 75,
  amountToCall: 0,
  legalActions: ["fold", "check", "raise"],
  minimumBet: 100,
  maximumBet: 1_250,
};

const weakFacingBet: Omit<BotDecisionContext, "template"> = {
  ...weakPreflop,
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
if ((stationCall.call ?? 0) < 0.5) {
  throw new Error("Calling Station did not exhibit its calling tendency.");
}
if ((nitCall.fold ?? 0) < 0.7) {
  throw new Error("Nit did not fold enough facing pressure with a weak hand.");
}
if ((duncePreflop.raise ?? 0) < 0.2) {
  throw new Error("Loose Dunce did not demonstrate wide, aggressive entry behavior.");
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
