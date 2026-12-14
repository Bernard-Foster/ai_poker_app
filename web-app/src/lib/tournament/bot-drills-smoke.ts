import assert from "node:assert/strict";
import type { BotProfileStats } from "@/lib/tournament/bot-analytics";
import { recommendBotDrill } from "@/lib/tournament/bot-drills";

const base: BotProfileStats = {
  profileId: "nit",
  hands: 10,
  preflopDecisions: 10,
  vpip: 25,
  pfr: 20,
  threeBet: 8,
  foldToThreeBet: 80,
  foldToThreeBetOpportunities: 5,
  cBet: 40,
  cBetOpportunities: 6,
  flopContinue: 50,
  wetBoardCall: 20,
  positions: [],
};

const recommendation = recommendBotDrill([base]);
assert.equal(recommendation?.title, "Pressure wide 3-bet folds");
assert.equal(recommendation?.samples, 5);
assert.equal(recommendBotDrill([{ ...base, preflopDecisions: 4 }]), null);
assert.equal(recommendBotDrill([{ ...base, foldToThreeBet: 20, cBet: 75, cBetOpportunities: 2 }]), null);
console.log("bot drills smoke passed");
