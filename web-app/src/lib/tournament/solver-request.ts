import type { PublicCard } from "@/lib/tournament/engine";
import type { DecisionSnapshot } from "@/lib/tournament/grader";

export type SolverRequest = {
  hero: string;
  opponentRange: string;
  board: string;
  pot: number;
  stacks: [number, number];
  iterations: number;
  seed: number;
  rootState: {
    actor: 0;
    stacks: [number, number];
    contributed: [number, number];
    invested: [number, number];
    pendingBet: number;
    raisesThisStreet: number;
    checked: boolean;
    heroPosition: string;
    smallBlind: number;
    bigBlind: number;
    ante: number;
    actionHistory: DecisionSnapshot["actionHistory"];
  };
};

function cardsToText(cards: PublicCard[]) {
  return cards.map((card) => `${card.rank}${card.suit}`).join("");
}

export function tournamentSnapshotToSolverRequest(
  snapshot: DecisionSnapshot,
  opponentRange: string,
  iterations = 10_000,
  seed = snapshot.actionSequence,
): SolverRequest {
  if (snapshot.schemaVersion !== 2) {
    throw new Error("Solver requests require a DecisionSnapshot schema v2 record.");
  }
  if (snapshot.activePlayers !== 2 || snapshot.players.length !== 2) {
    throw new Error("Solver v2 currently supports captured heads-up spots only.");
  }
  if (snapshot.heroCards.length !== 2) {
    throw new Error("The captured Hero hand must contain exactly two cards.");
  }
  const hero = snapshot.players.find((player) => player.isHero);
  const opponent = snapshot.players.find((player) => !player.isHero);
  if (!hero || !opponent || hero.folded || opponent.folded) {
    throw new Error("The captured spot must contain one non-folded Hero and opponent.");
  }
  const contributed: [number, number] = [
    hero.streetContribution,
    opponent.streetContribution,
  ];
  const invested: [number, number] = [hero.contribution, opponent.contribution];
  const stacks: [number, number] = [hero.stack, opponent.stack];
  const pendingBet = Math.max(...contributed);

  return {
    hero: cardsToText(snapshot.heroCards),
    opponentRange: opponentRange.trim(),
    board: cardsToText(snapshot.board),
    pot: snapshot.potBefore,
    stacks,
    iterations,
    seed,
    rootState: {
      actor: 0,
      stacks,
      contributed,
      invested,
      pendingBet,
      raisesThisStreet: snapshot.raisesThisStreet,
      checked: snapshot.checkedThisStreet,
      heroPosition: snapshot.heroPosition,
      smallBlind: snapshot.smallBlind,
      bigBlind: snapshot.bigBlind,
      ante: snapshot.ante,
      actionHistory: snapshot.actionHistory,
    },
  };
}
