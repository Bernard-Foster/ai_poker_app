import type { BotCard, BotDecision, BotDecisionContext } from "@/lib/bots/policy";
import { applyHeroExploit } from "@/lib/bots/exploits";
import { applyIcmPolicy } from "@/lib/bots/icm";

export const PREFLOP_RANGE_VERSION = 1;

export type BotPositionGroup = "early" | "middle" | "cutoff" | "button" | "small-blind" | "big-blind" | "heads-up-button";
export type PreflopSituation = "unopened" | "facing-open" | "facing-3bet";
export type RangeBucket = "fold" | "check" | "call" | "raise";

export type BotRangeDiagnostics = {
  rangeVersion: number;
  rangeId: string;
  handClass: string;
  position: BotPositionGroup;
  situation: PreflopSituation;
  selectedBucket: RangeBucket;
  selectedFrequency: number;
  actionWeights: Partial<Record<RangeBucket, number>>;
  handStrength: number;
  profileId: string;
};

const rankValues: Record<string, number> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const rankChars: Record<number, string> = Object.fromEntries(
  Object.entries(rankValues).map(([rank, value]) => [value, rank]),
);

export function handClass(cards: BotCard[]) {
  if (cards.length !== 2) return "??";
  const ranks = cards.map((card) => rankValues[card.rank] ?? 2);
  const high = Math.max(...ranks);
  const low = Math.min(...ranks);
  if (high === low) return `${rankChars[high]}${rankChars[low]}`;
  return `${rankChars[high]}${rankChars[low]}${cards[0].suit === cards[1].suit ? "s" : "o"}`;
}

function handStrength(cards: BotCard[]) {
  if (cards.length !== 2) return 0;
  const [first, second] = cards.map((card) => rankValues[card.rank] ?? 2);
  const high = Math.max(first, second);
  const low = Math.min(first, second);
  const pair = first === second;
  const suited = cards[0].suit === cards[1].suit;
  const gap = high - low;
  let score = 8 + high * 2.8 + low * 1.4;
  if (pair) score += 18 + low * 1.2;
  if (suited) score += 8;
  if (gap === 1) score += 7;
  else if (gap === 2) score += 3;
  else if (gap >= 5) score -= 5;
  if (low >= 10 && high >= 11) score += 9;
  return Math.min(100, Math.max(0, score));
}

export function positionGroup(context: Pick<
  BotDecisionContext,
  "seat" | "buttonSeat" | "activePlayers" | "activeSeats" | "numSeats"
>): BotPositionGroup {
  if (context.activePlayers <= 2) {
    return context.seat === context.buttonSeat ? "heads-up-button" : "big-blind";
  }
  const clockwise = [...new Set(context.activeSeats ?? [])]
    .sort((left, right) =>
      ((left - context.buttonSeat + context.numSeats) % context.numSeats) -
      ((right - context.buttonSeat + context.numSeats) % context.numSeats),
    );
  const index = clockwise.indexOf(context.seat);
  if (index === 0) return "button";
  if (index === 1) return "small-blind";
  if (index === 2) return "big-blind";
  if (index === clockwise.length - 1) return "cutoff";
  const middlePoint = Math.ceil((clockwise.length - 3) / 2);
  return index < 3 + middlePoint ? "early" : "middle";
}

function situation(context: BotDecisionContext): PreflopSituation {
  if (context.preflopRaises >= 2 && context.amountToCall > 0) return "facing-3bet";
  if (context.amountToCall > 0) return "facing-open";
  return "unopened";
}

const openingThreshold: Record<BotPositionGroup, number> = {
  early: 72,
  middle: 66,
  cutoff: 59,
  button: 50,
  "small-blind": 48,
  "big-blind": 53,
  "heads-up-button": 34,
};

const facingThreshold: Record<BotPositionGroup, number> = {
  early: 64,
  middle: 61,
  cutoff: 56,
  button: 51,
  "small-blind": 46,
  "big-blind": 39,
  "heads-up-button": 34,
};

