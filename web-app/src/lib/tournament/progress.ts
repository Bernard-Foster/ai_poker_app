import type { TournamentHandHistory, TournamentStreet } from "@/lib/tournament/history";

const STORAGE_KEY = "riverlab:tournament-history:v1";
const HISTORY_EVENT = "riverlab:history-updated";
const MAX_HANDS = 500;

export function loadTournamentHistory(): TournamentHandHistory[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed as TournamentHandHistory[] : [];
  } catch {
    return [];
  }
}

export function saveTournamentHistory(hands: TournamentHandHistory[]) {
  if (typeof window === "undefined" || hands.length === 0) return;
  const merged = new Map(loadTournamentHistory().map((hand) => [hand.id, hand]));
  hands.forEach((hand) => merged.set(hand.id, hand));
  const saved = [...merged.values()]
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
    .slice(-MAX_HANDS);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  window.dispatchEvent(new CustomEvent(HISTORY_EVENT));
}

export function subscribeTournamentHistory(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener(HISTORY_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(HISTORY_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function tournamentProgress(history: TournamentHandHistory[]) {
  const playerHands = history.filter((hand) =>
    hand.players.some((player) => player.isHero),
  );
  let handsWon = 0;
  let showdowns = 0;
  let netChips = 0;
  let chipSamples = 0;
  const decisionTimes: number[] = [];
  const actionsByStreet = new Map<TournamentStreet, number>();
  const totalsByDay = new Map<string, { hands: number; wins: number; netChips: number; chipSamples: number; decisionMs: number[] }>();

  for (const hand of playerHands) {
    const player = hand.players.find((candidate) => candidate.isHero);
    if (!player) continue;
    const won = hand.winners.some((winner) => winner.seat === player.seat);
    const chipChange = player.endingStack === undefined
      ? null : player.endingStack - player.startingStack;
    const playerActions = hand.actions.filter((action) =>
      action.player === player.name &&
      action.type !== "post" && action.type !== "showdown" && action.type !== "deal",
    );
    const handShowdown = hand.actions.some((action) => action.type === "showdown") &&
      !playerActions.some((action) => action.type === "fold");
    if (won) handsWon += 1;
    if (handShowdown) showdowns += 1;
    if (chipChange !== null) {
      netChips += chipChange;
      chipSamples += 1;
    }
    playerActions.forEach((action) => {
      actionsByStreet.set(action.street, (actionsByStreet.get(action.street) ?? 0) + 1);
      if (action.decisionMs !== undefined) decisionTimes.push(action.decisionMs);
    });
    const timestamp = hand.completedAt || hand.startedAt;
    const dayKey = timestamp ? localDateKey(timestamp) : "Unknown";
    const day = totalsByDay.get(dayKey) ?? { hands: 0, wins: 0, netChips: 0, chipSamples: 0, decisionMs: [] };
    day.hands += 1;
    day.wins += won ? 1 : 0;
    if (chipChange !== null) {
      day.netChips += chipChange;
      day.chipSamples += 1;
    }
    day.decisionMs.push(...playerActions.flatMap((action) =>
      action.decisionMs === undefined ? [] : [action.decisionMs],
    ));
    totalsByDay.set(dayKey, day);
  }

  const averageDecisionMs = decisionTimes.length > 0
    ? Math.round(decisionTimes.reduce((total, value) => total + value, 0) / decisionTimes.length)
    : null;
  return {
    hands: playerHands.length,
    wins: handsWon,
    winRate: playerHands.length > 0 ? Math.round(handsWon / playerHands.length * 100) : 0,
    showdowns,
    netChips: chipSamples > 0 ? netChips : null,
    chipSamples,
    decisions: decisionTimes.length,
    averageDecisionMs,
    fastestDecisionMs: decisionTimes.length > 0 ? Math.min(...decisionTimes) : null,
    slowestDecisionMs: decisionTimes.length > 0 ? Math.max(...decisionTimes) : null,
    actionsByStreet: [...actionsByStreet.entries()].map(([street, count]) => ({ street, count })),
    days: [...totalsByDay.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([day, value]) => ({
      day,
      hands: value.hands,
      winRate: value.hands > 0 ? Math.round(value.wins / value.hands * 100) : 0,
      netChips: value.chipSamples > 0 ? value.netChips : null,
      averageDecisionMs: value.decisionMs.length > 0
        ? Math.round(value.decisionMs.reduce((total, time) => total + time, 0) / value.decisionMs.length)
        : null,
    })),
    recentHands: playerHands.slice(-12).reverse().map((hand) => {
      const player = hand.players.find((candidate) => candidate.isHero)!;
      return {
        id: hand.id,
        handNumber: hand.handNumber,
        tableId: hand.tableId,
        date: hand.completedAt ?? hand.startedAt,
        won: hand.winners.some((winner) => winner.seat === player.seat),
        netChips: player.endingStack === undefined ? null :
          player.endingStack - player.startingStack,
        pot: hand.totalPot ?? hand.winners.reduce((total, winner) => total + winner.amountWon, 0),
        averageDecisionMs: average(
          hand.actions.filter((action) => action.player === player.name)
            .flatMap((action) => action.decisionMs === undefined ? [] : [action.decisionMs]),
        ),
      };
    }),
  };
}

function localDateKey(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function average(values: number[]) {
  return values.length > 0
    ? Math.round(values.reduce((total, value) => total + value, 0) / values.length)
    : null;
}
