import type { TournamentAction } from "@/lib/tournament/engine";
import type {
  DecisionAssessment,
  DecisionSnapshot,
} from "@/lib/tournament/grader";

export type SolverStrategyAction = {
  action: string;
  frequency: number;
  ev: number;
};

export type SolverQuality = {
  diagnosticsVersion: number;
  status: "preliminary" | "converged";
  converged: boolean;
  sampledBestResponseGap: number;
};

export type SolverResult = {
  solverVersion: number;
  method: string;
  strategy: SolverStrategyAction[];
  recommendedAction: string;
  bestActionEv: number;
  quality: SolverQuality;
};

function solverActionAmount(
  solverAction: string,
  snapshot: DecisionSnapshot,
) {
  if (solverAction === "fold" || solverAction === "check") return 0;
  const hero = snapshot.players.find((player) => player.isHero);
  if (!hero) return Number.POSITIVE_INFINITY;
  if (solverAction === "call") return snapshot.amountToCall;
  if (solverAction === "all-in") return hero.stack;
  const fraction = Number(solverAction.split("-").at(-1)) / 100;
  if (!Number.isFinite(fraction)) return Number.POSITIVE_INFINITY;
  return Math.min(
    hero.stack,
    snapshot.amountToCall + Math.max(1, Math.round(snapshot.potBefore * fraction)),
  );
}

function actionCandidates(
  actualAction: TournamentAction,
  actualAmount: number | undefined,
  snapshot: DecisionSnapshot,
) {
  if (actualAction === "fold" || actualAction === "check" || actualAction === "call") {
    return [actualAction];
  }
  const amount = actualAmount ?? snapshot.legalActions.find(
    (action) => action.type === actualAction,
  )?.minAmount ?? 0;
  const prefix = actualAction === "raise" ? "raise" : "bet";
  const hero = snapshot.players.find((player) => player.isHero);
  const allIn = hero && amount >= hero.stack ? "all-in" : null;
  const fractions = allIn
    ? [allIn]
    : ["33", "67", "100"].map((size) => `${prefix}-${size}`);
  return fractions.map((action) => ({
    action,
    distance: Math.abs(solverActionAmount(action, snapshot) - amount)
      / Math.max(1, amount),
  })).sort((left, right) => left.distance - right.distance).map((item) => item.action);
}

export function solverAssessment(
  snapshot: DecisionSnapshot,
  actualAction: TournamentAction,
  actualAmount: number | undefined,
  result: SolverResult,
  opponentRange: string,
  rangeSource: string,
  fallback: DecisionAssessment,
): DecisionAssessment {
  const converged = result.quality.converged && result.quality.status === "converged";
  const candidates = actionCandidates(actualAction, actualAmount, snapshot);
  const strategyMap = new Map(result.strategy.map((item) => [item.action, item]));
  const mappedAction = candidates.find((candidate) => strategyMap.has(candidate));
  const actual = mappedAction ? strategyMap.get(mappedAction) : undefined;
  if (!mappedAction || !actual) {
    return {
      ...fallback,
      gradeSource: "heuristic",
      evidence: [
        ...fallback.evidence,
        "The actual action is outside the current solver abstraction; retaining heuristic grade.",
      ],
      requiresMoreData: true,
    };
  }
  const best = Math.max(result.bestActionEv, ...result.strategy.map((item) => item.ev));
  const evLoss = Math.max(0, best - actual.ev);
  const evLossPotFraction = evLoss / Math.max(1, snapshot.potBefore);
  const grade = evLossPotFraction <= 0.01
    ? "good"
    : evLossPotFraction <= 0.03
      ? "acceptable"
      : "poor";
  const reference = result.strategy.reduce(
    (current, candidate) => candidate.ev > current.ev ? candidate : current,
  );
  return {
    graderVersion: fallback.graderVersion,
    grade,
    gradeSource: converged ? "solver" : "solver-provisional",
    solverVersion: result.solverVersion,
    confidence: converged ? "high" : "low",
    actualAction,
    actualAmount,
    actualSolverAction: mappedAction,
    referenceAction: reference.action.startsWith("raise-")
      ? "raise"
      : reference.action.startsWith("bet-")
        ? "bet"
        : reference.action === "all-in"
          ? snapshot.amountToCall > 0 ? "raise" : "bet"
          : reference.action as TournamentAction,
    referenceAmount: solverActionAmount(reference.action, snapshot),
    referenceSolverAction: reference.action,
    evLoss,
    evLossPotFraction,
    actualActionEv: actual.ev,
    bestActionEv: best,
    opponentRange,
    rangeSource,
    evidence: [
      `Solver v${result.solverVersion} mapped ${actualAction} to ${mappedAction} within the current abstraction.`,
      `Best action EV ${best.toFixed(3)}; actual action EV ${actual.ev.toFixed(3)}.`,
      `EV loss ${evLoss.toFixed(3)}, ${(evLossPotFraction * 100).toFixed(2)}% of the captured pot.`,
      `Opponent range assumption: ${opponentRange} (${rangeSource}).`,
      `Quality: ${result.quality.status}; sampled best-response gap ${result.quality.sampledBestResponseGap.toFixed(3)}.`,
      ...(converged ? [] : ["This solver grade is provisional and must not be sent to Gemini or treated as verified evidence."]),
    ],
    requiresMoreData: !converged,
  };
}
