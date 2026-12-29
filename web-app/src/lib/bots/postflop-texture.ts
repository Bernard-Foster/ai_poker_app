import type { BotCard, BotDecision, BotDecisionContext } from "@/lib/bots/policy";
import { applyHeroExploit } from "@/lib/bots/exploits";
import { applyIcmPolicy } from "@/lib/bots/icm";
import { BOT_TRACE_VERSION, traceStage, type BotDecisionTrace } from "@/lib/bots/trace";

export const POSTFLOP_POLICY_VERSION = 1;

export type BoardTexture = "dry" | "connected" | "wet";
export type DrawClass = "none" | "backdoor" | "flush-draw" | "straight-draw" | "combo-draw";
export type MadeClass = "air" | "weak-pair" | "strong-pair" | "two-pair-plus";
export type PostflopBucket = "fold" | "check" | "call" | "bet" | "raise";

export type BotPostflopDiagnostics = {
  policyVersion: number;
  policyId: string;
  street: "flop" | "turn" | "river";
  boardTexture: BoardTexture;
  paired: boolean;
  monotone: boolean;
  straightPressure: boolean;
  draw: DrawClass;
  madeClass: MadeClass;
  selectedBucket: PostflopBucket;
  selectedFrequency: number;
  actionWeights: Partial<Record<PostflopBucket, number>>;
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

function clamp(value: number, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function currentHandStrengthDetails(holeCards: BotCard[], board: BotCard[]) {
  const cards = [...holeCards, ...board];
  const ranks = cards.map((card) => rankValues[card.rank] ?? 2);
  const suits = cards.map((card) => card.suit);
  const rankCounts = new Map<number, number>();
  const suitCounts = new Map<string, number>();
  ranks.forEach((rank) => rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1));
  suits.forEach((suit) => suitCounts.set(suit, (suitCounts.get(suit) ?? 0) + 1));
  const counts = [...rankCounts.values()].sort((left, right) => right - left);
  const maxSuit = Math.max(0, ...suitCounts.values());
  const high = Math.max(0, ...ranks);
  const boardHigh = Math.max(0, ...board.map((card) => rankValues[card.rank] ?? 2));
  const base = 8 + high * 1.9;
  const rankBonus = counts[0] >= 4 ? 55 : counts[0] >= 3 ? 44 : counts[0] >= 2 && counts[1] >= 2 ? 34 : counts[0] >= 2 ? 18 : 0;
  const flushBonus = maxSuit >= 4 ? 18 : 0;
  const boardPairBonus = holeCards.some((card) => (rankValues[card.rank] ?? 2) === boardHigh) ? 7 : 0;
  const overcardBonus = Math.max(0, ...holeCards.map((card) => rankValues[card.rank] ?? 2)) > boardHigh ? 4 : 0;
  const unclamped = base + rankBonus + flushBonus + boardPairBonus + overcardBonus;
  return {
    cards: cards.map((card) => `${card.rank}${card.suit}`),
    ranks,
    rankCounts: Object.fromEntries(rankCounts),
    suitCounts: Object.fromEntries(suitCounts),
    counts,
    maxSuit,
    high,
    boardHigh,
    base,
    rankBonus,
    flushBonus,
    boardPairBonus,
    overcardBonus,
    unclamped,
    score: clamp(unclamped),
  };
}

function classifyMadeHand(holeCards: BotCard[], board: BotCard[], strength: number): MadeClass {
  const boardRanks = board.map((card) => rankValues[card.rank] ?? 2);
  const allRanks = [...holeCards, ...board].map((card) => rankValues[card.rank] ?? 2);
  const counts = new Map<number, number>();
  allRanks.forEach((rank) => counts.set(rank, (counts.get(rank) ?? 0) + 1));
  if (strength >= 68 || [...counts.values()].some((count) => count >= 3) ||
    [...counts.values()].filter((count) => count >= 2).length >= 2) {
    return "two-pair-plus";
  }
  const pairedHole = holeCards.some((card) => boardRanks.includes(rankValues[card.rank] ?? 2));
  const pocketPair = holeCards[0]?.rank === holeCards[1]?.rank;
  if (pairedHole || pocketPair) return strength >= 48 ? "strong-pair" : "weak-pair";
  return "air";
}

export function classifyPostflopTexture(holeCards: BotCard[], board: BotCard[]) {
  const boardRanks = board.map((card) => rankValues[card.rank] ?? 2);
  const uniqueBoardRanks = [...new Set(boardRanks)].sort((left, right) => left - right);
  const suitCounts = new Map<string, number>();
  const allCards = [...holeCards, ...board];
  board.forEach((card) => suitCounts.set(card.suit, (suitCounts.get(card.suit) ?? 0) + 1));
  const paired = uniqueBoardRanks.length < boardRanks.length;
  const monotone = Math.max(0, ...suitCounts.values()) >= 3;
  let connectedPairs = 0;
  for (let index = 1; index < uniqueBoardRanks.length; index += 1) {
    if (uniqueBoardRanks[index] - uniqueBoardRanks[index - 1] <= 2) connectedPairs += 1;
  }
  const straightPressure = connectedPairs >= 2;
  const boardTexture: BoardTexture = monotone || connectedPairs >= 3
    ? "wet"
    : straightPressure || paired
      ? "connected"
      : "dry";
  const allSuitCounts = new Map<string, number>();
  allCards.forEach((card) => allSuitCounts.set(card.suit, (allSuitCounts.get(card.suit) ?? 0) + 1));
  const flushDraw = Math.max(...allSuitCounts.values()) === 4;
  const uniqueAllRanks = [...new Set(allCards.map((card) => rankValues[card.rank] ?? 2))];
  let straightDraw = false;
  for (const start of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const present = Array.from({ length: 5 }, (_, offset) => start + offset)
      .filter((rank) => uniqueAllRanks.includes(rank)).length;
    if (present === 4) straightDraw = true;
  }
  const draw: DrawClass = flushDraw && straightDraw
    ? "combo-draw"
    : flushDraw
      ? "flush-draw"
      : straightDraw
        ? "straight-draw"
        : board.length >= 3 && holeCards.some((card) => (suitCounts.get(card.suit) ?? 0) === 2)
          ? "backdoor"
          : "none";
  const strengthDetails = currentHandStrengthDetails(holeCards, board);
  const strength = strengthDetails.score;
  return {
    boardTexture,
    paired,
    monotone,
    straightPressure,
    draw,
    madeClass: classifyMadeHand(holeCards, board, strength),
    strength,
    details: {
      boardRanks,
      uniqueBoardRanks,
      boardSuitCounts: Object.fromEntries(suitCounts),
      connectedPairs,
      allCards: allCards.map((card) => `${card.rank}${card.suit}`),
      allSuitCounts: Object.fromEntries(allSuitCounts),
      uniqueAllRanks,
      flushDraw,
      straightDraw,
      backdoorCondition: board.length >= 3 && holeCards.some((card) => (suitCounts.get(card.suit) ?? 0) === 2),
      strength: strengthDetails,
    },
  };
}

function weightedChoice(
  weights: Partial<Record<PostflopBucket, number>>,
  legalActions: BotDecisionContext["legalActions"],
  random: () => number,
) {
  const legal = new Set<PostflopBucket>(legalActions as PostflopBucket[]);
  const entries = Object.entries(weights).filter(([action, weight]) =>
    legal.has(action as PostflopBucket) && (weight ?? 0) > 0 &&
    !(legal.has("check") && action === "fold"),
  ) as Array<[PostflopBucket, number]>;
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (total <= 0) return {
    action: legal.has("check") ? "check" :
      (legalActions[0] ?? "fold") as PostflopBucket,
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

export function choosePostflopDecision(
  context: BotDecisionContext,
  random: () => number,
): BotDecision {
  const variables = context.template.variables;
  const texture = classifyPostflopTexture(context.holeCards, context.board);
  const facingBet = context.amountToCall > 0;
  const potOdds = facingBet
    ? context.amountToCall / Math.max(1, context.potBeforeAction + context.amountToCall) * 100
    : 0;
  const drawStrength = texture.draw === "combo-draw" ? 24
    : texture.draw === "flush-draw" || texture.draw === "straight-draw" ? 16
      : texture.draw === "backdoor" ? 5
        : 0;
  const texturePenalty = texture.boardTexture === "wet" ? 9
    : texture.boardTexture === "connected" ? 5
      : 0;
  const strengthScore = clamp(texture.strength + drawStrength + variables.aggression / 12 - texturePenalty);
  const weights: Partial<Record<PostflopBucket, number>> = {};
  let exploitStrong = false;
  let continuationThreshold: number | null = null;
  let raiseThreshold: number | null = null;
  let betThreshold: number | null = null;

  if (facingBet) {
    const required = clamp(
      potOdds * 1.1 + 28 - variables.callingStation * 0.12 - drawStrength * 0.4,
      22,
      86,
    );
    const requiredRaiseThreshold = clamp(
      76 - variables.aggression * 0.18 - variables.thinValue * 0.08 - drawStrength * 0.12,
      42,
      82,
    );
    continuationThreshold = required;
    raiseThreshold = requiredRaiseThreshold;
    weights.fold = strengthScore < required
      ? Math.max(12, 96 - variables.callingStation * 0.42)
      : Math.max(2, variables.foldToThreeBet * 0.1);
    weights.call = strengthScore >= required
      ? Math.min(84, 28 + variables.callingStation * 0.6 + drawStrength)
      : Math.max(1, variables.callingStation * 0.14 + drawStrength * 0.45);
    weights.raise = strengthScore >= requiredRaiseThreshold
      ? Math.min(42, variables.aggression * 0.42 + variables.thinValue * 0.25 + drawStrength * 0.15)
      : texture.draw === "combo-draw" ? variables.bluffFrequency * 0.08 : 0;
    exploitStrong = strengthScore >= requiredRaiseThreshold;
  } else {
    const calculatedBetThreshold = clamp(
      58 - variables.aggression * 0.14 - variables.cBetFrequency * 0.08 + texturePenalty,
      28,
      72,
    );
    betThreshold = calculatedBetThreshold;
    weights.check = strengthScore >= calculatedBetThreshold
      ? Math.max(8, 72 - variables.aggression * 0.48)
      : Math.max(18, 76 - variables.bluffFrequency * 0.35);
    weights.bet = strengthScore >= calculatedBetThreshold
      ? Math.min(82, variables.aggression * 0.62 + variables.thinValue * 0.3)
      : Math.min(62, variables.bluffFrequency * (texture.boardTexture === "dry" ? 0.55 : 0.32));
    exploitStrong = strengthScore >= calculatedBetThreshold;
  }

  const baseWeights = { ...weights };
  const exploit = applyHeroExploit(weights, context, exploitStrong);
  const icm = applyIcmPolicy(exploit.weights, context, exploitStrong);
  const selected = weightedChoice(icm.weights, context.legalActions, random);
  const normalizedWeights: Partial<Record<PostflopBucket, number>> = {};
  selected.weights.forEach(([action, weight]) => {
    normalizedWeights[action] = selected.total > 0 ? weight / selected.total : 0;
  });
  const legalWeights = Object.fromEntries(selected.weights);
  const trace: BotDecisionTrace = {
    traceVersion: BOT_TRACE_VERSION,
    policyId: `${context.template.id}:${context.street}:postflop`,
    profileId: context.template.id,
    street: context.street,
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
        legalActions: context.legalActions,
        minimumBet: context.minimumBet,
        maximumBet: context.maximumBet,
        profileVariables: context.template.variables,
        heroTendencies: context.heroTendencies ?? null,
        tournament: context.tournament ?? null,
      }, {}, {}),
      traceStage(2, "classification", "Postflop classification and strength", {
        holeCards: context.holeCards.map((card) => `${card.rank}${card.suit}`),
        board: context.board.map((card) => `${card.rank}${card.suit}`),
      }, {
        boardRanks: texture.details.boardRanks,
        uniqueBoardRanks: texture.details.uniqueBoardRanks,
        boardSuitCounts: texture.details.boardSuitCounts,
        connectedPairs: texture.details.connectedPairs,
        pairedFormula: "uniqueBoardRanks.length < boardRanks.length",
        monotoneFormula: "max(board suit count) >= 3",
        textureFormula: "wet if monotone or connectedPairs >= 3; connected if straightPressure or paired; otherwise dry",
        allCards: texture.details.allCards,
        allSuitCounts: texture.details.allSuitCounts,
        uniqueAllRanks: texture.details.uniqueAllRanks,
        flushDraw: texture.details.flushDraw,
        straightDraw: texture.details.straightDraw,
        backdoorCondition: texture.details.backdoorCondition,
        strengthRankInputs: texture.details.strength.ranks,
        strengthRankCounts: texture.details.strength.rankCounts,
        strengthSuitCounts: texture.details.strength.suitCounts,
        strengthBase: texture.details.strength.base,
        rankBonus: texture.details.strength.rankBonus,
        flushBonus: texture.details.strength.flushBonus,
        boardPairBonus: texture.details.strength.boardPairBonus,
        overcardBonus: texture.details.strength.overcardBonus,
        strengthFormula: `${texture.details.strength.base} + ${texture.details.strength.rankBonus} + ${texture.details.strength.flushBonus} + ${texture.details.strength.boardPairBonus} + ${texture.details.strength.overcardBonus}`,
        unclampedStrength: texture.details.strength.unclamped,
        drawStrength,
        texturePenalty,
        aggressionComponent: variables.aggression / 12,
        adjustedStrengthFormula: `${texture.strength} + ${drawStrength} + ${variables.aggression / 12} - ${texturePenalty}`,
        potOddsFormula: `${context.amountToCall} / (${context.potBeforeAction} + ${context.amountToCall}) * 100`,
        potOddsPercent: potOdds,
        continuationThreshold,
        raiseThreshold,
        betThreshold,
      }, {
        boardTexture: texture.boardTexture,
        paired: texture.paired,
        monotone: texture.monotone,
        straightPressure: texture.straightPressure,
        draw: texture.draw,
        madeClass: texture.madeClass,
        rawHandStrength: texture.strength,
        strengthScore,
        facingBet,
        exploitStrong,
      }),
      traceStage(3, "base-weights", "Profile base weights", {
        facingBet,
        boardTexture: texture.boardTexture,
        draw: texture.draw,
        madeClass: texture.madeClass,
        exploitStrong,
      }, {
        formulas: facingBet
          ? { fold: "96 - callingStation * 0.42 or foldToThreeBet * 0.1", call: "28 + callingStation * 0.6 + drawStrength", raise: "aggression * 0.42 + thinValue * 0.25 + drawStrength * 0.15" }
          : { check: "72 - aggression * 0.48 or 76 - bluffFrequency * 0.35", bet: "aggression * 0.62 + thinValue * 0.3 or bluffFrequency * boardTexture factor" },
      }, { weights: baseWeights }),
      traceStage(4, "exploit", "Hero tendency adjustment", {
        beforeWeights: baseWeights,
        strategy: exploit.diagnostics.strategy,
        foldToBet: exploit.diagnostics.foldToBet,
        callFacingBet: exploit.diagnostics.callFacingBet,
        heroVpip: exploit.diagnostics.heroVpip,
        heroCBet: exploit.diagnostics.heroCBet,
        samples: exploit.diagnostics.samples,
      }, {
        sampleMinimum: 4,
        foldToBetThreshold: 0.65,
        callFacingBetThreshold: 0.6,
        activated: exploit.diagnostics.strategy !== "baseline",
        strong: exploitStrong,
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
        strong: exploitStrong,
        multipliers: icm.diagnostics.weightMultipliers,
        sizingMultiplier: icm.diagnostics.sizingMultiplier,
      }, { afterWeights: icm.weights }),
      traceStage(6, "legal-filter", "Legal action filtering", {
        candidateWeights: icm.weights,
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
        selectedFrequency: normalizedWeights[selected.action] ?? 0,
      }),
    ],
  };
  const diagnostics: BotPostflopDiagnostics = {
    policyVersion: POSTFLOP_POLICY_VERSION,
    policyId: `${context.template.id}:${context.street}:${texture.boardTexture}:${texture.draw}`,
    street: context.street as BotPostflopDiagnostics["street"],
    boardTexture: texture.boardTexture,
    paired: texture.paired,
    monotone: texture.monotone,
    straightPressure: texture.straightPressure,
    draw: texture.draw,
    madeClass: texture.madeClass,
    selectedBucket: selected.action,
    selectedFrequency: normalizedWeights[selected.action] ?? 0,
    actionWeights: normalizedWeights,
    handStrength: Math.round(texture.strength * 10) / 10,
    profileId: context.template.id,
  };
  const amount = selected.action === "bet" || selected.action === "raise"
    ? Math.round(Math.min(
        context.maximumBet,
        Math.max(
          context.minimumBet,
          context.potBeforeAction * clamp(0.24 + variables.aggression / 400, 0.24, 0.5),
        ),
      ))
    : undefined;
  return { action: selected.action, amount, postflop: diagnostics, exploit: exploit.diagnostics, icm: icm.diagnostics, trace };
}
