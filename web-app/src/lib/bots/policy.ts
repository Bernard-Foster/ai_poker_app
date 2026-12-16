import type { BotTemplate } from "@/lib/bots/templates";
import type { BotRangeDiagnostics } from "@/lib/bots/preflop-ranges";
import { choosePreflopRangeDecision } from "@/lib/bots/preflop-ranges";
import type { BotPostflopDiagnostics } from "@/lib/bots/postflop-texture";
import { choosePostflopDecision } from "@/lib/bots/postflop-texture";
import { chooseBotSizing, type BotSizingDiagnostics } from "@/lib/bots/sizing";
import type { BotExploitDiagnostics, HeroTendencyState } from "@/lib/bots/exploits";
import type { BotIcmContext, BotIcmDiagnostics } from "@/lib/bots/icm";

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
  activeSeats: number[];
  numSeats: number;
  preflopRaises: number;
  stack: number;
  potBeforeAction: number;
  amountToCall: number;
  legalActions: BotLegalAction[];
  minimumBet: number;
  maximumBet: number;
  heroTendencies?: HeroTendencyState;
  tournament?: BotIcmContext;
};

export type BotDecision = {
  action: BotLegalAction;
  amount?: number;
  range?: BotRangeDiagnostics;
  postflop?: BotPostflopDiagnostics;
  sizing?: BotSizingDiagnostics;
  exploit?: BotExploitDiagnostics;
  icm?: BotIcmDiagnostics;
};

export function chooseBotDecision(
  context: BotDecisionContext,
  random: () => number = Math.random,
): BotDecision {
  const canCheck = context.legalActions.includes("check");
  const canCall = context.legalActions.includes("call");
  if (context.stack <= 0) {
    if (canCall) return { action: "call" };
    if (canCheck) return { action: "check" };
  }
  const decision = context.street === "preflop"
    ? choosePreflopRangeDecision(context, random)
    : choosePostflopDecision(context, random);
  if (decision.action !== "bet" && decision.action !== "raise") return decision;
  const sizing = chooseBotSizing(
    context,
    decision.range,
    decision.postflop,
    decision.icm?.sizingMultiplier ?? 1,
  );
  return { ...decision, amount: sizing.amount, sizing };
}
