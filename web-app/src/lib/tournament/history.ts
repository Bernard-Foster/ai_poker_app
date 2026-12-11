import type { PublicCard } from "@/lib/tournament/engine";

export type TournamentStreet = "preflop" | "flop" | "turn" | "river";

export type TournamentHistoryPlayer = {
  seat: number;
  name: string;
  isHero: boolean;
  templateId?: string;
  botType?: string;
  startingStack: number;
  endingStack?: number;
  holeCards?: PublicCard[];
  entryNumber: number;
};

export type TournamentHistoryAction = {
  sequence: number;
  street: TournamentStreet;
  type: "post" | "deal" | "fold" | "check" | "call" | "bet" | "raise" | "showdown";
  seat?: number;
  player?: string;
  amount?: number;
  potBefore?: number;
  stackBefore?: number;
  stackAfter?: number;
  board?: PublicCard[];
};

export type TournamentHandHistory = {
  id: string;
  tournamentId: string;
  tableId: string;
  handNumber: number;
  level: number;
  buttonSeat: number;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  startedAt: string;
  completedAt?: string;
  players: TournamentHistoryPlayer[];
  actions: TournamentHistoryAction[];
  finalBoard: PublicCard[];
  winners: Array<{
    seat: number;
    name: string;
    amountWon: number;
  }>;
};

export function tournamentHistoryToText(hand: TournamentHandHistory) {
  const lines = [
    `RiverLab Hand #${hand.handNumber}-${hand.tableId}`,
    `Table ${hand.tableId} | Level ${hand.level} | ${hand.smallBlind}/${hand.bigBlind} ante ${hand.ante}`,
    `Button: Seat ${hand.buttonSeat + 1}`,
  ];
  hand.players.forEach((player) => {
    const cards = player.holeCards?.map((card) => `${card.rank}${card.suit}`).join("") ?? "??";
    lines.push(`Seat ${player.seat + 1}: ${player.name} (${player.startingStack} chips)${player.isHero ? ` [${cards}]` : ""}`);
  });
  let shownStreet: TournamentStreet | null = null;
  hand.actions.forEach((action) => {
    if (action.type === "deal" && action.street !== shownStreet) {
      shownStreet = action.street;
      lines.push(`*** ${action.street.toUpperCase()}${action.board?.length ? ` ${action.board.map((card) => `${card.rank}${card.suit}`).join(" ")}` : ""} ***`);
      return;
    }
    if (action.type === "post") return;
    if (action.type === "showdown") lines.push("*** SHOWDOWN ***");
    else lines.push(`${action.player}: ${action.type}${action.amount ? ` ${action.amount}` : ""}`);
  });
  hand.winners.forEach((winner) => {
    lines.push(`${winner.name} wins ${winner.amountWon}`);
  });
  return lines.join("\n");
}
