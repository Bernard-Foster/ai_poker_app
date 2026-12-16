import type { BotDecisionContext, BotLegalAction } from "@/lib/bots/policy";

export const BOT_ICM_VERSION = 1;

export type BotIcmContext = {
  remainingPlayers: number;
  fieldSize: number;
  paidPlaces: number;
  stackBb: number;
  averageStackBb: number;
};

export type BotIcmDiagnostics = {
  icmVersion: number;
  policyId: string;
  stage: "field" | "near-bubble" | "in-the-money";
  remainingPlayers: number;
  paidPlaces: number;
  stackBb: number;
  averageStackBb: number;
  pressure: number;
  personalityAwareness: number;
  weightMultipliers: Partial<Record<BotLegalAction, number>>;
  sizingMultiplier: number;
  profileId: string;
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function applyIcmPolicy(
  weights: Partial<Record<BotLegalAction, number>>,
  context: BotDecisionContext,
  strong: boolean,
): {
  weights: Partial<Record<BotLegalAction, number>>;
  sizingMultiplier: number;
  diagnostics: BotIcmDiagnostics;
} {
  const tournament = context.tournament;
  const awareness = context.template.variables.icmAwareness / 100;
  const multipliers: Partial<Record<BotLegalAction, number>> = {};
  let stage: BotIcmDiagnostics["stage"] = "field";
  let pressure = 0;
  let sizingMultiplier = 1;

  if (tournament && tournament.fieldSize > 2) {
    const bubbleDistance = tournament.remainingPlayers - tournament.paidPlaces;
    stage = bubbleDistance <= 0 ? "in-the-money" : bubbleDistance <= 2 ? "near-bubble" : "field";
    const stagePressure = stage === "in-the-money" ? 0.7 : stage === "near-bubble" ? 1 : 0;
    const mediumStack = tournament.stackBb > 12 && tournament.stackBb < tournament.averageStackBb * 1.35;
    pressure = stagePressure * awareness * (mediumStack ? 1 : 0.65);

    if (pressure > 0 && !strong) {
      multipliers.fold = 1 + pressure * 0.12;
      multipliers.call = clamp(1 - pressure * 0.28, 0.72, 1);
      multipliers.bet = clamp(1 - pressure * 0.16, 0.84, 1);
      multipliers.raise = clamp(1 - pressure * 0.2, 0.8, 1);
      sizingMultiplier = clamp(1 - pressure * 0.1, 0.9, 1);
    }

    if (tournament.stackBb <= 12 && stage !== "field") {
      multipliers.fold = strong ? 0.85 : (multipliers.fold ?? 1) * 0.82;
      multipliers.call = clamp((multipliers.call ?? 1) * 0.88, 0.72, 1);
      multipliers.raise = clamp((multipliers.raise ?? 1) + 0.18 * (1 - awareness * 0.35), 1, 1.18);
      sizingMultiplier = Math.max(sizingMultiplier, 1.08);
    }
  }

  const adjusted = Object.fromEntries(Object.entries(weights).map(([action, weight]) => [
    action,
    (weight ?? 0) * (multipliers[action as BotLegalAction] ?? 1),
  ])) as Partial<Record<BotLegalAction, number>>;

  return {
    weights: adjusted,
    sizingMultiplier,
    diagnostics: {
      icmVersion: BOT_ICM_VERSION,
      policyId: `${context.template.id}:${stage}`,
      stage,
      remainingPlayers: tournament?.remainingPlayers ?? 0,
      paidPlaces: tournament?.paidPlaces ?? 0,
      stackBb: tournament?.stackBb ?? 0,
      averageStackBb: tournament?.averageStackBb ?? 0,
      pressure: Math.round(pressure * 1000) / 1000,
      personalityAwareness: context.template.variables.icmAwareness,
      weightMultipliers: multipliers,
      sizingMultiplier: Math.round(sizingMultiplier * 100) / 100,
      profileId: context.template.id,
    },
  };
}
