import type { BotLegalAction } from "@/lib/bots/policy";

export const BOT_TRACE_VERSION = 2;

export type BotTraceValue =
  | string
  | number
  | boolean
  | null
  | BotTraceValue[]
  | { [key: string]: BotTraceValue };

export type BotTraceWeights = Partial<Record<BotLegalAction, number>>;

export type BotDecisionTraceStage = {
  sequence: number;
  kind: "raw-context" | "context" | "classification" | "base-weights" | "exploit" | "icm" | "legal-filter" | "selection" | "sizing" | "execution" | "outcome";
  label: string;
  inputs: Record<string, BotTraceValue>;
  operations: Record<string, BotTraceValue>;
  outputs: Record<string, BotTraceValue>;
};

export type BotDecisionTrace = {
  traceVersion: number;
  policyId: string;
  profileId: string;
  street: "preflop" | "flop" | "turn" | "river";
  selectedAction: BotLegalAction;
  selectedAmount?: number;
  stages: BotDecisionTraceStage[];
};

export const COMPLETE_TRACE_KINDS: BotDecisionTraceStage["kind"][] = [
  "raw-context",
  "context",
  "classification",
  "base-weights",
  "exploit",
  "icm",
  "legal-filter",
  "selection",
  "sizing",
  "execution",
  "outcome",
];

export function appendTraceStage(trace: BotDecisionTrace, stage: BotDecisionTraceStage) {
  trace.stages = [...trace.stages.filter((candidate) => candidate.sequence !== stage.sequence), stage]
    .sort((left, right) => left.sequence - right.sequence);
}

export function isCompleteTrace(trace: BotDecisionTrace) {
  return trace.stages.length === COMPLETE_TRACE_KINDS.length &&
    COMPLETE_TRACE_KINDS.every((kind, sequence) =>
      trace.stages[sequence]?.sequence === sequence && trace.stages[sequence]?.kind === kind,
    );
}

export function assertCompleteTrace(trace: BotDecisionTrace) {
  if (trace.traceVersion < BOT_TRACE_VERSION || !isCompleteTrace(trace)) {
    throw new Error(`Trace version ${BOT_TRACE_VERSION} must contain lifecycle stages 0 through 10 in order.`);
  }
  return true;
}

export function traceStage(
  sequence: number,
  kind: BotDecisionTraceStage["kind"],
  label: string,
  inputs: Record<string, BotTraceValue>,
  operations: Record<string, BotTraceValue>,
  outputs: Record<string, BotTraceValue>,
): BotDecisionTraceStage {
  return { sequence, kind, label, inputs, operations, outputs };
}
