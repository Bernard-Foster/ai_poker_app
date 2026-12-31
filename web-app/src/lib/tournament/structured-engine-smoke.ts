import assert from "node:assert/strict";
import { tournamentHistoryToText } from "@/lib/tournament/history";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";
import { historyToReviewTemplates } from "@/lib/tournament/history-review";
import { tournamentProgress } from "@/lib/tournament/progress";
import { assertCompleteTrace, COMPLETE_TRACE_KINDS } from "@/lib/bots/trace";
import { tournamentSnapshotToSolverRequest } from "@/lib/tournament/solver-request";
import {
  distributePotAwards,
  StructuredTournamentEngine,
} from "@/lib/tournament/structured-engine";
import {
  findTournamentPreset,
  tournamentPresets,
} from "@/lib/tournament/structures";

for (const presetId of [
  "heads-up-drill",
  "classic-24",
  "dania-20-turbo",
  "dania-150-deep-stack",
]) {
  const preset = findTournamentPreset(presetId);
  assert(preset, `${presetId} preset is missing`);
  const engine = new StructuredTournamentEngine({
    id: `structured-${presetId}`,
    seed: 42,
    templateId: "loose-aggressive",
    preset,
  }, 1_700_000_000_000);
  engine.start(1_700_000_000_000);
  const snapshot = engine.snapshot(1_700_000_000_000);
  assert.equal(snapshot.fieldSize, preset.fieldSize);
  assert.equal(snapshot.smallBlind, preset.levels[0].smallBlind);
  assert.equal(snapshot.bigBlind, preset.levels[0].bigBlind);
  assert(snapshot.remainingPlayers <= preset.fieldSize);
  assert(snapshot.remainingPlayers > 0);
}

for (const preset of tournamentPresets) {
  const tableCount = Math.ceil(preset.fieldSize / preset.seatsPerTable);
  assert(tableCount >= 1 && tableCount <= 150);
}

