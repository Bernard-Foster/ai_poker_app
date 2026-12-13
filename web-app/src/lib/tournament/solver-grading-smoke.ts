import assert from "node:assert/strict";
import type { DecisionAssessment, DecisionSnapshot } from "@/lib/tournament/grader";
import { solverAssessment, type SolverResult } from "@/lib/tournament/solver-grading";
import { solverRangeForBot } from "@/lib/tournament/solver-ranges";

const snapshot: DecisionSnapshot = {
  schemaVersion: 2,
  graderVersion: 1,
  tournamentId: "solver-grade-smoke",
  tableId: "table-1",
  handNumber: 1,
  actionSequence: 1,
  street: "turn",
  board: [
    { rank: "A", suit: "c" },
    { rank: "K", suit: "d" },
    { rank: "Q", suit: "h" },
    { rank: "9", suit: "s" },
  ],
  heroCards: [{ rank: "A", suit: "s" }, { rank: "A", suit: "h" }],
  heroSeat: 0,
  buttonSeat: 0,
  heroPosition: "SB",
  smallBlind: 25,
  bigBlind: 50,
  ante: 5,
  activePlayers: 2,
  potBefore: 200,
  amountToCall: 100,
  raisesThisStreet: 0,
  checkedThisStreet: false,
  actionHistory: [{ street: "turn", actor: 1, action: "bet", amount: 100 }],
  legalActions: [
    { type: "fold" },
    { type: "call", minAmount: 100 },
    { type: "raise", minAmount: 200, maxAmount: 900 },
  ],
  players: [
    {
      seat: 0,
      name: "You",
      isHero: true,
      stack: 900,
      contribution: 50,
      streetContribution: 0,
      folded: false,
    },
    {
      seat: 1,
      name: "Nit",
      isHero: false,
      stack: 900,
      contribution: 150,
      streetContribution: 100,
      folded: false,
      templateId: "nit",
    },
  ],
  startedAt: "2026-12-12T00:00:00.000Z",
};

const fallback: DecisionAssessment = {
  graderVersion: 1,
  grade: "acceptable",
  gradeSource: "heuristic",
  confidence: "low",
  actualAction: "call",
  actualAmount: 100,
  referenceAction: "call",
  referenceAmount: 100,
  evidence: ["Heuristic baseline."],
  requiresMoreData: true,
};

const converged: SolverResult = {
  solverVersion: 2,
  method: "external_sampling_cfr",
  strategy: [
    { action: "fold", frequency: 0.1, ev: -50 },
    { action: "call", frequency: 0.3, ev: 198 },
    { action: "raise-33", frequency: 0.4, ev: 200 },
    { action: "all-in", frequency: 0.2, ev: 170 },
  ],
  recommendedAction: "raise-33",
  bestActionEv: 200,
  quality: {
    diagnosticsVersion: 1,
    status: "converged",
    converged: true,
    sampledBestResponseGap: 2,
  },
};

const graded = solverAssessment(
  snapshot,
  "call",
  100,
  converged,
  "77+,AJs+,KQs,AQo+",
  "RiverLab neutral profile range (nit)",
  fallback,
);
assert.equal(graded.gradeSource, "solver");
assert.equal(graded.actualSolverAction, "call");
assert.equal(graded.referenceSolverAction, "raise-33");
assert.equal(graded.grade, "good");
assert.equal(graded.evLoss, 2);
assert.equal(graded.evLossPotFraction, 0.01);
assert.equal(graded.confidence, "high");

const preliminary = solverAssessment(
  snapshot,
  "call",
  100,
  { ...converged, quality: { ...converged.quality, converged: false, status: "preliminary" } },
  "77+,AJs+,KQs,AQo+",
  "RiverLab neutral profile range (nit)",
  fallback,
);
assert.equal(preliminary.gradeSource, "solver-provisional");
assert.equal(preliminary.confidence, "low");
assert(preliminary.requiresMoreData);
assert(preliminary.evidence.some((line) => line.includes("provisional")));

const unsupported = solverAssessment(
  snapshot,
  "call",
  100,
  { ...converged, strategy: [{ action: "fold", frequency: 1, ev: -50 }] },
  "77+,AJs+,KQs,AQo+",
  "RiverLab neutral profile range (nit)",
  fallback,
);
assert.equal(unsupported.gradeSource, "heuristic");
assert(unsupported.evidence.some((line) => line.includes("outside the current solver abstraction")));

const runtimeProfile = solverRangeForBot("loose-aggressive-1");
assert(runtimeProfile.source.includes("loose-aggressive"));
assert(runtimeProfile.range.includes("A2o+"));

console.log("Solver grading smoke test passed.");
