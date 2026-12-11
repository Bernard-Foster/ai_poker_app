import type { TournamentHandHistory } from "@/lib/tournament/history";
import type {
  ReviewCard,
  ReviewTemplate,
} from "@/lib/reviews/templates";

function card(card: { rank: string; suit: string }): ReviewCard | null {
  const suit = {
    s: "♠",
    h: "♥",
    d: "♦",
    c: "♣",
  }[card.suit];
  return suit ? { rank: card.rank, suit: suit as ReviewCard["suit"] } : null;
}

export function historyToReviewTemplate(hand: TournamentHandHistory): ReviewTemplate {
  const hero = hand.players.find((player) => player.isHero);
  const heroCards = (hero?.holeCards ?? []).map(card).filter(
    (value): value is ReviewCard => value !== null,
  );
  const board = hand.finalBoard.map(card).filter(
    (value): value is ReviewCard => value !== null,
  );
  if (!hero || heroCards.length !== 2) {
    throw new Error(`Hand ${hand.handNumber}: Hero hole cards are unavailable.`);
  }
  const street = board.length === 5 ? "River" : board.length === 4 ? "Turn" : "Flop";
  const heroAction = [...hand.actions].reverse().find(
    (action) => action.player === hero.name && action.type !== "showdown" && action.type !== "deal",
  );
  const finalAction = heroAction?.type === "fold" ? "Fold" :
    heroAction?.amount ? `${heroAction.type[0].toUpperCase()}${heroAction.type.slice(1)} ${heroAction.amount}` :
      heroAction ? `${heroAction.type[0].toUpperCase()}${heroAction.type.slice(1)}` :
        "Review action";
  const winner = hand.winners.find((candidate) => candidate.name === hero.name);
  const prompt = heroAction ?
    `${hero.name} chose ${finalAction.toLowerCase()} on the ${street.toLowerCase()}.` :
    `Review the final ${street.toLowerCase()} decision.`;
  const pot = Math.max(
    0,
    ...hand.actions.map((action) => action.potBefore ?? 0),
  );

  return {
    id: hand.id,
    title: `Imported hand ${hand.handNumber}`,
    topic: "Imported tournament hand",
    goal: "Replay the recorded line and compare the actual decision with the available evidence.",
    difficulty: "intermediate",
    tableLabel: `RiverLab · ${hand.tableId}`,
    handLabel: `Hand #${hand.handNumber} · Level ${hand.level}`,
    street,
    seats: hand.players.map((player) => ({
      position: player.isHero ? "BB" : "CO",
      name: player.name,
      stackBb: Math.round((player.startingStack / hand.bigBlind) * 10) / 10,
      isHero: player.isHero,
    })),
    heroCards,
    board,
    effectiveStack: Math.min(...hand.players.map((player) => player.startingStack)),
    heroStack: hero?.startingStack ?? 0,
    decisions: {
      [street]: {
        pot,
        amountToCall: 0,
        prompt,
        heroEquity: 50,
        requiredEquity: 0,
        actions: [...new Set([finalAction, "Fold", "Compare line"])],
        recommendedAction: finalAction,
        coach: {
          lede: winner ? "The recorded line reached a winning result." : "Review the process, not only the result.",
          summary: "Imported RiverLab hands preserve the visible replay. Solver analysis requires a later range estimate.",
        },
      },
    },
    range: {
      summary: "Imported hand range has not been calculated yet.",
      source: "RiverLab hand history import",
      confidence: "low",
      isRangeSensitive: true,
      value: [],
      call: [],
      bluff: [],
      rationale: [
        "The importer preserves the actual Hero action and visible board.",
        "Opponents' hidden cards are intentionally unavailable unless shown at showdown.",
        "Run a separate range assumption before solver comparison.",
      ],
    },
    practiceFocus: "Separate the result from the quality of the recorded decision.",
  };
}

export function historyToReviewTemplates(hands: TournamentHandHistory[]) {
  const templates: ReviewTemplate[] = [];
  const errors: string[] = [];
  hands.forEach((hand) => {
    try {
      templates.push(historyToReviewTemplate(hand));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `Hand ${hand.handNumber}: conversion failed.`);
    }
  });
  return { templates, errors };
}
