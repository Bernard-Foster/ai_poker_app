import assert from "node:assert/strict";
import { replayBotDecision } from "@/lib/tournament/bot-replay";
import type { TournamentHistoryAction } from "@/lib/tournament/history";
import { COMPLETE_TRACE_KINDS, type BotDecisionTraceStage, type BotTraceValue } from "@/lib/bots/trace";

const action: TournamentHistoryAction = {
  sequence: 7,
  street: "flop",
  type: "bet",
  player: "Nit-1",
  amount: 450,
  botRange: {
    rangeVersion: 1,
    rangeId: "nit:button:unopened",
    handClass: "AKs",
    position: "button",
    situation: "unopened",
    selectedBucket: "raise",
    selectedFrequency: 0.6,
    actionWeights: { raise: 0.6, call: 0.4 },
    handStrength: 87,
    profileId: "nit-1",
  },
  botPostflop: {
    policyVersion: 1,
    policyId: "nit:flop:dry:none",
    street: "flop",
    boardTexture: "dry",
    paired: false,
    monotone: false,
    straightPressure: false,
    draw: "none",
    madeClass: "strong-pair",
    selectedBucket: "bet",
    selectedFrequency: 0.7,
    actionWeights: { bet: 0.7, check: 0.3 },
    handStrength: 79,
    profileId: "nit-1",
  },
  botSizing: {
    sizingVersion: 1,
    policyId: "nit:flop:value:standard",
    intent: "value",
    street: "flop",
    potBeforeAction: 1_000,
    stackToPotRatio: 8,
    requestedAmount: 450,
    minimumAmount: 100,
    maximumAmount: 8_000,
    amount: 450,
    potFraction: 0.45,
    shortStack: false,
    allIn: false,
    profileId: "nit-1",
  },
  botExploit: {
    exploitVersion: 1,
    policyId: "nit:pressure-folds",
    strategy: "pressure-folds",
    samples: 5,
    foldToBet: 0.8,
    callFacingBet: 0.2,
    heroVpip: 0.25,
    heroCBet: 0.5,
    positionCBet: { button: { opportunities: 2, rate: 0.5 } },
    weightMultipliers: { bet: 1.25 },
    profileId: "nit-1",
  },
  botIcm: {
    icmVersion: 1,
    policyId: "nit:near-bubble",
    stage: "near-bubble",
    remainingPlayers: 22,
    paidPlaces: 20,
    stackBb: 28,
    averageStackBb: 34,
    pressure: 0.7,
    personalityAwareness: 72,
    weightMultipliers: { call: 0.8 },
    sizingMultiplier: 0.93,
    profileId: "nit-1",
  },
};

const replay = replayBotDecision(action);
assert(replay);
assert.equal(replay.steps.length, 5);
assert.equal(replay.profileId, "nit-1");
assert.equal(replay.source, "legacy-diagnostics");
assert(replay.defensiveRead.includes("pressure folds"));
const visible = JSON.stringify(replay);
assert(!visible.includes("AKs"));
assert(!visible.includes("handClass"));
assert(!visible.includes("handStrength"));
assert(visible.includes("Tournament pressure"));

const exactReplay = replayBotDecision({
  ...action,
  botTrace: {
    traceVersion: 2,
    policyId: "nit-1:flop:postflop",
    profileId: "nit-1",
    street: "flop",
    selectedAction: "bet",
    selectedAmount: 450,
    stages: COMPLETE_TRACE_KINDS.map((kind, sequence) => ({
      sequence,
      kind,
      label: kind.replaceAll("-", " "),
      inputs: (sequence === 0
        ? { holeCards: ["As", "Kh"], board: ["Ac", "8d", "3s"], potBeforeAction: 1000 }
        : sequence === 7
          ? { randomUnit: 0.42, normalizedWeights: { bet: 0.7, check: 0.3 } }
          : sequence === 8
            ? { baseRequestedAmount: 450, icmSizingMultiplier: 0.93 }
            : {}) as Record<string, BotTraceValue>,
      operations: (sequence === 7
        ? { roll: 42, totalWeight: 100 }
        : sequence === 8
          ? { formula: "450 * 0.93 = 419" }
          : {}) as Record<string, BotTraceValue>,
      outputs: (sequence === 7
        ? { selectedAction: "bet" }
        : sequence === 8
          ? { finalAmount: 450 }
          : {}) as Record<string, BotTraceValue>,
    } satisfies BotDecisionTraceStage)),
  },
});
assert(exactReplay);
assert.equal(exactReplay.source, "exact-trace");
assert.equal(exactReplay.steps.length, 11);
const exactVisible = JSON.stringify(exactReplay);
assert(exactVisible.includes("As"));
assert(exactVisible.includes("Kh"));
assert(exactVisible.includes("0.42"));
assert(exactVisible.includes("450 * 0.93 = 419"));

assert.equal(replayBotDecision({ sequence: 1, street: "flop", type: "check", player: "Nit-1" }), null);
console.log("bot replay smoke passed");
