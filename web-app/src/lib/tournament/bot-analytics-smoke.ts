import assert from "node:assert/strict";
import { tournamentBotAnalytics } from "@/lib/tournament/bot-analytics";
import type { BotRangeDiagnostics } from "@/lib/bots/preflop-ranges";
import type { BotPostflopDiagnostics } from "@/lib/bots/postflop-texture";
import type { TournamentHandHistory, TournamentHistoryAction } from "@/lib/tournament/history";

function range(situation: BotRangeDiagnostics["situation"], position: BotRangeDiagnostics["position"] = "button"): BotRangeDiagnostics {
  return {
    rangeVersion: 1,
    rangeId: "test",
    handClass: "pair",
    position,
    situation,
    selectedBucket: situation === "unopened" ? "raise" : "call",
    selectedFrequency: 1,
    actionWeights: {},
    handStrength: 0.6,
    profileId: "balanced",
  };
}

function postflop(boardTexture: BotPostflopDiagnostics["boardTexture"] = "dry"): BotPostflopDiagnostics {
  return {
    policyVersion: 1,
    policyId: "test",
    street: "flop",
    boardTexture,
    paired: false,
    monotone: false,
    straightPressure: false,
    draw: "none",
    madeClass: "weak-pair",
    selectedBucket: "bet",
    selectedFrequency: 1,
    actionWeights: {},
    handStrength: 0.6,
    profileId: "balanced",
  };
}

function hand(id: string, actions: TournamentHistoryAction[]): TournamentHandHistory {
  return {
    id,
    tournamentId: "test",
    tableId: "table",
    handNumber: Number(id),
    level: 1,
    buttonSeat: 1,
    smallBlind: 10,
    bigBlind: 20,
    ante: 0,
    startedAt: `2026-01-${id.padStart(2, "0")}T00:00:00.000Z`,
    players: [{ seat: 1, name: "Bot", isHero: false, templateId: "balanced", startingStack: 1000, entryNumber: 1 }],
    actions,
    finalBoard: [],
    winners: [],
  };
}

const analytics = tournamentBotAnalytics([
  hand("1", [
    { sequence: 1, street: "preflop", type: "raise", player: "Bot", botRange: range("unopened") },
    { sequence: 2, street: "flop", type: "bet", player: "Bot", botPostflop: postflop() },
  ]),
  hand("2", [{ sequence: 1, street: "preflop", type: "fold", player: "Bot", botRange: range("unopened", "cutoff") }]),
  hand("3", [{ sequence: 1, street: "preflop", type: "raise", player: "Bot", botRange: range("facing-open") }]),
  hand("4", [{ sequence: 1, street: "preflop", type: "fold", player: "Bot", botRange: range("facing-3bet") }]),
]);

assert.equal(analytics.length, 1);
assert.equal(analytics[0].hands, 4);
assert.equal(analytics[0].vpip, 50);
assert.equal(analytics[0].pfr, 25);
assert.equal(analytics[0].threeBet, 100);
assert.equal(analytics[0].foldToThreeBet, 100);
assert.equal(analytics[0].cBet, 100);
assert.equal(analytics[0].positions.find((position) => position.position === "button")?.opportunities, 3);
console.log("bot analytics smoke passed");
