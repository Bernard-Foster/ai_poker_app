import assert from "node:assert/strict";
import {
  tournamentHistoryToText,
  type TournamentHandHistory,
} from "@/lib/tournament/history";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";
import { historyToReviewTemplates } from "@/lib/tournament/history-review";
import { tournamentProgress } from "@/lib/tournament/progress";

const hand: TournamentHandHistory = {
  id: "round-trip-hand",
  tournamentId: "tour-round-trip",
  tableId: "table-1",
  handNumber: 17,
  level: 3,
  buttonSeat: 1,
  smallBlind: 200,
  bigBlind: 400,
  ante: 400,
  startedAt: "2026-12-11T10:00:00.000Z",
  completedAt: "2026-12-11T10:01:00.000Z",
  players: [
    {
      seat: 0,
      name: "You",
      isHero: true,
      startingStack: 8_000,
      endingStack: 8_600,
      holeCards: [{ rank: "Q", suit: "s" }, { rank: "Q", suit: "d" }],
      entryNumber: 1,
    },
    {
      seat: 1,
      name: "Bot 1",
      isHero: false,
      startingStack: 7_500,
      endingStack: 6_900,
      holeCards: [{ rank: "T", suit: "c" }, { rank: "T", suit: "d" }],
      entryNumber: 1,
    },
  ],
  actions: [
    { sequence: 1, street: "preflop", type: "post", seat: 0, player: "You", amount: 400 },
    { sequence: 2, street: "preflop", type: "raise", seat: 1, player: "Bot 1", amount: 1_000 },
    { sequence: 3, street: "preflop", type: "call", seat: 0, player: "You", amount: 1_000 },
    { sequence: 4, street: "flop", type: "deal", board: [{ rank: "A", suit: "c" }, { rank: "7", suit: "h" }, { rank: "2", suit: "d" }] },
    { sequence: 5, street: "flop", type: "check", seat: 0, player: "You", potBefore: 2_000, actedAt: "2026-12-11T10:00:30.000Z", decisionMs: 5_000 },
    { sequence: 6, street: "flop", type: "bet", seat: 1, player: "Bot 1", amount: 800, botPostflop: {
      policyVersion: 1,
      policyId: "loose-aggressive:flop:dry:none",
      street: "flop",
      boardTexture: "dry",
      paired: false,
      monotone: false,
      straightPressure: false,
      draw: "none",
      madeClass: "weak-pair",
      selectedBucket: "bet",
      selectedFrequency: 0.42,
      actionWeights: { check: 0.58, bet: 0.42 },
      handStrength: 38.5,
      profileId: "loose-aggressive",
    } },
    { sequence: 7, street: "flop", type: "call", seat: 0, player: "You", amount: 800 },
    { sequence: 8, street: "turn", type: "deal", board: [{ rank: "A", suit: "c" }, { rank: "7", suit: "h" }, { rank: "2", suit: "d" }, { rank: "5", suit: "s" }] },
    { sequence: 9, street: "turn", type: "check", seat: 0, player: "You" },
    { sequence: 10, street: "turn", type: "check", seat: 1, player: "Bot 1" },
    { sequence: 11, street: "river", type: "deal", board: [{ rank: "A", suit: "c" }, { rank: "7", suit: "h" }, { rank: "2", suit: "d" }, { rank: "5", suit: "s" }, { rank: "Q", suit: "c" }] },
    { sequence: 12, street: "river", type: "bet", seat: 0, player: "You", amount: 1_200 },
    { sequence: 13, street: "river", type: "fold", seat: 1, player: "Bot 1" },
    { sequence: 14, street: "river", type: "showdown", board: [{ rank: "A", suit: "c" }, { rank: "7", suit: "h" }, { rank: "2", suit: "d" }, { rank: "5", suit: "s" }, { rank: "Q", suit: "c" }] },
  ],
  finalBoard: [{ rank: "A", suit: "c" }, { rank: "7", suit: "h" }, { rank: "2", suit: "d" }, { rank: "5", suit: "s" }, { rank: "Q", suit: "c" }],
  totalPot: 3_200,
  potResults: [{
    index: 0,
    label: "Main pot",
    amount: 3_200,
    winners: [{ seat: 0, name: "You", amountWon: 3_200, handName: "one pair" }],
  }],
  winners: [{ seat: 0, name: "You", amountWon: 3_200, handName: "one pair" }],
};

