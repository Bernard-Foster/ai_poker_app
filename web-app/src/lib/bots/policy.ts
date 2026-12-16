import type { BotTemplate } from "@/lib/bots/templates";
import type { BotRangeDiagnostics } from "@/lib/bots/preflop-ranges";
import { choosePreflopRangeDecision } from "@/lib/bots/preflop-ranges";
import type { BotPostflopDiagnostics } from "@/lib/bots/postflop-texture";
import { choosePostflopDecision } from "@/lib/bots/postflop-texture";
import { chooseBotSizing, type BotSizingDiagnostics } from "@/lib/bots/sizing";
import type { BotExploitDiagnostics, HeroTendencyState } from "@/lib/bots/exploits";
import type { BotIcmContext, BotIcmDiagnostics } from "@/lib/bots/icm";
import { BOT_TRACE_VERSION, traceStage, type BotDecisionTrace } from "@/lib/bots/trace";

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
  trace?: BotDecisionTrace;
};

export function chooseBotDecision(
  context: BotDecisionContext,
  random: () => number = Math.random,
): BotDecision {
  const canCheck = context.legalActions.includes("check");
  const canCall = context.legalActions.includes("call");
  if (context.stack <= 0) {
    const forcedAction = canCall ? "call" : canCheck ? "check" : undefined;
    if (forcedAction) {
      const contextStage = traceStage(0, "raw-context", "Raw engine snapshot", {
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
      }, {}, {});
      const bypass = { bypassWeightedPolicy: true, reason: "zero stack forced legal action" };
      return {
        action: forcedAction,
        trace: {
          traceVersion: BOT_TRACE_VERSION,
          policyId: `${context.template.id}:${context.street}:zero-stack`,
          profileId: context.template.id,
          street: context.street,
          selectedAction: forcedAction,
          stages: [
            contextStage,
            traceStage(1, "context", "Policy context", {
              holeCards: context.holeCards.map((card) => `${card.rank}${card.suit}`),
              board: context.board.map((card) => `${card.rank}${card.suit}`),
              seat: context.seat,
              buttonSeat: context.buttonSeat,
              activePlayers: context.activePlayers,
              activeSeats: context.activeSeats,
              numSeats: context.numSeats,
              preflopRaises: context.preflopRaises,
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
            traceStage(2, "classification", "Zero-stack classification bypass", {}, bypass, {}),
            traceStage(3, "base-weights", "Zero-stack base-weight bypass", {}, bypass, {}),
            traceStage(4, "exploit", "Zero-stack exploit bypass", {}, bypass, {}),
            traceStage(5, "icm", "Zero-stack ICM bypass", {}, bypass, {}),
            traceStage(6, "legal-filter", "Zero-stack legal filter", { legalActions: context.legalActions }, { removeIllegalAndZeroWeight: true }, { weights: { [forcedAction]: 1 }, totalWeight: 1 }),
            traceStage(7, "selection", "Zero-stack forced action", { stack: context.stack, legalActions: context.legalActions }, bypass, { selectedAction: forcedAction, selectedFrequency: 1 }),
            traceStage(8, "sizing", "No amount for forced action", { action: forcedAction }, { notApplicable: true, reason: "forced non-aggressive action" }, { finalAmount: null }),
          ],
        },
      };
    }
  }
  const decision = context.street === "preflop"
    ? choosePreflopRangeDecision(context, random)
    : choosePostflopDecision(context, random);
  if (decision.action !== "bet" && decision.action !== "raise") {
    if (decision.trace) {
      decision.trace.stages.push(traceStage(8, "sizing", "No amount for selected action", {
        action: decision.action,
      }, { notApplicable: true, reason: "selected action does not require a bet amount" }, {
        finalAmount: null,
      }));
    }
    return decision;
  }
  const sizing = chooseBotSizing(
    context,
    decision.range,
    decision.postflop,
    decision.icm?.sizingMultiplier ?? 1,
  );
  if (decision.trace) {
    decision.trace = {
      ...decision.trace,
      selectedAmount: sizing.amount,
      stages: [
        ...decision.trace.stages,
        traceStage(8, "sizing", "Exact amount construction", {
          action: decision.action,
          intent: sizing.intent,
          potBeforeAction: sizing.potBeforeAction,
          stack: context.stack,
          stackToPotRatio: sizing.stackToPotRatio,
          minimumAmount: sizing.minimumAmount,
          maximumAmount: sizing.maximumAmount,
          basePotFraction: sizing.basePotFraction ?? 0,
          baseRequestedAmount: sizing.baseRequestedAmount ?? sizing.requestedAmount,
          raiseFactor: sizing.raiseFactor ?? null,
          icmSizingMultiplier: sizing.icmSizingMultiplier ?? 1,
        }, {
          formula: sizing.raiseFactor === undefined
            ? `${sizing.baseRequestedAmount ?? sizing.requestedAmount} * ${sizing.icmSizingMultiplier ?? 1} = ${sizing.requestedAmount}`
            : `${context.amountToCall} * ${sizing.raiseFactor} * ${sizing.icmSizingMultiplier} = ${sizing.requestedAmount}`,
          clampMinimum: sizing.minimumAmount,
          clampMaximum: sizing.maximumAmount,
          shortStackAllIn: sizing.shortStack,
        }, {
          roundedRequested: sizing.requestedAmount,
          stackAdjustedRequest: sizing.stackAdjustedRequest ?? sizing.requestedAmount,
          finalAmount: sizing.amount,
          allIn: sizing.allIn,
        }),
      ],
    };
  }
  return { ...decision, amount: sizing.amount, sizing };
}
