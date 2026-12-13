import type { TournamentHandHistory } from "@/lib/tournament/history";
import type {
  ReviewCard,
  ReviewPosition,
  ReviewStreet,
  ReviewTemplate,
} from "@/lib/reviews/templates";
import { evaluateMadeHand } from "@/lib/tournament/hand-results";

function card(card: { rank: string; suit: string }): ReviewCard | null {
  const suit = {
    s: "♠",
    h: "♥",
    d: "♦",
    c: "♣",
  }[card.suit];
  return suit ? { rank: card.rank, suit: suit as ReviewCard["suit"] } : null;
}

const streetOrder: ReviewStreet[] = ["Preflop", "Flop", "Turn", "River"];

function reviewStreet(street: string): ReviewStreet {
  return `${street[0].toUpperCase()}${street.slice(1)}` as ReviewStreet;
}

function tablePositions(playerCount: number): ReviewPosition[] {
  if (playerCount <= 2) return ["BTN", "BB"];
  if (playerCount === 3) return ["BTN", "SB", "BB"];
  if (playerCount === 4) return ["BTN", "SB", "BB", "CO"];
  if (playerCount === 5) return ["BTN", "SB", "BB", "UTG", "CO"];
  if (playerCount === 6) return ["BTN", "SB", "BB", "UTG", "MP", "CO"];
  if (playerCount === 7) return ["BTN", "SB", "BB", "UTG", "UTG+1", "MP", "CO"];
  if (playerCount === 8) return ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "MP", "CO"];
  if (playerCount === 9) return ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "MP", "HJ", "CO"];
  return ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "MP", "LJ", "HJ", "CO"];
}

export function historyToReviewTemplate(hand: TournamentHandHistory): ReviewTemplate {
  const hero = hand.players.find((player) => player.isHero) ??
    hand.players.find((player) => hand.winners.some((winner) =>
      winner.seat === player.seat,
    )) ?? hand.players[0];
  const heroCards = (hero?.holeCards ?? []).map(card).filter(
    (value): value is ReviewCard => value !== null,
  );
  const board = hand.finalBoard.map(card).filter(
    (value): value is ReviewCard => value !== null,
  );
  if (!hero) {
    throw new Error(`Hand ${hand.handNumber}: no players were found.`);
  }
  const street = board.length === 5 ? "River" : board.length === 4 ? "Turn" : board.length === 3 ? "Flop" : "Preflop";
  const availableStreets = streetOrder.slice(0, streetOrder.indexOf(street) + 1);
  const winner = hand.winners.find((candidate) => candidate.name === hero.name);
  const positions = tablePositions(hand.players.length);
  const positionsBySeat = new Map(
    hand.players.map((_, index) => [
      hand.players[index].seat,
      positions[(hand.players[index].seat - hand.buttonSeat + hand.players.length) % hand.players.length],
    ]),
  );
  const totalPot = hand.totalPot ?? hand.winners.reduce(
    (total, candidate) => total + candidate.amountWon,
    0,
  );
  const decisions = Object.fromEntries(availableStreets.map((reviewStreetName) => {
    const heroAction = [...hand.actions].reverse().find((action) =>
      action.player === hero.name &&
      reviewStreet(action.street) === reviewStreetName &&
      action.type !== "showdown" &&
      action.type !== "deal" &&
      action.type !== "post",
    );
    const finalAction = heroAction?.type === "fold" ? "Fold" :
      heroAction?.amount ? `${heroAction.type[0].toUpperCase()}${heroAction.type.slice(1)} ${heroAction.amount}` :
        heroAction ? `${heroAction.type[0].toUpperCase()}${heroAction.type.slice(1)}` :
          "Continue replay";
    const streetActions = hand.actions.filter((action) =>
      reviewStreet(action.street) === reviewStreetName,
    );
    const recordedPots = streetActions.flatMap((action) =>
      action.potBefore === undefined ? [] : [action.potBefore],
    );
    const pot = recordedPots.length > 0
      ? Math.max(0, ...recordedPots)
      : reviewStreetName === street ? totalPot : 0;
    return [reviewStreetName, {
      pot,
      amountToCall: heroAction?.type === "call" ? heroAction.amount ?? 0 : 0,
      prompt: heroAction ?
        `${hero.name} chose ${finalAction.toLowerCase()} on the ${reviewStreetName.toLowerCase()}.` :
        `Replay ${reviewStreetName.toLowerCase()} and continue to the next recorded street.`,
      heroEquity: 50,
      requiredEquity: 0,
      actions: [...new Set([finalAction, ...(heroAction ? ["Compare line"] : [])])],
      recommendedAction: finalAction,
      coach: {
        lede: winner ? "The recorded line reached a winning result." : "Review the process, not only the result.",
        summary: "Imported RiverLab hands preserve the visible replay. Solver analysis requires a later range estimate.",
      },
    }];
  }));

  return {
    id: hand.id,
    title: `Imported hand ${hand.handNumber} · ${hand.tableId}`,
    topic: "Imported tournament hand",
    goal: "Replay the recorded line and compare the actual decision with the available evidence.",
    difficulty: "intermediate",
    tableLabel: `RiverLab · ${hand.tableId}`,
    handLabel: `Hand #${hand.handNumber} · Level ${hand.level}`,
    street,
    seats: hand.players.map((player) => {
      const fold = hand.actions.find((action) =>
        action.player === player.name && action.type === "fold",
      );
      return {
        position: positionsBySeat.get(player.seat) ?? "MP",
        name: player.name,
        stackBb: Math.round((player.startingStack / hand.bigBlind) * 10) / 10,
        isHero: player.seat === hero.seat,
        foldedOn: fold ? reviewStreet(fold.street) : undefined,
      };
    }),
    heroCards,
    board,
    effectiveStack: Math.min(...hand.players.map((player) => player.startingStack)),
    heroStack: hero?.startingStack ?? 0,
    decisions,
    decisionsRecorded: hand.actions.flatMap((action) => action.assessment ? [{
      id: action.sequence,
      street: reviewStreet(action.street),
      action: action.type,
      amount: action.amount,
      grade: action.assessment.grade,
      confidence: action.assessment.confidence,
      gradeSource: action.assessment.gradeSource,
      solverVersion: action.assessment.solverVersion,
      evLoss: action.assessment.evLoss,
      referenceAction: action.assessment.referenceAction,
      referenceAmount: action.assessment.referenceAmount,
      evidence: action.assessment.evidence,
    }] : []),
    result: {
      totalPot,
      showdown: hand.actions.some((action) => action.type === "showdown"),
      board,
      pots: hand.potResults ?? [],
      winners: hand.winners.map((candidate) => ({
        seat: candidate.seat,
        name: candidate.name,
        amountWon: candidate.amountWon,
        handName: candidate.handName,
      })),
      players: hand.players.map((player) => ({
        seat: player.seat,
        name: player.name,
        folded: hand.actions.some((action) =>
          action.player === player.name && action.type === "fold",
        ),
        holeCards: (player.holeCards ?? []).map(card).filter(
          (value): value is ReviewCard => value !== null,
        ),
        handName: player.showdownHandName ??
          hand.winners.find((candidate) => candidate.seat === player.seat)?.handName ??
          evaluateMadeHand(player.holeCards ?? [], hand.finalBoard) ?? undefined,
      })),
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
        "The importer preserves the focus player's actual actions and visible board.",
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