const botOnlyHand: TournamentHandHistory = {
  ...hand,
  id: "bot-only-round-trip-hand",
  players: hand.players.map((player, index) => ({
    ...player,
    name: `Bot ${index + 10}`,
    isHero: false,
    holeCards: undefined,
  })),
};
const text = `${tournamentHistoryToText(hand)}\n\n${tournamentHistoryToText(hand)}\n\n${tournamentHistoryToText(botOnlyHand)}`;
const parsed = parseRiverLabHistory(text);
assert.equal(parsed.errors.length, 0);
assert.equal(parsed.hands.length, 3);
assert.equal(parsed.hands[0].handNumber, 17);
assert.equal(parsed.hands[0].players.length, 2);
assert.equal(parsed.hands[0].players[0].holeCards?.length, 2);
assert.equal(parsed.hands[0].finalBoard.length, 5);
const parsedPostflop = parsed.hands[0].actions.find((action) => action.botPostflop);
assert.equal(parsedPostflop?.botPostflop?.policyVersion, 1);
assert.equal(parsedPostflop?.botPostflop?.selectedBucket, "bet");
assert(parsed.hands[0].actions.some((action) => action.type === "raise"));
assert.equal(parsed.hands[0].totalPot, 3_200);
assert.equal(parsed.hands[0].startedAt, hand.startedAt);
assert.equal(parsed.hands[0].completedAt, hand.completedAt);
assert.equal(parsed.hands[0].winners[0].handName, "one pair");
assert.deepEqual(parsed.hands[0].potResults, hand.potResults);
assert(tournamentHistoryToText(hand).includes("You win 3200"));
const parsedFlopCheck = parsed.hands[0].actions.find((action) =>
  action.street === "flop" && action.player === "You" && action.type === "check",
);
assert.equal(parsedFlopCheck?.potBefore, 2_000);
assert.equal(parsedFlopCheck?.decisionMs, 5_000);
assert.equal(parsedFlopCheck?.actedAt, "2026-12-11T10:00:30.000Z");

const reviews = historyToReviewTemplates(parsed.hands);
assert.equal(reviews.errors.length, 0);
assert.equal(reviews.templates.length, 3);
assert.equal(reviews.templates[0].street, "River");
assert.equal(reviews.templates[0].heroCards.length, 2);
assert.equal(reviews.templates[0].board.length, 5);
assert.equal(new Set(reviews.templates[0].seats.map((seat) => seat.position)).size, 2);
assert.deepEqual(
  Object.keys(reviews.templates[0].decisions),
  ["Preflop", "Flop", "Turn", "River"],
);
assert.equal(reviews.templates[2].heroCards.length, 0);
assert.equal(reviews.templates[2].seats.filter((seat) => seat.isHero).length, 1);
assert.equal(reviews.templates[0].result?.totalPot, 3_200);
assert.equal(reviews.templates[0].result?.winners[0].handName, "one pair");
assert.equal(reviews.templates[0].result?.showdown, true);
assert.equal(reviews.templates[0].result?.pots[0].label, "Main pot");
const progress = tournamentProgress(parsed.hands);
assert.equal(progress.hands, 2);
assert.equal(progress.decisions, 2);
assert.equal(progress.averageDecisionMs, 5_000);
assert.equal(progress.gradedDecisions, parsed.hands.flatMap((history) =>
  history.actions.filter((action) => action.assessment),
).length);
assert.equal(progress.streetPace.find((entry) => entry.street === "flop")?.averageMs, 5_000);
assert.equal(progress.streetPace.find((entry) => entry.street === "river")?.averageMs, null);
assert.deepEqual(
  progress.decisionSeries.map((point) => point.index),
  progress.decisionSeries.map((_, index) => index),
);
assert(progress.decisionSeries.every((point) => point.street.length > 0 && point.decisionMs >= 0));

const distinctPotHistory: TournamentHandHistory = {
  ...hand,
  id: "side-pot-round-trip",
  totalPot: 136,
  potResults: [
    {
      index: 0,
      label: "Main pot",
      amount: 72,
      winners: [{ seat: 1, name: "Bot 1", amountWon: 72, handName: "a straight" }],
    },
    {
      index: 1,
      label: "Side pot 1",
      amount: 64,
      winners: [{ seat: 0, name: "You", amountWon: 64, handName: "one pair" }],
    },
  ],
  winners: [
    { seat: 1, name: "Bot 1", amountWon: 72, handName: "a straight" },
    { seat: 0, name: "You", amountWon: 64, handName: "one pair" },
  ],
};
const distinctPotImport = parseRiverLabHistory(tournamentHistoryToText(distinctPotHistory));
assert.equal(distinctPotImport.errors.length, 0);
assert.deepEqual(distinctPotImport.hands[0].potResults, distinctPotHistory.potResults);

const invalid = parseRiverLabHistory("not a RiverLab file");
assert.equal(invalid.hands.length, 0);
assert(invalid.errors.length > 0);

console.log("RiverLab history parser smoke test passed.");
