import { z } from "zod";
import type { TournamentHandHistory, TournamentHistoryAction } from "@/lib/tournament/history";
import { buildBotTraceCoachPrompt } from "@/lib/tournament/bot-trace-coach";

const MAX_BODY_BYTES = 256 * 1024;

export const botTraceCoachRequestSchema = z.object({
  hand: z.custom<TournamentHandHistory>((value) =>
    typeof value === "object" && value !== null && "id" in value && "actions" in value,
  ),
  actionSequence: z.int().positive(),
  dryRun: z.boolean().optional().default(false),
});

export type BotTraceCoachRequest = z.infer<typeof botTraceCoachRequestSchema>;

export function parseBotTraceCoachBody(rawBody: string) {
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    throw new Error("PAYLOAD_TOO_LARGE");
  }
  let input: unknown;
  try {
    input = JSON.parse(rawBody || "null");
  } catch {
    throw new Error("INVALID_TRACE_COACH_REQUEST");
  }
  const parsed = botTraceCoachRequestSchema.safeParse(input);
  if (!parsed.success) throw new Error("INVALID_TRACE_COACH_REQUEST");
  return parsed.data;
}

export function promptFromBotTraceCoachRequest(input: BotTraceCoachRequest) {
  const action = input.hand.actions.find((candidate: TournamentHistoryAction) =>
    candidate.sequence === input.actionSequence,
  );
  if (!action || !action.player || !action.botTrace) {
    throw new Error("TRACE_ACTION_NOT_FOUND");
  }
  return {
    prompt: buildBotTraceCoachPrompt(input.hand, action),
    action,
  };
}
