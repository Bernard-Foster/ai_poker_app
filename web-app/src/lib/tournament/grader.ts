import type { PublicCard, TournamentAction } from "@/lib/tournament/engine";
import type { TournamentStreet } from "@/lib/tournament/history";

export const DECISION_GRADER_VERSION = 1;

export type DecisionLegalAction = {
  type: TournamentAction;
  minAmount?: number;
  maxAmount?: number;
};

export type DecisionSnapshotPlayer = {
  seat: number;
  name: string;
  isHero: boolean;
  stack: number;
  contribution: number;
  streetContribution: number;
  folded: boolean;
  templateId?: string;
  botType?: string;
};

export type DecisionSnapshotAction = {
  street: TournamentStreet;
  actor: number;
  action: "post" | "fold" | "check" | "call" | "bet" | "raise" | "all-in";
  amount: number;
};

export type DecisionSnapshot = {
  schemaVersion: 2;
  graderVersion: number;
  tournamentId: string;
  tableId: string;
  handNumber: number;
  actionSequence: number;
  street: TournamentStreet;
  board: PublicCard[];
  heroCards: PublicCard[];
  heroSeat: number;
  buttonSeat: number;
  heroPosition: string;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  activePlayers: number;
  potBefore: number;
  amountToCall: number;
  raisesThisStreet: number;
  checkedThisStreet: boolean;
  actionHistory: DecisionSnapshotAction[];
  legalActions: DecisionLegalAction[];
  players: DecisionSnapshotPlayer[];
  startedAt: string;
};

export type DecisionAssessment = {
  graderVersion: number;
  grade: "good" | "acceptable" | "poor" | "ungraded";
  gradeSource?: "heuristic" | "solver-provisional" | "solver";
  solverVersion?: number;
  confidence: "high" | "medium" | "low";
  actualAction: TournamentAction;
  actualAmount?: number;
  actualSolverAction?: string;
  referenceAction?: TournamentAction;
  referenceAmount?: number;
  referenceSolverAction?: string;
  actualActionEv?: number;
  bestActionEv?: number;
  evLoss?: number;
  evLossPotFraction?: number;
  opponentRange?: string;
  rangeSource?: string;
  evidence: string[];
  requiresMoreData?: boolean;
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

export function preflopHandStrength(cards: PublicCard[]) {
  if (cards.length !== 2) return 0;
  const [first, second] = cards.map((card) => rankValues[card.rank] ?? 2);
  const high = Math.max(first, second);
  const low = Math.min(first, second);
  const pair = first === second;
  const suited = cards[0].suit === cards[1].suit;
  const gap = high - low;
  let strength = 8 + high * 2.8 + low * 1.4;
  if (pair) strength += 18 + low * 1.2;
  if (suited) strength += 8;
  if (gap === 1) strength += 7;
  else if (gap === 2) strength += 3;
  else if (gap >= 5) strength -= 5;
  if (low >= 10 && high >= 11) strength += 9;
  return clamp(strength);
}

export function postflopHandStrength(cards: PublicCard[], board: PublicCard[]) {
  const allCards = [...cards, ...board];
  if (allCards.length < 5) return 0;
  const ranks = allCards.map((card) => rankValues[card.rank] ?? 2);
  const suits = allCards.map((card) => card.suit);
  const rankCounts = new Map<number, number>();
  const suitCounts = new Map<string, number>();
  ranks.forEach((rank) => rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1));
  suits.forEach((suit) => suitCounts.set(suit, (suitCounts.get(suit) ?? 0) + 1));
  const counts = [...rankCounts.values()].sort((left, right) => right - left);
  const maxSuit = Math.max(0, ...suitCounts.values());
  const high = Math.max(...ranks);
  const boardHigh = Math.max(...board.map((card) => rankValues[card.rank] ?? 2));
  let strength = 8 + high * 1.9;
  if (counts[0] >= 4) strength += 55;
  else if (counts[0] >= 3) strength += 44;
  else if (counts[0] >= 2 && counts[1] >= 2) strength += 34;
  else if (counts[0] >= 2) strength += 18;
  if (maxSuit >= 4) strength += 18;
  if (cards.some((card) => (rankValues[card.rank] ?? 2) === boardHigh)) strength += 7;
  if (Math.max(...cards.map((card) => rankValues[card.rank] ?? 2)) > boardHigh) strength += 4;
  return clamp(strength);
}

