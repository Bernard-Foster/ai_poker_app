import assert from "node:assert/strict";
import {
  assessDecision,
  type DecisionSnapshot,
} from "@/lib/tournament/grader";

function snapshot(
  overrides: Partial<DecisionSnapshot> = {},
): DecisionSnapshot {
  return {
    schemaVersion: 2,
    graderVersion: 1,
    tournamentId: "grader-smoke",
    tableId: "table-1",
    handNumber: 1,
    actionSequence: 1,
    street: "flop",
    board: [
      { rank: "A", suit: "s" },
      { rank: "7", suit: "h" },
      { rank: "2", suit: "d" },
    ],
    heroCards: [
      { rank: "A", suit: "c" },
      { rank: "K", suit: "c" },
    ],
    heroSeat: 0,
    buttonSeat: 0,
    heroPosition: "SB",
    smallBlind: 50,
    bigBlind: 100,
    ante: 0,
    activePlayers: 2,
    potBefore: 900,
    amountToCall: 100,
    raisesThisStreet: 1,
    checkedThisStreet: false,
    actionHistory: [
      { street: "flop", actor: 1, action: "bet", amount: 100 },
    ],
    legalActions: [
      { type: "fold" },
      { type: "call", minAmount: 100 },
      { type: "raise", minAmount: 300, maxAmount: 2_000 },
    ],
    players: [
      {
        seat: 0,
        name: "You",
        isHero: true,
        stack: 2_000,
        contribution: 100,
        streetContribution: 0,
        folded: false,
      },
      {
        seat: 1,
        name: "Bot 1",
        isHero: false,
        stack: 2_000,
        contribution: 200,
        streetContribution: 100,
        folded: false,
        templateId: "loose-aggressive-1",
        botType: "Loose Aggressive",
      },
    ],
    startedAt: "2026-12-12T00:00:00.000Z",
    ...overrides,
  };
}

const strongCall = assessDecision(snapshot(), "call", 100);
assert.equal(strongCall.grade, "good");
assert.equal(strongCall.referenceAction, "call");
assert(strongCall.evidence.some((line) => line.includes("not solver equity")));

const illegalCheck = assessDecision(snapshot(), "check");
assert.equal(illegalCheck.grade, "poor");
assert.equal(illegalCheck.confidence, "high");

const missingCards = assessDecision(snapshot({ heroCards: [] }), "fold");
assert.equal(missingCards.grade, "ungraded");
assert.equal(missingCards.requiresMoreData, true);

console.log("Decision grader smoke test passed.");
