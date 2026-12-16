import type { BotDecisionContext } from "@/lib/bots/policy";
import type { BotPostflopDiagnostics } from "@/lib/bots/postflop-texture";
import type { BotRangeDiagnostics } from "@/lib/bots/preflop-ranges";

export const BOT_SIZING_VERSION = 1;

export type BotSizingDiagnostics = {
  sizingVersion: number;
  policyId: string;
  intent: "value" | "pressure" | "protection";
  street: BotDecisionContext["street"];
  potBeforeAction: number;
  stackToPotRatio: number;
  basePotFraction?: number;
  baseRequestedAmount?: number;
  icmSizingMultiplier?: number;
  raiseFactor?: number;
  requestedAmount: number;
  stackAdjustedRequest?: number;
  minimumAmount: number;
  maximumAmount: number;
  amount: number;
  potFraction: number;
  shortStack: boolean;
  allIn: boolean;
  profileId: string;
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function intentFor(
  context: BotDecisionContext,
  range?: BotRangeDiagnostics,
  postflop?: BotPostflopDiagnostics,
): BotSizingDiagnostics["intent"] {
  if (postflop) {
    if (postflop.madeClass === "two-pair-plus" || postflop.madeClass === "strong-pair") {
      return "value";
    }
    if (postflop.draw !== "none") return "pressure";
    if (postflop.madeClass === "weak-pair") return "protection";
    return "pressure";
  }
  return range && range.handStrength >= 62 ? "value" : "pressure";
}

export function chooseBotSizing(
  context: BotDecisionContext,
  range?: BotRangeDiagnostics,
  postflop?: BotPostflopDiagnostics,
  icmSizingMultiplier = 1,
): BotSizingDiagnostics {
  const minimum = Math.max(0, Math.round(context.minimumBet));
  const maximum = Math.max(minimum, Math.round(context.maximumBet));
  const pot = Math.max(1, context.potBeforeAction);
  const spr = context.stack / pot;
  const intent = intentFor(context, range, postflop);
  const aggression = context.template.variables.aggression / 100;
  const variance = context.template.variables.variance / 100;
  let potFraction: number;

  if (context.street === "preflop") {
    if (context.amountToCall > 0) {
      const raiseFactor = 2.5 + aggression * 0.6 + variance * 0.15;
      return finalize(context, intent, pot, spr, context.amountToCall * raiseFactor, minimum, maximum, icmSizingMultiplier, 0, raiseFactor);
    }
    potFraction = 0.44 + aggression * 0.08 + variance * 0.04;
  } else if (intent === "value") {
    potFraction = context.street === "river" ? 0.72 : 0.58;
    potFraction += aggression * 0.12;
  } else if (intent === "protection") {
    potFraction = context.street === "river" ? 0.48 : 0.42;
    potFraction += aggression * 0.08;
  } else {
    potFraction = context.street === "river" ? 0.68 : 0.46;
    potFraction += aggression * 0.1 + variance * 0.08;
  }

  const requested = pot * potFraction;
  return finalize(context, intent, pot, spr, requested, minimum, maximum, icmSizingMultiplier, potFraction);
}

function finalize(
  context: BotDecisionContext,
  intent: BotSizingDiagnostics["intent"],
  pot: number,
  spr: number,
  requested: number,
  minimum: number,
  maximum: number,
  icmSizingMultiplier: number,
  basePotFraction: number,
  raiseFactor?: number,
): BotSizingDiagnostics {
  const shortStack = spr <= 1.5;
  const roundedRequest = Math.max(minimum, Math.round(requested * icmSizingMultiplier));
  const stackAwareRequest = shortStack ? maximum : roundedRequest;
  const amount = clamp(stackAwareRequest, minimum, maximum);
  return {
    sizingVersion: BOT_SIZING_VERSION,
    policyId: `${context.template.id}:${context.street}:${intent}:${shortStack ? "short" : "standard"}`,
    intent,
    street: context.street,
    potBeforeAction: context.potBeforeAction,
    stackToPotRatio: Math.round(spr * 100) / 100,
    basePotFraction,
    baseRequestedAmount: requested,
    icmSizingMultiplier,
    raiseFactor,
    requestedAmount: roundedRequest,
    stackAdjustedRequest: stackAwareRequest,
    minimumAmount: minimum,
    maximumAmount: maximum,
    amount,
    potFraction: Math.round(amount / pot * 100) / 100,
    shortStack: shortStack,
    allIn: amount >= maximum && maximum > 0,
    profileId: context.template.id,
  };
}