const headsUpPreset = findTournamentPreset("heads-up-drill");
assert(headsUpPreset);
const historyEngine = new StructuredTournamentEngine({
  id: "history-smoke",
  seed: 1,
  templateId: "calling-station",
  preset: headsUpPreset,
}, 1_700_000_000_000);
const now = 1_700_000_000_000;
let decisionNow = now;
historyEngine.start(now);
let moves = 0;
while (moves < 100) {
  const snapshot = historyEngine.snapshot(decisionNow);
  if (snapshot.handComplete) break;
  if (!snapshot.awaitingHero) throw new Error("History smoke stalled.");
  const action = snapshot.legalActions.find(
    (candidate) => candidate.type === "check",
  ) ?? snapshot.legalActions.find(
    (candidate) => candidate.type === "call",
  ) ?? snapshot.legalActions[0];
  assert(action);
  decisionNow += 5_000;
  historyEngine.act(action.type, action.minAmount, decisionNow);
  moves += 1;
}
const hands = historyEngine.history();
assert.equal(hands.length, 1);
assert(hands[0].startedAt.endsWith("Z"));
assert(hands[0].completedAt?.endsWith("Z"));
assert(Date.parse(hands[0].completedAt!) >= Date.parse(hands[0].startedAt));
assert.equal(new Date(hands[0].startedAt).getUTCFullYear(), new Date(hands[0].completedAt!).getUTCFullYear());
const latestDecision = historyEngine.latestHeroDecision();
assert(latestDecision);
const solverUpgrade = {
  ...latestDecision.assessment,
  gradeSource: "solver" as const,
  solverVersion: 2,
  confidence: "high" as const,
  evLoss: 1.25,
};
assert(historyEngine.updateHeroDecisionAssessment(
  latestDecision.historyId,
  latestDecision.sequence,
  solverUpgrade,
));
assert(!historyEngine.updateHeroDecisionAssessment(
  latestDecision.historyId,
  latestDecision.sequence + 100,
  solverUpgrade,
));
const upgradedHands = historyEngine.history();
assert.equal(
  upgradedHands.find((hand) => hand.id === latestDecision.historyId)?.actions.find((action) =>
    action.sequence === latestDecision.sequence,
  )?.assessment?.gradeSource,
  "solver",
);
assert(hands[0].finalBoard.length >= 0);
assert.equal(hands[0].players.length, 2);
assert(hands[0].actions.every((action) => action.sequence > 0));
assert(hands[0].winners.length > 0);
assert(hands[0].actions.some((action) => action.player === "You" && action.decisionMs === 5_000));
assert(hands[0].actions.some((action) => action.player === "You" && !!action.actedAt));
const rangedBotAction = hands[0].actions.find((action) => action.botRange);
assert(rangedBotAction?.botRange);
assert.equal(rangedBotAction.botRange.rangeVersion, 1);
assert(rangedBotAction.botRange.handClass.length >= 2);
assert(rangedBotAction.botRange.position);
assert(rangedBotAction.botRange.situation);
assert(rangedBotAction.botTrace);
assert.equal(rangedBotAction.botTrace.traceVersion, 2);
assert.deepEqual(rangedBotAction.botTrace.stages.map((stage) => stage.kind), COMPLETE_TRACE_KINDS);
assert(assertCompleteTrace(rangedBotAction.botTrace));
assert(Array.isArray(rangedBotAction.botTrace.stages[2].inputs.holeCards));
assert(rangedBotAction.botTrace.stages[2].inputs.holeCards.length === 2);
assert(rangedBotAction.botTrace.stages[9].outputs.executedAction === rangedBotAction.type);
assert(rangedBotAction.botTrace.stages[10].outputs.totalPot !== undefined);
rangedBotAction.botSizing = {
  sizingVersion: 1,
  policyId: "calling-station:preflop:value:standard",
  intent: "value",
  street: rangedBotAction.street,
  potBeforeAction: rangedBotAction.potBefore ?? 50,
  stackToPotRatio: 20,
  requestedAmount: 100,
  minimumAmount: 50,
  maximumAmount: 1_000,
  amount: 100,
  potFraction: 2,
  shortStack: false,
  allIn: false,
  profileId: "calling-station",
};
rangedBotAction.botIcm = {
  icmVersion: 1,
  policyId: "calling-station:field",
  stage: "field",
  remainingPlayers: 24,
  paidPlaces: 4,
  stackBb: 25,
  averageStackBb: 25,
  pressure: 0,
  personalityAwareness: 15,
  weightMultipliers: {},
  sizingMultiplier: 1,
  profileId: "calling-station",
};
rangedBotAction.botExploit = {
  exploitVersion: 1,
  policyId: "calling-station:baseline",
  strategy: "baseline",
  samples: 0,
  foldToBet: 0,
  callFacingBet: 0,
  heroVpip: 0,
  heroCBet: 0,
  positionCBet: {},
  weightMultipliers: {},
  profileId: "calling-station",
};
const sizedBotAction = rangedBotAction;
assert.equal(sizedBotAction.botSizing?.sizingVersion, 1);
assert.equal(sizedBotAction.botExploit?.exploitVersion, 1);
assert.equal(sizedBotAction.botIcm?.icmVersion, 1);
const firstGradedAction = hands[0].actions.find((action) => action.player === "You" && action.snapshot);
assert(firstGradedAction?.snapshot?.legalActions.length);
assert(firstGradedAction?.snapshot?.players.some((player) => player.templateId));
const firstSolverRequest = tournamentSnapshotToSolverRequest(
  firstGradedAction.snapshot,
  "22+,A2s+,K9s+,QTs+,JTs,T9s,A5o+,KTo+",
  100,
  7,
);
assert.equal(firstSolverRequest.stacks.length, 2);
assert.deepEqual(firstSolverRequest.rootState.stacks, firstSolverRequest.stacks);
assert.equal(firstSolverRequest.rootState.actionHistory.length, firstGradedAction.snapshot.actionHistory.length);
assert(firstSolverRequest.rootState.smallBlind > 0);
assert(firstSolverRequest.rootState.bigBlind >= firstSolverRequest.rootState.smallBlind);
assert(firstGradedAction?.assessment);
assert.equal(firstGradedAction.snapshot.graderVersion, firstGradedAction.assessment.graderVersion);
assert.equal(
  hands[0].players.reduce((total, player) => total + player.startingStack, 0),
  hands[0].players.reduce((total, player) => total + (player.endingStack ?? 0), 0),
);
const exported = tournamentHistoryToText(hands[0]);
assert(exported.includes("RiverLab Hand"));
assert(exported.includes("BotRange:"));
assert(exported.includes("BotSizing:"));
assert(exported.includes("BotExploit:"));
assert(exported.includes("BotIcm:"));
assert(exported.includes("BotTrace:"));

