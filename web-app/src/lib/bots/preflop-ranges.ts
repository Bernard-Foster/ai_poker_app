import type { BotCard, BotDecision, BotDecisionContext } from "@/lib/bots/policy";
import { applyHeroExploit } from "@/lib/bots/exploits";
import { applyIcmPolicy } from "@/lib/bots/icm";
import { BOT_TRACE_VERSION, traceStage, type BotDecisionTrace } from "@/lib/bots/trace";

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

function handStrengthDetails(cards: BotCard[]) {
  const rankInputs = cards.map((card) => rankValues[card.rank] ?? 2);
  const first = rankInputs[0] ?? 2;
  const second = rankInputs[1] ?? 2;
  const high = Math.max(first, second);
  const low = Math.min(first, second);
  const pair = cards.length === 2 && first === second;
  const suited = cards.length === 2 && cards[0].suit === cards[1].suit;
  const gap = high - low;
  const base = cards.length === 2 ? 8 + high * 2.8 + low * 1.4 : 0;
  const pairBonus = pair ? 18 + low * 1.2 : 0;
  const suitedBonus = suited ? 8 : 0;
  const gapBonus = gap === 1 ? 7 : gap === 2 ? 3 : gap >= 5 ? -5 : 0;
  const broadwayBonus = low >= 10 && high >= 11 ? 9 : 0;
  const unclamped = base + pairBonus + suitedBonus + gapBonus + broadwayBonus;
  return {
    rankInputs,
    high,
    low,
    pair,
    suited,
    gap,
    base,
    pairBonus,
    suitedBonus,
    gapBonus,
    broadwayBonus,
    unclamped,
    score: Math.min(100, Math.max(0, unclamped)),
  };
}

function handStrength(cards: BotCard[]) {
  return handStrengthDetails(cards).score;
}

function positionDetails(context: Pick<
  BotDecisionContext,
  "seat" | "buttonSeat" | "activePlayers" | "activeSeats" | "numSeats"
>) {
  const clockwise = [...new Set(context.activeSeats ?? [])]
    .sort((left, right) =>
      ((left - context.buttonSeat + context.numSeats) % context.numSeats) -
      ((right - context.buttonSeat + context.numSeats) % context.numSeats),
    );
  const index = clockwise.indexOf(context.seat);
  const middlePoint = Math.max(0, Math.ceil((clockwise.length - 3) / 2));
  let position: BotPositionGroup;
  if (context.activePlayers <= 2) position = context.seat === context.buttonSeat ? "heads-up-button" : "big-blind";
  else if (index === 0) position = "button";
  else if (index === 1) position = "small-blind";
  else if (index === 2) position = "big-blind";
  else if (index === clockwise.length - 1) position = "cutoff";
  else position = index < 3 + middlePoint ? "early" : "middle";
  return { position, clockwise, index, middlePoint };
}

export function positionGroup(context: Pick<
  BotDecisionContext,
  "seat" | "buttonSeat" | "activePlayers" | "activeSeats" | "numSeats"
>): BotPositionGroup {
  return positionDetails(context).position;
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
    legal.has(action as RangeBucket) && (weight ?? 0) > 0 &&
    !(legal.has("check") && action === "fold"),
  ) as Array<[RangeBucket, number]>;
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (total <= 0) return {
    action: legal.has("check") ? "check" :
      (legalActions[0] ?? "fold") as RangeBucket,
    weights: entries,
    total,
    randomUnit: 0,
    roll: 0,
  };
  const randomUnit = random();
  let roll = randomUnit * total;
  for (const [action, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return { action, weights: entries, total, randomUnit, roll: randomUnit * total };
  }
  return { action: entries.at(-1)![0], weights: entries, total, randomUnit, roll: randomUnit * total };
}

