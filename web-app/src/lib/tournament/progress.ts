import type { TournamentHandHistory, TournamentStreet } from "@/lib/tournament/history";
import { tournamentBotAnalytics } from "@/lib/tournament/bot-analytics";

const STORAGE_PREFIX = "riverlab:tournament-history:v1:";
const LEGACY_STORAGE_KEY = "riverlab:tournament-history:v1";
const HISTORY_EVENT = "riverlab:history-updated";
const MAX_HANDS = 500;

function historyStorageKey(ownerId?: string) {
  return `${STORAGE_PREFIX}${ownerId ?? "guest"}`;
}

export function loadTournamentHistory(ownerId?: string): TournamentHandHistory[] {
  if (typeof window === "undefined") return [];
  try {
    const storageKey = historyStorageKey(ownerId);
    const stored = window.localStorage.getItem(storageKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed as TournamentHandHistory[] : [];
    }
    if (!ownerId) {
      const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (Array.isArray(parsed)) {
          window.localStorage.setItem(storageKey, legacy);
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
          return parsed as TournamentHandHistory[];
        }
      }
    }
    return [];
  } catch {
    return [];
  }
}

export function saveTournamentHistory(hands: TournamentHandHistory[], ownerId?: string) {
  if (typeof window === "undefined" || hands.length === 0) return;
  const storageKey = historyStorageKey(ownerId);
  const merged = new Map(loadTournamentHistory(ownerId).map((hand) => [hand.id, hand]));
  hands.forEach((hand) => merged.set(hand.id, hand));
  const saved = [...merged.values()]
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
    .slice(-MAX_HANDS);
  window.localStorage.setItem(storageKey, JSON.stringify(saved));
  window.dispatchEvent(new CustomEvent(HISTORY_EVENT, { detail: { ownerId } }));
}