function positionThreshold(snapshot: DecisionSnapshot) {
  if (snapshot.activePlayers <= 2) return 56;
  const seatsAfterButton = (snapshot.heroSeat - snapshot.buttonSeat + snapshot.players.length) %
    snapshot.players.length;
  const normalized = seatsAfterButton / Math.max(1, snapshot.players.length - 1);
  return clamp(74 - normalized * 12, 62, 74);
}

export function assessDecision(
  snapshot: DecisionSnapshot,
  actualAction: TournamentAction,
  actualAmount?: number,
): DecisionAssessment {
  const legal = snapshot.legalActions.find((action) => action.type === actualAction);
  if (!legal) {
    return {
      graderVersion: DECISION_GRADER_VERSION,
      grade: "poor",
      gradeSource: "heuristic",
      confidence: "high",
      actualAction,
      actualAmount,
      evidence: ["The submitted action was not legal in the captured decision state."],
    };
  }

  if (snapshot.heroCards.length !== 2) {
    return {
      graderVersion: DECISION_GRADER_VERSION,
      grade: "ungraded",
      gradeSource: "heuristic",
      confidence: "low",
      actualAction,
      actualAmount,
      evidence: ["Hero cards are unavailable for reference evaluation."],
      requiresMoreData: true,
    };
  }

  const handStrength = snapshot.street === "preflop"
    ? preflopHandStrength(snapshot.heroCards)
    : postflopHandStrength(snapshot.heroCards, snapshot.board);
  const potOdds = snapshot.amountToCall > 0
    ? snapshot.amountToCall / Math.max(1, snapshot.potBefore + snapshot.amountToCall) * 100
    : 0;
  const canRaise = snapshot.legalActions.some((action) => action.type === "raise");
  const canBet = snapshot.legalActions.some((action) => action.type === "bet");
  const canCall = snapshot.legalActions.some((action) => action.type === "call");
  let referenceAction: TournamentAction;
  let referenceAmount: number | undefined;
  let evidence: string[];

  if (snapshot.street === "preflop" && snapshot.amountToCall === 0) {
    referenceAction = handStrength >= positionThreshold(snapshot) && canRaise
      ? "raise" : snapshot.legalActions.some((action) => action.type === "check")
        ? "check" : "fold";
    evidence = [
      `Preflop hand-strength score: ${Math.round(handStrength)}.`,
      `Position threshold: ${Math.round(positionThreshold(snapshot))}.`,
    ];
    referenceAmount = referenceAction === "raise"
      ? snapshot.legalActions.find((action) => action.type === "raise")?.minAmount
      : undefined;
  } else if (snapshot.amountToCall > 0) {
    const continueThreshold = clamp(potOdds * 0.95 + 25, 28, 76);
    referenceAction = handStrength >= continueThreshold && canCall ? "call" : "fold";
    evidence = [
      `Pot odds require ${potOdds.toFixed(1)}% to call.`,
      `Reference strength threshold: ${Math.round(continueThreshold)}; captured strength: ${Math.round(handStrength)}.`,
      "This version uses a deterministic heuristic score, not solver equity.",
    ];
    referenceAmount = referenceAction === "call"
      ? snapshot.legalActions.find((action) => action.type === "call")?.minAmount
      : undefined;
  } else if (handStrength >= 62 && (canBet || canRaise)) {
    referenceAction = canBet ? "bet" : "raise";
    referenceAmount = snapshot.legalActions.find((action) => action.type === referenceAction)?.minAmount;
    evidence = [
      `Strong captured hand score: ${Math.round(handStrength)}.`,
      "No bet is currently facing Hero.",
    ];
  } else {
    referenceAction = snapshot.legalActions.some((action) => action.type === "check")
      ? "check" : "fold";
    evidence = [
      `Captured hand score: ${Math.round(handStrength)}.`,
      "Reference policy prefers control without aggression below the betting threshold.",
    ];
  }

  const sameAction = actualAction === referenceAction;
  const amountDelta = actualAmount !== undefined && referenceAmount !== undefined
    ? Math.abs(actualAmount - referenceAmount) / Math.max(1, referenceAmount)
    : 0;
  const acceptable = sameAction && amountDelta <= 0.25 ||
    actualAction === "check" && referenceAction === "call" ||
    actualAction === "call" && referenceAction === "check";
  return {
    graderVersion: DECISION_GRADER_VERSION,
    grade: sameAction && amountDelta <= 0.1 ? "good" : acceptable ? "acceptable" : "poor",
    gradeSource: "heuristic",
    confidence: "low",
    actualAction,
    actualAmount,
    referenceAction,
    referenceAmount,
    evidence,
    requiresMoreData: true,
  };
}