const imported = parseRiverLabHistory(exported);
assert.equal(imported.errors.length, 0);
assert.equal(imported.hands.length, 1);
assert.deepEqual(
  imported.hands[0].actions.find((action) => action.botRange)?.botRange,
  rangedBotAction?.botRange,
);
assert.deepEqual(
  imported.hands[0].actions.find((action) => action.botSizing)?.botSizing,
  sizedBotAction?.botSizing,
);
assert.deepEqual(
  imported.hands[0].actions.find((action) => action.botExploit)?.botExploit,
  sizedBotAction?.botExploit,
);
assert.deepEqual(
  imported.hands[0].actions.find((action) => action.botIcm)?.botIcm,
  sizedBotAction?.botIcm,
);
assert.deepEqual(
  imported.hands[0].actions.find((action) => action.botTrace)?.botTrace,
  sizedBotAction?.botTrace,
);
assert.equal(imported.hands[0].totalPot, hands[0].totalPot);
assert.deepEqual(imported.hands[0].finalBoard, hands[0].finalBoard);
assert.deepEqual(imported.hands[0].winners, hands[0].winners);
const importedGradedAction = imported.hands[0].actions.find((action) => action.player === "You" && action.snapshot);
assert(importedGradedAction?.assessment);
assert.deepEqual(
  importedGradedAction.snapshot,
  JSON.parse(JSON.stringify(firstGradedAction.snapshot)),
);
assert.deepEqual(
  imported.hands[0].players.find((player) => player.isHero)?.holeCards,
  hands[0].players.find((player) => player.isHero)?.holeCards,
);
assert.deepEqual(
  imported.hands[0].players.map((player) => [player.name, player.holeCards, player.isHero]),
  hands[0].players.map((player) => [player.name, player.holeCards, player.isHero]),
);
assert(imported.hands[0].players.filter((player) => !player.isHero).every((player) =>
  player.holeCards?.length === 2,
));
const foldedBot = hands[0].players.find((player) =>
  !player.isHero && hands[0].actions.some((action) => action.player === player.name && action.type === "fold"),
);
if (foldedBot) {
  assert.deepEqual(
    imported.hands[0].players.find((player) => player.name === foldedBot.name)?.holeCards,
    foldedBot.holeCards,
  );
}
const originalPotActions = hands[0].actions.filter((action) =>
  action.type !== "post" && action.potBefore !== undefined,
);
assert.equal(
  imported.hands[0].actions.filter((action) => action.potBefore !== undefined).length,
  originalPotActions.length,
);
const reviews = historyToReviewTemplates(imported.hands);
assert.equal(reviews.errors.length, 0);
assert.equal(reviews.templates[0].result?.totalPot, hands[0].totalPot);
assert.deepEqual(reviews.templates[0].result?.winners, hands[0].winners);
assert.equal(
  reviews.templates[0].result?.players.filter((player) => !player.folded).length,
  hands[0].players.filter((player) =>
    !hands[0].actions.some((action) => action.player === player.name && action.type === "fold"),
  ).length,
);
const progress = tournamentProgress([hands[0]]);
const gradedHeroActions = hands[0].actions.filter((action) =>
  action.player === "You" && action.assessment,
);
assert.equal(progress.gradedDecisions, gradedHeroActions.length);
const upgradedProgress = tournamentProgress(upgradedHands);
assert.equal(upgradedProgress.gradeSources.solver, 1);
assert.equal(upgradedProgress.averageSolverEvLoss, 1.25);
assert.equal(
  progress.gradeRates.good + progress.gradeRates.acceptable +
    progress.gradeRates.poor + progress.gradeRates.ungraded,
  gradedHeroActions.length,
);

