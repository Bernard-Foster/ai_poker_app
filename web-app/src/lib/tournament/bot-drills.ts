import type { BotProfileStats } from "@/lib/tournament/bot-analytics";

const MIN_PREFLOP_SAMPLES = 8;
const MIN_POSTFLOP_SAMPLES = 5;

export type BotDrillRecommendation = {
  title: string;
  focus: string;
  reason: string;
  profileId: string;
  samples: number;
};

export function recommendBotDrill(profiles: BotProfileStats[]): BotDrillRecommendation | null {
  const sampled = profiles.filter((profile) => profile.preflopDecisions >= MIN_PREFLOP_SAMPLES);
  const candidates: Array<BotDrillRecommendation & { score: number }> = [];

  for (const profile of sampled) {
    if (profile.foldToThreeBetOpportunities >= MIN_POSTFLOP_SAMPLES && profile.foldToThreeBet >= 65) {
      candidates.push({
        title: "Pressure wide 3-bet folds",
        focus: "preflop pressure",
        reason: `${profile.profileId.replaceAll("-", " ")} folded ${profile.foldToThreeBet}% to 3-bets. Practice value-aware pressure without overextending.`,
        profileId: profile.profileId,
        samples: profile.foldToThreeBetOpportunities,
        score: profile.foldToThreeBet - 64,
      });
    }
    if (profile.vpip >= 40 && profile.pfr <= 18) {
      candidates.push({
        title: "Isolate passive callers",
        focus: "range selection",
        reason: `${profile.profileId.replaceAll("-", " ")} enters ${profile.vpip}% of hands but raises only ${profile.pfr}% preflop. Practice choosing isolation sizes and continuing hands.`,
        profileId: profile.profileId,
        samples: profile.preflopDecisions,
        score: profile.vpip - profile.pfr,
      });
    }
    if (profile.cBetOpportunities >= MIN_POSTFLOP_SAMPLES && profile.cBet >= 70) {
      candidates.push({
        title: "Float automatic c-bets",
        focus: "postflop defense",
        reason: `${profile.profileId.replaceAll("-", " ")} continuation-bets ${profile.cBet}% in eligible flop spots. Practice calls and delayed aggression on suitable boards.`,
        profileId: profile.profileId,
        samples: profile.cBetOpportunities,
        score: profile.cBet - 69,
      });
    }
    if (profile.cBetOpportunities >= MIN_POSTFLOP_SAMPLES && profile.cBet <= 35) {
      candidates.push({
        title: "Attack missing c-bets",
        focus: "flop initiative",
        reason: `${profile.profileId.replaceAll("-", " ")} continuation-bets only ${profile.cBet}% in eligible flop spots. Practice taking initiative when the preflop raiser checks.`,
        profileId: profile.profileId,
        samples: profile.cBetOpportunities,
        score: 36 - profile.cBet,
      });
    }
  }

  return candidates.sort((left, right) => right.score - left.score || right.samples - left.samples)[0] ?? null;
}
