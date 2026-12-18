import type { PublicCard } from "@/lib/tournament/engine";
import type { DecisionAssessment, DecisionSnapshot } from "@/lib/tournament/grader";
import type { BotRangeDiagnostics } from "@/lib/bots/preflop-ranges";
import type { BotPostflopDiagnostics } from "@/lib/bots/postflop-texture";
import type { BotSizingDiagnostics } from "@/lib/bots/sizing";
import type { BotExploitDiagnostics } from "@/lib/bots/exploits";
import type { BotIcmDiagnostics } from "@/lib/bots/icm";
import type { BotDecisionTrace } from "@/lib/bots/trace";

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
  showdownHandName?: string;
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
  actedAt?: string;
  decisionMs?: number;
  snapshot?: DecisionSnapshot;
  assessment?: DecisionAssessment;
  botRange?: BotRangeDiagnostics;
  botPostflop?: BotPostflopDiagnostics;
  botSizing?: BotSizingDiagnostics;
  botExploit?: BotExploitDiagnostics;
  botIcm?: BotIcmDiagnostics;
  botTrace?: BotDecisionTrace;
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
  totalPot?: number;
  potResults?: Array<{
    index: number;
    label: string;
    amount: number;
    winners: Array<{
      seat: number;
      name: string;
      amountWon: number;
      handName?: string;
    }>;
  }>;
  winners: Array<{
    seat: number;
    name: string;
    amountWon: number;
    handName?: string;
  }>;
};

export function tournamentHistoryToText(hand: TournamentHandHistory) {
  const lines = [
    `RiverLab Hand #${hand.handNumber}-${hand.tableId}`,
    `Table ${hand.tableId} | Level ${hand.level} | ${hand.smallBlind}/${hand.bigBlind} ante ${hand.ante}`,
    `Button: Seat ${hand.buttonSeat + 1}`,
    ...(hand.startedAt ? [`Started: ${hand.startedAt}`] : []),
    ...(hand.completedAt ? [`Completed: ${hand.completedAt}`] : []),
  ];
  hand.players.forEach((player) => {
    const cards = player.holeCards?.map((card) => `${card.rank}${card.suit}`).join("") ?? "??";
    lines.push(`Seat ${player.seat + 1}: ${player.name} (${player.startingStack} chips)${player.isHero ? ` [${cards}]` : ""}`);
  });
  hand.players.forEach((player) => {
    if (player.holeCards?.length !== 2) return;
    lines.push(`HoleCards: Seat ${player.seat + 1} ${player.name} [${player.holeCards.map((card) => `${card.rank}${card.suit}`).join("")}]`);
  });
  const totalPot = hand.winners.reduce(
    (total, winner) => total + winner.amountWon,
    0,
  );
  if (totalPot > 0) lines.push(`Total pot: ${totalPot}`);
  let shownStreet: TournamentStreet | null = null;
  hand.actions.forEach((action) => {
    if (action.type === "deal" && action.street !== shownStreet) {
      shownStreet = action.street;
      lines.push(`*** ${action.street.toUpperCase()}${action.board?.length ? ` ${action.board.map((card) => `${card.rank}${card.suit}`).join(" ")}` : ""} ***`);
      return;
    }
    if (action.type === "post") return;
    if (action.type === "showdown") {
      lines.push("*** SHOWDOWN ***");
      hand.potResults?.forEach((pot) => {
        const awards = pot.winners.map((winner) =>
          `${winner.name} ${winner.amountWon}${winner.handName ? ` (${winner.handName})` : ""}`,
        );
        lines.push(`Pot ${pot.index + 1} (${pot.label}): ${pot.amount} -> ${awards.join(" and ")}`);
      });
      hand.players.forEach((player) => {
        const folded = hand.actions.some((candidate) =>
          candidate.player === player.name && candidate.type === "fold",
        );
        if (folded || player.holeCards?.length !== 2) return;
        const cards = player.holeCards.map((card) => `${card.rank}${card.suit}`).join("");
        const handName = hand.winners.find((winner) => winner.seat === player.seat)?.handName;
        lines.push(`${player.name}: shows ${cards}${handName ? ` (${handName})` : ""}`);
      });
      return;
    }
    const pot = action.potBefore !== undefined ? ` [pot ${action.potBefore}]` : "";
    const decision = action.decisionMs !== undefined ? ` [time ${action.decisionMs}ms]` : "";
    const timestamp = action.actedAt ? ` [at ${action.actedAt}]` : "";
    lines.push(`${action.player}: ${action.type}${action.amount ? ` ${action.amount}` : ""}${pot}${decision}${timestamp}`);
    if (action.botRange) {
      lines.push(`BotRange: ${encodeURIComponent(JSON.stringify(action.botRange))}`);
    }
    if (action.botPostflop) {
      lines.push(`BotPostflop: ${encodeURIComponent(JSON.stringify(action.botPostflop))}`);
    }
    if (action.botSizing) {
      lines.push(`BotSizing: ${encodeURIComponent(JSON.stringify(action.botSizing))}`);
    }
    if (action.botExploit) {
      lines.push(`BotExploit: ${encodeURIComponent(JSON.stringify(action.botExploit))}`);
    }
    if (action.botIcm) {
      lines.push(`BotIcm: ${encodeURIComponent(JSON.stringify(action.botIcm))}`);
    }
    if (action.botTrace) {
      lines.push(`BotTrace: ${encodeURIComponent(JSON.stringify(action.botTrace))}`);
    }
    if (action.snapshot && action.assessment) {
      lines.push(`Decision: ${encodeURIComponent(JSON.stringify({
        snapshot: action.snapshot,
        assessment: action.assessment,
      }))}`);
    }
  });
  hand.winners.forEach((winner) => {
    lines.push(`${winner.name} ${winner.name === "You" ? "win" : "wins"} ${winner.amountWon}${winner.handName ? ` (${winner.handName})` : ""}`);
  });
  return lines.join("\n");
}