const foldEngine = new StructuredTournamentEngine({
  id: "history-fold-smoke",
  seed: 7,
  templateId: "calling-station",
  preset: headsUpPreset,
}, 1_700_000_000_000);
foldEngine.start(now);
const foldSnapshot = foldEngine.snapshot(now);
const foldAction = foldSnapshot.legalActions.find((candidate) =>
  candidate.type === "fold",
);
assert(foldAction);
foldEngine.act("fold", foldAction.minAmount, now);
const foldedHistory = foldEngine.history()[0];
assert(foldedHistory);
assert((foldedHistory.totalPot ?? 0) > 0);
assert(foldedHistory.winners[0].amountWon > 0);
assert.equal(
  foldedHistory.actions.find((action) => action.type === "fold")?.amount,
  undefined,
);
const foldedImport = parseRiverLabHistory(tournamentHistoryToText(foldedHistory));
assert.equal(foldedImport.errors.length, 0);
assert.equal(foldedImport.hands[0].totalPot, foldedHistory.totalPot);
assert.equal(
  historyToReviewTemplates(foldedImport.hands).templates[0].result?.showdown,
  false,
);

const allInEngine = new StructuredTournamentEngine({
  id: "heads-up-all-in-smoke",
  seed: 1,
  templateId: "calling-station",
  preset: headsUpPreset,
}, 1_700_000_000_000);
allInEngine.start(now);
const allInSnapshot = allInEngine.snapshot(now);
const allInAction = allInSnapshot.legalActions.find((candidate) =>
  candidate.type === "raise",
);
assert(allInAction?.maxAmount);
allInEngine.act(allInAction.type, allInAction.maxAmount, now + 1);
const afterAllIn = allInEngine.snapshot(now + 1);
assert(
  allInEngine.history()[0]?.actions.some((action) =>
    action.player === "You" && action.type === "raise" &&
    action.amount === allInAction.maxAmount,
  ) || afterAllIn.players.some((player) =>
    player.isHero && player.contribution === allInAction.maxAmount,
  ),
);
assert(afterAllIn.handComplete || afterAllIn.players.some((player) =>
  player.isHero && player.stack === 0,
));

const classicPreset = findTournamentPreset("classic-24");
assert(classicPreset);
const expiredTimerEngine = new StructuredTournamentEngine({
  id: "expired-timer-next-hand",
  seed: 7,
  templateId: "calling-station",
  preset: classicPreset,
}, 1_700_000_000_000);
expiredTimerEngine.start(now);
let expiredSnapshot = expiredTimerEngine.snapshot(now);
while (!expiredSnapshot.handComplete) {
  assert(expiredSnapshot.awaitingHero);
  const action = expiredSnapshot.legalActions.find((candidate) =>
    candidate.type === "check",
  ) ?? expiredSnapshot.legalActions.find((candidate) =>
    candidate.type === "call",
  ) ?? expiredSnapshot.legalActions[0];
  assert(action);
  expiredTimerEngine.act(action.type, action.minAmount, now);
  expiredSnapshot = expiredTimerEngine.snapshot(now);
}
const expiredChips = expiredSnapshot.chipsInPlay;
expiredTimerEngine.nextHand(now + classicPreset.levels[0].durationMinutes * 60_000 + 1);
expiredSnapshot = expiredTimerEngine.snapshot(now +
  classicPreset.levels[0].durationMinutes * 60_000 + 1);
assert.equal(expiredSnapshot.level, 2);
assert.equal(expiredSnapshot.handNumber, 2);
assert.equal(expiredSnapshot.chipsInPlay, expiredChips);

const mainPotAwards = distributePotAwards(72, [1], 0, 2);
const sidePotAwards = distributePotAwards(64, [0], 0, 2);
assert.equal(mainPotAwards.get(1), 72);
assert.equal(sidePotAwards.get(0), 64);
const oddMainPotAwards = distributePotAwards(73, [0, 1], 0, 2);
assert.equal(oddMainPotAwards.get(0), 36);
assert.equal(oddMainPotAwards.get(1), 37);

console.log("Structured tournament smoke test passed.");
