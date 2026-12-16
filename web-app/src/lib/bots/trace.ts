import type { BotLegalAction } from "@/lib/bots/policy";

export const BOT_TRACE_VERSION = 1;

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
  kind: "context" | "classification" | "base-weights" | "exploit" | "icm" | "legal-filter" | "selection" | "sizing";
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