export function subscribeTournamentHistory(listener: () => void, ownerId?: string) {
  const storageKey = historyStorageKey(ownerId);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) listener();
  };
  const onHistoryUpdated = (event: Event) => {
    const updatedOwnerId = (event as CustomEvent<{ ownerId?: string }>).detail?.ownerId;
    if (updatedOwnerId === ownerId) listener();
  };
  window.addEventListener(HISTORY_EVENT, onHistoryUpdated);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(HISTORY_EVENT, onHistoryUpdated);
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
  const gradedDecisions: Array<{
    grade: "good" | "acceptable" | "poor" | "ungraded";
    gradeSource: "heuristic" | "solver-provisional" | "solver";
    evLoss?: number;
    street: TournamentStreet;
    decisionMs?: number;
  }> = [];
  const decisionsByStreet = new Map<TournamentStreet, number[]>();
  const actionsByStreet = new Map<TournamentStreet, number>();
  const decisionSeries: Array<{
    index: number;
    handNumber: number;
    tableId: string;
    street: TournamentStreet;
    decisionMs: number;
    timestamp: string;
  }> = [];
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
      if (action.assessment) {
        gradedDecisions.push({
          grade: action.assessment.grade,
          gradeSource: action.assessment.gradeSource ?? "heuristic",
          evLoss: action.assessment.evLoss,
          street: action.street,
          decisionMs: action.decisionMs,
        });
      }
      if (action.decisionMs !== undefined) {
        decisionTimes.push(action.decisionMs);
        const streetTimes = decisionsByStreet.get(action.street) ?? [];
        streetTimes.push(action.decisionMs);
        decisionsByStreet.set(action.street, streetTimes);
        decisionSeries.push({
          index: decisionSeries.length,
          handNumber: hand.handNumber,
          tableId: hand.tableId,
          street: action.street,
          decisionMs: action.decisionMs,
          timestamp: action.actedAt ?? hand.startedAt,
        });
      }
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
  const gradeCount = (grade: "good" | "acceptable" | "poor" | "ungraded") =>
    gradedDecisions.filter((decision) => decision.grade === grade).length;
  return {
    hands: playerHands.length,
    wins: handsWon,
    gradedDecisions: gradedDecisions.length,
    gradeRates: {
      good: gradeCount("good"),
      acceptable: gradeCount("acceptable"),
      poor: gradeCount("poor"),
      ungraded: gradeCount("ungraded"),
    },
    gradeSources: {
      solver: gradedDecisions.filter((decision) => decision.gradeSource === "solver").length,
      solverProvisional: gradedDecisions.filter((decision) => decision.gradeSource === "solver-provisional").length,
      heuristic: gradedDecisions.filter((decision) => decision.gradeSource === "heuristic").length,
    },
    averageSolverEvLoss: averageDecimal(gradedDecisions.flatMap((decision) =>
      decision.gradeSource.startsWith("solver") && decision.evLoss !== undefined
        ? [decision.evLoss] : [],
    )),
    solverCoverage: gradedDecisions.length > 0
      ? Math.round(
        gradedDecisions.filter((decision) => decision.gradeSource.startsWith("solver")).length
        / gradedDecisions.length * 100,
      )
      : 0,
    verifiedSolverCoverage: gradedDecisions.length > 0
      ? Math.round(
        gradedDecisions.filter((decision) => decision.gradeSource === "solver").length
        / gradedDecisions.length * 100,
      )
      : 0,
    averageVerifiedSolverEvLoss: averageDecimal(gradedDecisions.flatMap((decision) =>
      decision.gradeSource === "solver" && decision.evLoss !== undefined
        ? [decision.evLoss] : [],
    )),
    averageProvisionalSolverEvLoss: averageDecimal(gradedDecisions.flatMap((decision) =>
      decision.gradeSource === "solver-provisional" && decision.evLoss !== undefined
        ? [decision.evLoss] : [],
    )),
    botAnalytics: tournamentBotAnalytics(history),
    gradeByStreet: (["preflop", "flop", "turn", "river"] as TournamentStreet[]).map((street) => ({
      street,
      good: gradedDecisions.filter((decision) => decision.street === street && decision.grade === "good").length,
      acceptable: gradedDecisions.filter((decision) => decision.street === street && decision.grade === "acceptable").length,
      poor: gradedDecisions.filter((decision) => decision.street === street && decision.grade === "poor").length,
      ungraded: gradedDecisions.filter((decision) => decision.street === street && decision.grade === "ungraded").length,
    })),
    gradePace: (["good", "acceptable", "poor", "ungraded"] as const).map((grade) => ({
      grade,
      averageDecisionMs: average(gradedDecisions.flatMap((decision) =>
        decision.grade === grade && decision.decisionMs !== undefined
          ? [decision.decisionMs] : [],
      )),
    })),
    winRate: playerHands.length > 0 ? Math.round(handsWon / playerHands.length * 100) : 0,
    showdowns,
    netChips: chipSamples > 0 ? netChips : null,
    chipSamples,
    decisions: decisionTimes.length,
    averageDecisionMs,
    fastestDecisionMs: decisionTimes.length > 0 ? Math.min(...decisionTimes) : null,
    slowestDecisionMs: decisionTimes.length > 0 ? Math.max(...decisionTimes) : null,
    actionsByStreet: [...actionsByStreet.entries()].map(([street, count]) => ({ street, count })),
    decisionSeries: decisionSeries
      .sort((left, right) =>
        left.timestamp.localeCompare(right.timestamp) || left.index - right.index,
      )
      .slice(-80)
      .map((point, index) => ({ ...point, index })),
    streetPace: (["preflop", "flop", "turn", "river"] as TournamentStreet[]).map((street) => {
      const times = decisionsByStreet.get(street) ?? [];
      const streetAverage = average(times);
      return {
        street,
        decisions: times.length,
        actions: actionsByStreet.get(street) ?? 0,
        averageMs: streetAverage,
        medianMs: percentile(times, 50),
        p90Ms: percentile(times, 90),
        fastestMs: times.length > 0 ? Math.min(...times) : null,
        slowestMs: times.length > 0 ? Math.max(...times) : null,
        deltaPercent: streetAverage === null || averageDecisionMs === null
          ? null : Math.round((streetAverage - averageDecisionMs) / Math.max(1, averageDecisionMs) * 100),
      };
    }),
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

function averageDecimal(values: number[]) {
  return values.length > 0
    ? values.reduce((total, value) => total + value, 0) / values.length
    : null;
}

function percentile(values: number[], rank: number) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil(rank / 100 * sorted.length) - 1);
  return sorted[index];
}