export function choosePreflopRangeDecision(
  context: BotDecisionContext,
  random: () => number,
): BotDecision {
  const profile = context.template.variables;
  const positionState = positionDetails(context);
  const position = positionState.position;
  const currentSituation = situation(context);
  const strengthState = handStrengthDetails(context.holeCards);
  const strength = strengthState.score;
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

  const baseWeights = { ...weights };
  const strong = currentSituation === "unopened" && strength >= openThreshold;
  const exploit = applyHeroExploit(weights, context, strong);
  const icm = applyIcmPolicy(exploit.weights, context, strong);
  weights = icm.weights;
  const selected = weightedChoice(weights, context.legalActions, random);
  const legalWeights = Object.fromEntries(selected.weights);
  const normalizedWeights: Partial<Record<RangeBucket, number>> = {};
  selected.weights.forEach(([action, weight]) => {
    normalizedWeights[action] = selected.total > 0 ? weight / selected.total : 0;
  });
  const trace: BotDecisionTrace = {
    traceVersion: BOT_TRACE_VERSION,
    policyId: `${context.template.id}:preflop:${position}:${currentSituation}`,
    profileId: context.template.id,
    street: "preflop",
    selectedAction: selected.action,
    stages: [
      traceStage(0, "raw-context", "Raw engine snapshot", {
        holeCards: context.holeCards.map((card) => `${card.rank}${card.suit}`),
        board: context.board.map((card) => `${card.rank}${card.suit}`),
        seat: context.seat,
        buttonSeat: context.buttonSeat,
        activePlayers: context.activePlayers,
        activeSeats: context.activeSeats,
        numSeats: context.numSeats,
        stack: context.stack,
        potBeforeAction: context.potBeforeAction,
        amountToCall: context.amountToCall,
        preflopRaises: context.preflopRaises,
        legalActions: context.legalActions,
        minimumBet: context.minimumBet,
        maximumBet: context.maximumBet,
      }, {}, {}),
      traceStage(1, "context", "Policy context", {
        holeCards: context.holeCards.map((card) => `${card.rank}${card.suit}`),
        board: context.board.map((card) => `${card.rank}${card.suit}`),
        seat: context.seat,
        buttonSeat: context.buttonSeat,
        activePlayers: context.activePlayers,
        activeSeats: context.activeSeats,
        numSeats: context.numSeats,
        stack: context.stack,
        potBeforeAction: context.potBeforeAction,
        amountToCall: context.amountToCall,
        preflopRaises: context.preflopRaises,
        legalActions: context.legalActions,
        minimumBet: context.minimumBet,
        maximumBet: context.maximumBet,
        profileVariables: context.template.variables,
        heroTendencies: context.heroTendencies ?? null,
        tournament: context.tournament ?? null,
      }, {}, {}),
      traceStage(2, "classification", "Range classification", {
        holeCards: context.holeCards.map((card) => `${card.rank}${card.suit}`),
        seat: context.seat,
        buttonSeat: context.buttonSeat,
        activePlayers: context.activePlayers,
        activeSeats: context.activeSeats,
        numSeats: context.numSeats,
        amountToCall: context.amountToCall,
        preflopRaises: context.preflopRaises,
      }, {
        handClassRules: "pair when ranks equal; suited suffix when suits match",
        rankInputs: strengthState.rankInputs,
        highRank: strengthState.high,
        lowRank: strengthState.low,
        pair: strengthState.pair,
        suited: strengthState.suited,
        gap: strengthState.gap,
        strengthBase: strengthState.base,
        pairBonus: strengthState.pairBonus,
        suitedBonus: strengthState.suitedBonus,
        gapBonus: strengthState.gapBonus,
        broadwayBonus: strengthState.broadwayBonus,
        strengthFormula: `${strengthState.base} + ${strengthState.pairBonus} + ${strengthState.suitedBonus} + ${strengthState.gapBonus} + ${strengthState.broadwayBonus}`,
        unclampedStrength: strengthState.unclamped,
        clockwiseSeats: positionState.clockwise,
        positionIndex: positionState.index,
        middlePoint: positionState.middlePoint,
        situationRules: ["preflopRaises >= 2 and amountToCall > 0 => facing-3bet", "amountToCall > 0 => facing-open", "otherwise => unopened"],
        openingThreshold: openThreshold,
        facingThreshold: defendThreshold,
        strong,
      }, {
        handClass: handClass(context.holeCards),
        handStrength: strength,
        position,
        situation: currentSituation,
        selectedRangeBranch: currentSituation,
      }),
      traceStage(3, "base-weights", "Profile base weights", {
        position,
        situation: currentSituation,
        profileId: context.template.id,
        inOpeningRange: strength >= openThreshold,
        inDefenseRange: strength >= defendThreshold,
        premiumFacingThreeBet: strength >= 78,
      }, {
        rangeBranch: currentSituation,
        profileOpenModifier: profileOpenModifier(profile.openFrequency),
        formulas: currentSituation === "unopened"
          ? { raise: "min(96, 55 + aggression * 0.45)", call: "max(2, callingStation * 0.18)" }
          : currentSituation === "facing-open"
            ? { fold: "foldToThreeBet / aggression branch", call: "30 + callingStation * 0.48 or passive branch", raise: "aggression * 0.5 + bluffFrequency * 0.16" }
            : { fold: "premium or non-premium 3-bet defense", call: "callingStation premium or non-premium branch", raise: "8 + aggression * 0.36, premium only" },
      }, { weights: baseWeights }),
      traceStage(4, "exploit", "Hero tendency adjustment", {
        beforeWeights: baseWeights,
        strategy: exploit.diagnostics.strategy,
        foldToBet: exploit.diagnostics.foldToBet,
        callFacingBet: exploit.diagnostics.callFacingBet,
        heroVpip: exploit.diagnostics.heroVpip,
        samples: exploit.diagnostics.samples,
      }, {
        sampleMinimum: 4,
        foldToBetThreshold: 0.65,
        callFacingBetThreshold: 0.6,
        activated: exploit.diagnostics.strategy !== "baseline",
        strong,
        multipliers: exploit.diagnostics.weightMultipliers,
      }, { afterWeights: exploit.weights }),
      traceStage(5, "icm", "Tournament pressure adjustment", {
        beforeWeights: exploit.weights,
        stage: icm.diagnostics.stage,
        pressure: icm.diagnostics.pressure,
        stackBb: icm.diagnostics.stackBb,
        averageStackBb: icm.diagnostics.averageStackBb,
        remainingPlayers: icm.diagnostics.remainingPlayers,
        paidPlaces: icm.diagnostics.paidPlaces,
      }, {
        bubbleDistance: icm.diagnostics.remainingPlayers - icm.diagnostics.paidPlaces,
        mediumStack: icm.diagnostics.stackBb > 12 && icm.diagnostics.stackBb < icm.diagnostics.averageStackBb * 1.35,
        shortStack: icm.diagnostics.stackBb <= 12,
        strong,
        multipliers: icm.diagnostics.weightMultipliers,
        sizingMultiplier: icm.diagnostics.sizingMultiplier,
      }, { afterWeights: icm.weights }),
      traceStage(6, "legal-filter", "Legal action filtering", {
        candidateWeights: weights,
        legalActions: context.legalActions,
      }, { removeIllegalAndZeroWeight: true }, {
        weights: legalWeights,
        totalWeight: selected.total,
      }),
      traceStage(7, "selection", "Weighted action selection", {
        randomUnit: selected.randomUnit,
        totalWeight: selected.total,
        normalizedWeights,
      }, {
        roll: selected.roll,
        firstCumulativeWeightReached: selected.action,
      }, {
        selectedAction: selected.action,
        selectedFrequency: selected.total > 0 ? (legalWeights[selected.action] ?? 0) / selected.total : 0,
      }),
    ],
  };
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
    return { action: "raise", amount: context.minimumBet, range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics, trace };
  }
  if (selected.action === "call") return { action: "call", range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics, trace };
  if (selected.action === "check") return { action: "check", range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics, trace };
  return { action: "fold", range: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics, trace };
}
