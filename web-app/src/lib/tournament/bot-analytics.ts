import type { TournamentHandHistory } from "@/lib/tournament/history";
import type { BotPositionGroup } from "@/lib/bots/preflop-ranges";

export type BotProfileStats = {
  profileId: string;
  hands: number;
  preflopDecisions: number;
  vpip: number;
  pfr: number;
  threeBet: number;
  foldToThreeBet: number;
  foldToThreeBetOpportunities: number;
  cBet: number;
  cBetOpportunities: number;
  flopContinue: number;
  wetBoardCall: number;
  positions: Array<{
    position: BotPositionGroup;
    opportunities: number;
    vpip: number;
    pfr: number;
    threeBet: number;
  }>;
};

type Counter = {
  hands: Set<string>;
  preflopDecisions: number;
  vpip: number;
  raiseFirstIn: number;
  preflopRaise: number;
  facingThreeBet: number;
  foldToThreeBet: number;
  flopCBetOpportunities: number;
  flopCBets: number;
  flopDecisions: number;
  flopContinues: number;
  wetBoardDecisions: number;
  wetBoardCalls: number;
  positions: Map<BotPositionGroup, {
    opportunities: number;
    vpip: number;
    pfr: number;
    threeBet: number;
    threeBetOpportunities: number;
  }>;
};

function counter(): Counter {
  return {
    hands: new Set(),
    preflopDecisions: 0,
    vpip: 0,
    raiseFirstIn: 0,
    preflopRaise: 0,
    facingThreeBet: 0,
    foldToThreeBet: 0,
    flopCBetOpportunities: 0,
    flopCBets: 0,
    flopDecisions: 0,
    flopContinues: 0,
    wetBoardDecisions: 0,
    wetBoardCalls: 0,
    positions: new Map(),
  };
}

function percent(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round(numerator / denominator * 1000) / 10 : 0;
}

export function tournamentBotAnalytics(history: TournamentHandHistory[]): BotProfileStats[] {
  const profiles = new Map<string, Counter>();

  for (const hand of history) {
    const playerNames = new Map(hand.players.filter((player) => !player.isHero && player.templateId).map((player) => [
      player.name,
      player.templateId!,
    ]));
    const preflopAggressors = new Set<string>();
    const profileIdsSeen = new Set<string>();

    for (const action of hand.actions) {
      if (!action.player || !playerNames.has(action.player)) continue;
      const profileId = playerNames.get(action.player)!;
      const data = profiles.get(profileId) ?? counter();
      profiles.set(profileId, data);
      profileIdsSeen.add(profileId);

      if (action.botRange) {
        data.preflopDecisions += 1;
        const position = data.positions.get(action.botRange.position) ?? {
          opportunities: 0,
          vpip: 0,
          pfr: 0,
          threeBet: 0,
          threeBetOpportunities: 0,
        };
        position.opportunities += 1;
        if (action.type === "call" || action.type === "raise") {
          data.vpip += 1;
          position.vpip += 1;
        }
        if (action.type === "raise") {
          data.preflopRaise += 1;
          if (action.botRange.situation === "unopened") {
            data.raiseFirstIn += 1;
            position.pfr += 1;
          }
          if (action.botRange.situation === "facing-open") position.threeBet += 1;
          preflopAggressors.add(action.player);
        }
        if (action.botRange.situation === "facing-open") position.threeBetOpportunities += 1;
        if (action.botRange.situation === "facing-3bet") {
          data.facingThreeBet += 1;
          if (action.type === "fold") data.foldToThreeBet += 1;
        }
        data.positions.set(action.botRange.position, position);
      }

      if (action.botPostflop) {
        if (action.botPostflop.street === "flop") {
          data.flopDecisions += 1;
          if (action.type === "call" || action.type === "bet" || action.type === "raise") {
            data.flopContinues += 1;
          }
          if (preflopAggressors.has(action.player) && action.botPostflop.boardTexture !== undefined) {
            data.flopCBetOpportunities += 1;
            if (action.type === "bet" || action.type === "raise") data.flopCBets += 1;
          }
        }
        if (action.botPostflop.boardTexture === "wet") {
          data.wetBoardDecisions += 1;
          if (action.type === "call") data.wetBoardCalls += 1;
        }
      }
    }

    profileIdsSeen.forEach((profileId) => profiles.get(profileId)?.hands.add(hand.id));
  }

  return [...profiles.entries()]
    .map(([profileId, data]) => ({
      profileId,
      hands: data.hands.size,
      preflopDecisions: data.preflopDecisions,
      vpip: percent(data.vpip, data.preflopDecisions),
      pfr: percent(data.raiseFirstIn, data.preflopDecisions),
      threeBet: percent(
        [...data.positions.values()].reduce((total, position) => total + position.threeBet, 0),
        [...data.positions.values()].reduce((total, position) => total + position.threeBetOpportunities, 0),
      ),
      foldToThreeBet: percent(data.foldToThreeBet, data.facingThreeBet),
      foldToThreeBetOpportunities: data.facingThreeBet,
      cBet: percent(data.flopCBets, data.flopCBetOpportunities),
      cBetOpportunities: data.flopCBetOpportunities,
      flopContinue: percent(data.flopContinues, data.flopDecisions),
      wetBoardCall: percent(data.wetBoardCalls, data.wetBoardDecisions),
      positions: [...data.positions.entries()].map(([position, values]) => ({
        position,
        opportunities: values.opportunities,
        vpip: percent(values.vpip, values.opportunities),
        pfr: percent(values.pfr, values.opportunities),
        threeBet: percent(values.threeBet, values.threeBetOpportunities),
      })).sort((left, right) => right.opportunities - left.opportunities),
    }))
    .sort((left, right) => right.preflopDecisions - left.preflopDecisions);
}