function profileOpenModifier(openFrequency: number) {
  return (openFrequency - 38) * 0.28;
}

function weightedChoice(
  weights: Partial<Record<RangeBucket, number>>,
  legalActions: BotDecisionContext["legalActions"],
  random: () => number,
) {
  const legal = new Set<RangeBucket>(legalActions as RangeBucket[]);
  const entries = Object.entries(weights).filter(([action, weight]) =>
    legal.has(action as RangeBucket) && (weight ?? 0) > 0,
  ) as Array<[RangeBucket, number]>;
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (total <= 0) return { action: (legalActions[0] ?? "fold") as RangeBucket, weights: entries, total };
  let roll = random() * total;
  for (const [action, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return { action, weights: entries, total };
  }
  return { action: entries.at(-1)![0], weights: entries, total };
}

export function choosePreflopRangeDecision(
  context: BotDecisionContext,
  random: () => number,
): BotDecision {
  const profile = context.template.variables;
  const position = positionGroup(context);
  const currentSituation = situation(context);
  const strength = handStrength(context.holeCards);
  const openThreshold = Math.max(
    28,
    Math.min(86, openingThreshold[position] - profileOpenModifier(profile.openFrequency)),
  );
  const defendThreshold = Math.max(
    26,
    Math.min(90, facingThreshold[position] - profile.callingStation * 0.1),
  );
  let weights: Partial<Record<RangeBucket, number>>;

  if (currentSituation === "unopened") {
    const inRange = strength >= openThreshold;
    weights = inRange
      ? {
          raise: Math.min(96, 55 + profile.aggression * 0.45),
          call: Math.max(2, profile.callingStation * 0.18),
        }
      : { check: 1, fold: 1 };
  } else if (currentSituation === "facing-open") {
    const inRange = strength >= defendThreshold;
    const aggression = Math.max(2, profile.aggression * 0.5 + profile.bluffFrequency * 0.16);
    weights = inRange
      ? {
          fold: Math.max(1, profile.foldToThreeBet * 0.08),
          call: Math.min(78, 30 + profile.callingStation * 0.48),
          raise: Math.min(34, aggression),
        }
      : { fold: Math.max(20, 100 - profile.callingStation * 0.45), call: Math.max(1, profile.callingStation * 0.35) };
  } else {
    const premium = strength >= 78;
    weights = premium
      ? {
          call: Math.max(18, profile.callingStation * 0.42),
          raise: Math.min(44, 8 + profile.aggression * 0.36),
          fold: Math.max(2, profile.foldToThreeBet * 0.08),
        }
      : { fold: Math.max(35, 74 + profile.foldToThreeBet * 0.24), call: Math.max(2, profile.callingStation * 0.24) };
  }

  const strong = currentSituation === "unopened" && strength >= openThreshold;
  const exploit = applyHeroExploit(weights, context, strong);
  const icm = applyIcmPolicy(exploit.weights, context, strong);
  weights = icm.weights;
  const selected = weightedChoice(weights, context.legalActions, random);
  const normalizedWeights: Partial<Record<RangeBucket, number>> = {};
  selected.weights.forEach(([action, weight]) => {
    normalizedWeights[action] = selected.total > 0 ? weight / selected.total : 0;
  });
  const selectedFrequency = normalizedWeights[selected.action] ?? 0;
  const diagnostics: BotRangeDiagnostics = {
    rangeVersion: PREFLOP_RANGE_VERSION,
    rangeId: `${context.template.id}:${position}:${currentSituation}`,
    handClass: handClass(context.holeCards),
    position,
    situation: currentSituation,
    selectedBucket: selected.action,
    selectedFrequency,
    actionWeights: normalizedWeights,
    handStrength: Math.round(strength * 10) / 10,
    profileId: context.template.id,
  };

  if (selected.action === "raise") {
    return { action: "raise", amount: context.minimumBet, range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics };
  }
  if (selected.action === "call") return { action: "call", range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics };
  if (selected.action === "check") return { action: "check", range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics };
  return { action: "fold", range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics };
}
