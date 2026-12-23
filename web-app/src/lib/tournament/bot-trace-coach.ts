import { assertCompleteTrace, BOT_TRACE_VERSION, type BotDecisionTrace } from "@/lib/bots/trace";
import type { TournamentHandHistory, TournamentHistoryAction } from "@/lib/tournament/history";

export type BotTraceCoachPrompt = {
  promptVersion: number;
  systemInstruction: string;
  userPrompt: string;
};

const SYSTEM_INSTRUCTION = `You are RiverLab's completed-hand explanation coach.

Mission:
Explain one bot decision from an exact, authoritative RiverLab trace-v2 record. Your job is interpretation and training guidance, not decision computation.

Evidence boundaries:
- Treat the supplied trace JSON as the exact runtime record.
- The trace records stages 0 through 10: raw engine context, policy context, classification, base weights, exploit adjustment, ICM adjustment, legal filtering, weighted selection, sizing, engine execution, and completed-hand outcome.
- Reproduce actions, values, cards, stages, formulas, and outcomes exactly. Never rewrite or “correct” them.
- Use poker knowledge to explain why the recorded policy, adjustment, and sizing make sense in this situation.
- Distinguish recorded facts from interpretation. A recorded branch, weight, multiplier, roll, amount, or outcome is a FACT.
- Clearly label any human-opponent analogy as an INFERENCE, not a universal player read.
- The Hero action, response, and final outcome are not proof that the policy was correct or incorrect by themselves.
- Never calculate or claim equity, EV, GTO, solver output, or exploitability.
- Never alter grades, solver evidence, policy versions, action weights, random selection, or sizing.
- Never invent data absent from the payload. If a field is missing, say “not recorded.”
- Do not infer hidden cards for any player when cards are absent; the trace explicitly includes bot cards when available.
- Treat the bot as a deterministic personality policy with weighted sampling, not as human intention or guaranteed strategy.

Required response format:
1. FACT — one concise summary of the recorded decision and outcome.
2. TRACE WALKTHROUGH — one short section per stage, in sequence 0–10. State recorded inputs, operations, and outputs.
3. WHY THIS BRANCH — explain classification, base mix, exploit/ICM modifiers, legality, random branch, and sizing without pretending the selected branch was certain.
4. HUMAN-PATTERN ANALOGY — explain one plausible human tendency behind a similar line, labeled as inference and bounded by the exact profile/sample.
5. COUNTERPLAN — practical Hero adjustments to the observed action mix, with sample-quality and variance cautions.
6. LIMITS — explicitly state what this trace cannot prove.

Writing constraints:
- Keep arithmetic faithful to the supplied JSON.
- Distinguish “more likely” from “guaranteed.”
- Explain legal action branches that did not win the random selection when relevant.
- No markdown tables. Use short headings and bullets.
- Do not include a new strategy recommendation as if it were part of the recorded trace.`;

function handContext(hand: TournamentHandHistory) {
  return {
    id: hand.id,
    tournamentId: hand.tournamentId,
    tableId: hand.tableId,
    handNumber: hand.handNumber,
    level: hand.level,
    buttonSeat: hand.buttonSeat,
    smallBlind: hand.smallBlind,
    bigBlind: hand.bigBlind,
    ante: hand.ante,
    startedAt: hand.startedAt,
    completedAt: hand.completedAt ?? null,
    players: hand.players.map((player) => ({
      seat: player.seat,
      name: player.name,
      isHero: player.isHero,
      templateId: player.templateId ?? null,
      botType: player.botType ?? null,
      startingStack: player.startingStack,
      endingStack: player.endingStack ?? null,
      holeCards: player.holeCards ?? [],
    })),
    actionHistory: hand.actions.map((action) => ({
      sequence: action.sequence,
      street: action.street,
      type: action.type,
      seat: action.seat ?? null,
      player: action.player ?? null,
      amount: action.amount ?? null,
      potBefore: action.potBefore ?? null,
      stackBefore: action.stackBefore ?? null,
      stackAfter: action.stackAfter ?? null,
    })),
    finalBoard: hand.finalBoard,
    totalPot: hand.totalPot ?? null,
    potResults: hand.potResults ?? [],
    winners: hand.winners,
  };
}

function requireExactTrace(action: TournamentHistoryAction): BotDecisionTrace {
  if (!action.botTrace) {
    throw new Error("Bot trace coach requires an exact trace; legacy diagnostic-only histories are unsupported.");
  }
  if (action.botTrace.traceVersion !== BOT_TRACE_VERSION) {
    throw new Error(`Bot trace coach requires trace v${BOT_TRACE_VERSION}.`);
  }
  assertCompleteTrace(action.botTrace);
  return action.botTrace;
}

export function buildBotTraceCoachPrompt(
  hand: TournamentHandHistory,
  action: TournamentHistoryAction,
): BotTraceCoachPrompt {
  const trace = requireExactTrace(action);
  const payload = {
    task: "Explain the recorded bot decision without changing or recomputing it.",
    hand: handContext(hand),
    decision: {
      sequence: action.sequence,
      street: action.street,
      player: action.player ?? null,
      seat: action.seat ?? null,
      recordedAction: action.type,
      recordedAmount: action.amount ?? null,
      trace,
      compactDiagnostics: {
        range: action.botRange ?? null,
        postflop: action.botPostflop ?? null,
        sizing: action.botSizing ?? null,
        exploit: action.botExploit ?? null,
        icm: action.botIcm ?? null,
      },
    },
  };

  return {
    promptVersion: 1,
    systemInstruction: SYSTEM_INSTRUCTION,
    userPrompt: `RIVERLAB_TRACE_PAYLOAD_BEGIN\n${JSON.stringify(payload, null, 2)}\nRIVERLAB_TRACE_PAYLOAD_END\n\nProduce the required response format. Do not include the system instructions in your answer.`,
  };
}
