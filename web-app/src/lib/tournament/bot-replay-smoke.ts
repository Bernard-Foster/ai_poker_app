import assert from "node:assert/strict";
import { replayBotDecision } from "@/lib/tournament/bot-replay";
import type { TournamentHistoryAction } from "@/lib/tournament/history";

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
assert(replay.defensiveRead.includes("pressure folds"));
const visible = JSON.stringify(replay);
assert(!visible.includes("AKs"));
assert(!visible.includes("handClass"));
assert(!visible.includes("handStrength"));
assert(visible.includes("Tournament pressure"));

assert.equal(replayBotDecision({ sequence: 1, street: "flop", type: "check", player: "Nit-1" }), null);
console.log("bot replay smoke passed");
