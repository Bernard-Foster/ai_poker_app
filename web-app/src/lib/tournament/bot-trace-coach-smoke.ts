import assert from "node:assert/strict";
import { COMPLETE_TRACE_KINDS, type BotDecisionTraceStage, type BotTraceValue } from "@/lib/bots/trace";
import { buildBotTraceCoachPrompt } from "@/lib/tournament/bot-trace-coach";
import type { TournamentHandHistory, TournamentHistoryAction } from "@/lib/tournament/history";

const hand: TournamentHandHistory = {
  id: "trace-coach-hand",
  tournamentId: "trace-coach",
  tableId: "table-1",
  handNumber: 7,
  level: 3,
  buttonSeat: 1,
  smallBlind: 100,
  bigBlind: 200,
  ante: 25,
  startedAt: "2026-12-19T00:00:00.000Z",
  completedAt: "2026-12-19T00:01:00.000Z",
  players: [
    { seat: 0, name: "You", isHero: true, startingStack: 5_000, endingStack: 4_800, holeCards: [{ rank: "A", suit: "c" }, { rank: "Q", suit: "c" }], entryNumber: 1 },
    { seat: 1, name: "Bot 1", isHero: false, templateId: "nit-1", botType: "Nit", startingStack: 1_200, endingStack: 1_400, holeCards: [{ rank: "J", suit: "d" }, { rank: "4", suit: "s" }], entryNumber: 1 },
  ],
  actions: [],
  finalBoard: [],
  winners: [{ seat: 1, name: "Bot 1", amountWon: 650 }],
};

const action: TournamentHistoryAction = {
  sequence: 4,
  street: "preflop",
  type: "raise",
  seat: 1,
  player: "Bot 1",
  amount: 1_200,
  botTrace: {
    traceVersion: 2,
    policyId: "nit-1:preflop:heads-up-button:facing-open",
    profileId: "nit-1",
    street: "preflop",
    selectedAction: "raise",
    selectedAmount: 1_200,
    stages: COMPLETE_TRACE_KINDS.map((kind, sequence) => ({
      sequence,
      kind,
      label: kind.replaceAll("-", " "),
      inputs: (sequence === 0 ? { holeCards: ["Jd", "4s"], board: [] } : {}) as Record<string, BotTraceValue>,
      operations: (sequence === 7 ? { roll: 12.5, firstCumulativeWeightReached: "raise" } : {}) as Record<string, BotTraceValue>,
      outputs: (sequence === 8 ? { finalAmount: 1_200 } : sequence === 10 ? { wonHand: true, amountWon: 650 } : {}) as Record<string, BotTraceValue>,
    } satisfies BotDecisionTraceStage)),
  },
};
hand.actions = [action];

const prompt = buildBotTraceCoachPrompt(hand, action);
assert.equal(prompt.promptVersion, 1);
assert(prompt.systemInstruction.includes("Never calculate or claim equity, EV, GTO, solver output"));
assert(prompt.systemInstruction.includes("FACT —"));
assert(prompt.userPrompt.includes("Jd"));
assert(prompt.userPrompt.includes("4s"));
assert(prompt.userPrompt.includes("RIVERLAB_TRACE_PAYLOAD_BEGIN"));
assert(prompt.userPrompt.includes('"traceVersion": 2'));
for (const kind of COMPLETE_TRACE_KINDS) {
  assert(prompt.userPrompt.includes(`\"kind\": \"${kind}\"`));
}
assert(prompt.userPrompt.includes('"actionHistory"'));
assert(prompt.userPrompt.includes('"selectedAmount": 1200'));
assert(prompt.userPrompt.includes('"winning"') === false);

assert.throws(
  () => buildBotTraceCoachPrompt(hand, { ...action, botTrace: undefined }),
  /requires an exact trace/,
);
assert.throws(
  () => buildBotTraceCoachPrompt(hand, {
    ...action,
    botTrace: { ...action.botTrace!, stages: action.botTrace!.stages.slice(0, 8) },
  }),
  /stages 0 through 10/,
);

console.log("bot trace coach prompt smoke passed");
