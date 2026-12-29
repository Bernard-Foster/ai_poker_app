import { parseRiverLabHistory } from "@/lib/tournament/history-parser";
import {
  tournamentHistoryToText,
  type TournamentHandHistory,
  type TournamentHistoryAction,
} from "@/lib/tournament/history";
import type {
  MultiplayerActionRecord,
  MultiplayerPrivatePlayer,
  MultiplayerPublicGame,
  PublicCard,
} from "@/types/multiplayer";

type ExportInput = {
  game: MultiplayerPublicGame;
  actions: MultiplayerActionRecord[];
  viewerUid: string;
  privatePlayer: MultiplayerPrivatePlayer;
};

function cardsEqual(left: PublicCard[], right: PublicCard[]) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function actionKey(action: TournamentHistoryAction) {
  return [
    action.sequence,
    action.street,
    action.type,
    action.seat ?? "",
    action.player ?? "",
    action.amount ?? "",
    action.potBefore ?? "",
    JSON.stringify(action.board ?? []),
  ].join(":");
}

function assertRoundTrip(
  history: TournamentHandHistory,
  text: string,
) {
  const parsed = parseRiverLabHistory(text);
  if (parsed.errors.length > 0 || parsed.hands.length !== 1) {
    throw new Error("The completed hand could not be reconstructed for export.");
  }
  const imported = parsed.hands[0];
  if (
    imported.players.length !== history.players.length ||
    !history.players.every((player, index) => {
      const candidate = imported.players[index];
      return candidate.seat === player.seat &&
        candidate.name === player.name &&
        candidate.startingStack === player.startingStack;
    }) ||
    !cardsEqual(imported.finalBoard, history.finalBoard) ||
    imported.actions.map(actionKey).join("\n") !==
      history.actions.map(actionKey).join("\n") ||
    imported.winners.length !== history.winners.length ||
    !history.winners.every((winner, index) => {
      const candidate = imported.winners[index];
      return candidate.seat === winner.seat &&
        candidate.name === winner.name &&
        candidate.amountWon === winner.amountWon;
    })
  ) {
    throw new Error("The completed hand changed during export validation.");
  }
}

export function createMultiplayerHandExport({
  game,
  actions,
  viewerUid,
  privatePlayer,
}: ExportInput) {
  if (game.status !== "complete" || game.buttonSeat === null) {
    throw new Error("Only a completed multiplayer hand can be exported.");
  }
  if (!game.handStartedAt || !game.handCompletedAt || !game.handResult) {
    throw new Error(
      "This room predates export support and cannot be exported.",
    );
  }
  if (
    privatePlayer.uid !== viewerUid ||
    privatePlayer.handNumber !== game.handNumber ||
    privatePlayer.holeCards.length !== 2
  ) {
    throw new Error("Your private hand is not available for export yet.");
  }

  const orderedActions = [...actions]
    .filter((action) => action.handNumber === game.handNumber)
    .sort((left, right) => left.sequence - right.sequence);
  if (
    orderedActions.length === 0 ||
    orderedActions.some((action, index) => index > 0 &&
      action.sequence !== orderedActions[index - 1].sequence + 1)
  ) {
    throw new Error("The completed action history is incomplete.");
  }

  const playerByUid = new Map(game.players.map((player) => [player.uid, player]));
  const convertedActions: TournamentHistoryAction[] = [];
  orderedActions.forEach((action) => {
    const actor = playerByUid.get(action.actorUid);
    if (!actor || action.street === "waiting" || action.street === "complete") {
      throw new Error("The completed action history contains invalid data.");
    }
    convertedActions.push({
      sequence: convertedActions.length + 1,
      street: action.street,
      type: action.type,
      seat: actor.seat,
      player: actor.displayName,
      amount: action.amount ?? undefined,
      potBefore: action.potBefore,
      stackBefore: action.stackBefore,
      stackAfter: action.stackAfter,
      actedAt: action.createdAt,
    });
    action.boardTransitions.forEach((transition) => {
      convertedActions.push({
        sequence: convertedActions.length + 1,
        street: transition.street,
        type: "deal",
        board: transition.board,
      });
    });
  });

  if (game.handResult.reason === "showdown") {
    convertedActions.push({
      sequence: convertedActions.length + 1,
      street: "river",
      type: "showdown",
      board: game.board,
    });
  }

  const players = game.players.map((player) => {
    const holeCards = player.uid === viewerUid
      ? privatePlayer.holeCards
      : game.handResult?.revealedCards[player.uid];
    return {
      seat: player.seat,
      name: player.displayName,
      isHero: player.uid === viewerUid,
      startingStack: player.startingHandStack,
      endingStack: player.stack,
      holeCards: holeCards?.length === 2 ? holeCards : undefined,
      entryNumber: 1,
    };
  });
  const winners = game.handResult.winners.map((winner) => ({
    seat: winner.seat,
    name: winner.displayName,
    amountWon: winner.amountWon,
  }));
  const history: TournamentHandHistory = {
    id: `multiplayer-${game.gameId}-${game.handNumber}`,
    tournamentId: `multiplayer-${game.gameId}`,
    tableId: game.gameId,
    handNumber: game.handNumber,
    level: 1,
    buttonSeat: game.buttonSeat,
    smallBlind: game.smallBlind,
    bigBlind: game.bigBlind,
    ante: 0,
    startedAt: game.handStartedAt,
    completedAt: game.handCompletedAt,
    players,
    actions: convertedActions,
    finalBoard: game.board,
    totalPot: game.handResult.totalPot,
    potResults: [{
      index: 0,
      label: "Main pot",
      amount: game.handResult.totalPot,
      winners,
    }],
    winners,
  };
  const text = tournamentHistoryToText(history);
  assertRoundTrip(history, text);
  return {
    history,
    text,
    filename: `riverlab-multiplayer-${game.handNumber}-${game.gameId}.txt`,
  };
}
