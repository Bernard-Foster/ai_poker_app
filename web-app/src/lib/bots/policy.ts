import type { BotTemplate } from "@/lib/bots/templates";

export type BotCard = {
  rank: string;
  suit: string;
};

export type BotLegalAction = "fold" | "check" | "call" | "bet" | "raise";

export type BotDecisionContext = {
  template: BotTemplate;
  holeCards: BotCard[];
  board: BotCard[];
  street: "preflop" | "flop" | "turn" | "river";
  seat: number;
  buttonSeat: number;
  activePlayers: number;
  stack: number;
  potBeforeAction: number;
  amountToCall: number;
  legalActions: BotLegalAction[];
  minimumBet: number;
  maximumBet: number;
};

export type BotDecision = {
  action: BotLegalAction;
  amount?: number;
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

function preflopStrength(cards: BotCard[]) {
  if (cards.length < 2) return 0;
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
  return clamp(score, 0, 100);
}

function postflopStrength(holeCards: BotCard[], board: BotCard[]) {
  const allCards = [...holeCards, ...board];
  const ranks = allCards.map((card) => rankValues[card.rank] ?? 2);
  const suits = allCards.map((card) => card.suit);
  const rankCounts = new Map<number, number>();
  const suitCounts = new Map<string, number>();
  ranks.forEach((rank) => rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1));
  suits.forEach((suit) => suitCounts.set(suit, (suitCounts.get(suit) ?? 0) + 1));

  const counts = [...rankCounts.values()].sort((a, b) => b - a);
  const maxSuit = Math.max(0, ...suitCounts.values());
  const high = Math.max(...ranks);
  const boardHigh = Math.max(...board.map((card) => rankValues[card.rank] ?? 2));
  let score = 8 + high * 1.9;

  if (counts[0] >= 4) score += 55;
  else if (counts[0] >= 3) score += 44;
  else if (counts[0] >= 2 && counts[1] >= 2) score += 34;
  else if (counts[0] >= 2) score += 18;
  if (maxSuit >= 4) score += 18;
  if (holeCards.some((card) => (rankValues[card.rank] ?? 2) === boardHigh)) score += 7;
  if (Math.max(...holeCards.map((card) => rankValues[card.rank] ?? 2)) > boardHigh) score += 4;
  return clamp(score, 0, 100);
}

function relativePosition(context: BotDecisionContext) {
  if (context.activePlayers <= 2) return 50;
  const distance = (context.seat - context.buttonSeat + 12) % 12;
  return (distance / Math.max(1, 11)) * 100;
}

export function chooseBotDecision(
  context: BotDecisionContext,
  random: () => number = Math.random,
): BotDecision {
  const variables = context.template.variables;
  const strength = context.street === "preflop"
    ? preflopStrength(context.holeCards)
    : postflopStrength(context.holeCards, context.board);
  const position = relativePosition(context);
  const facingBet = context.amountToCall > 0;
  const potOdds = facingBet
    ? (context.amountToCall / Math.max(1, context.potBeforeAction + context.amountToCall)) * 100
    : 0;
  const stackBb = context.stack / Math.max(1, context.minimumBet || 1);
  const canCheck = context.legalActions.includes("check");
  const canCall = context.legalActions.includes("call");
  const canRaise = context.legalActions.includes("raise");
  const canBet = context.legalActions.includes("bet");
  if (context.stack <= 0) {
    if (canCall) return { action: "call" };
    if (canCheck) return { action: "check" };
  }
  const openingThreshold = clamp(
    78 - variables.openFrequency * 0.48 + (position - 50) * -0.13,
    25,
    82,
  );
  const aggressionBoost = variables.aggression / 8 - 6;
  const varianceJitter = (random() - 0.5) * variables.variance * 0.16;
  const strengthScore = clamp(strength + aggressionBoost + varianceJitter);

  if (context.street === "preflop" && !facingBet && canRaise) {
    if (strengthScore >= openingThreshold) {
      return { action: "raise", amount: context.minimumBet };
    }
    return { action: canCheck ? "check" : "fold" };
  }

  if (facingBet && canCall) {
    const requiredStrength = clamp(
      potOdds * 1.15 + 26 - variables.callingStation * 0.2 - variables.thinValue * 0.05,
      12,
      88,
    );
    const raiseThreshold = clamp(
      72 - variables.aggression * 0.16 - variables.bluffFrequency * 0.04,
      42,
      78,
    );

    if (strengthScore >= raiseThreshold && canRaise && random() * 100 < variables.aggression) {
      return { action: "raise", amount: context.minimumBet };
    }
    if (strengthScore >= requiredStrength) return { action: "call" };
    if (random() * 100 < variables.foldToThreeBet) return { action: "fold" };
    return { action: "call" };
  }

  if (canCheck) {
    const betThreshold = clamp(
      56 - variables.aggression * 0.2 - variables.cBetFrequency * 0.08,
      24,
      68,
    );
    if (canBet && (strengthScore >= betThreshold || random() * 100 < variables.bluffFrequency)) {
      const sizeFactor = clamp(0.22 + variables.aggression / 350, 0.22, 0.48);
      const amount = Math.round(
        Math.min(context.maximumBet, Math.max(context.minimumBet, context.potBeforeAction * sizeFactor, stackBb < 8 ? context.minimumBet : 0)),
      );
      return { action: "bet", amount };
    }
    return { action: "check" };
  }

  return { action: context.legalActions[0] ?? "fold" };
}
