import type { TournamentHistoryAction } from "@/lib/tournament/history";
import { isCompleteTrace } from "@/lib/bots/trace";

export type BotReplayStep = {
  id: string;
  label: string;
  summary: string;
  facts: Array<{ label: string; value: string }>;
};

export type BotDecisionReplay = {
  sequence: number;
  player: string;
  profileId: string;
  street: string;
  action: string;
  amount?: number;
  steps: BotReplayStep[];
  defensiveRead: string;
  source: "exact-trace" | "legacy-diagnostics";
};

function percent(value: number) {
  return `${Math.round(value * 1000) / 10}%`;
}

function weights(values: Partial<Record<string, number>>) {
  return Object.entries(values)
    .filter((entry): entry is [string, number] => entry[1] !== undefined && entry[1] > 0)
    .sort((left, right) => right[1] - left[1])
    .map(([action, weight]) => `${action} ${percent(weight)}`)
    .join(" · ");
}

function exactValue(value: unknown): string {
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(Math.round(value * 1_000_000) / 1_000_000);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export function replayBotDecision(action: TournamentHistoryAction): BotDecisionReplay | null {
  if (!action.player || (!action.botTrace && !action.botRange && !action.botPostflop && !action.botSizing && !action.botExploit && !action.botIcm)) {
    return null;
  }
  const profileId = action.botTrace?.profileId ?? action.botRange?.profileId ?? action.botPostflop?.profileId ?? action.botSizing?.profileId ?? action.botExploit?.profileId ?? action.botIcm?.profileId ?? "bot";
  const trace = action.botTrace;
  if (trace && trace.traceVersion >= 2 && isCompleteTrace(trace)) {
    const steps = trace.stages
      .sort((left, right) => left.sequence - right.sequence)
      .map((stage) => ({
        id: `${stage.kind}-${stage.sequence}`,
        label: stage.label,
        summary: `Exact stage ${stage.sequence}: ${stage.kind.replaceAll("-", " ")}`,
        facts: [
          ...Object.entries(stage.inputs).map(([key, value]) => ({ label: `input · ${key}`, value: exactValue(value) })),
          ...Object.entries(stage.operations).map(([key, value]) => ({ label: `operation · ${key}`, value: exactValue(value) })),
          ...Object.entries(stage.outputs).map(([key, value]) => ({ label: `output · ${key}`, value: exactValue(value) })),
        ],
      }));
    return {
      sequence: action.sequence,
      player: action.player,
      profileId,
      street: action.street,
      action: trace.selectedAction,
      amount: trace.selectedAmount ?? action.amount,
      steps,
      defensiveRead: `This is the exact persisted runtime trace for policy ${trace.policyId}. No separate interpretation was used.`,
      source: "exact-trace",
    };
  }
  const steps: BotReplayStep[] = [];

  if (action.botRange) {
    steps.push({
      id: "range",
      label: "Preflop classification",
      summary: `From ${action.botRange.position.replaceAll("-", " ")}, the bot classified the situation as ${action.botRange.situation.replaceAll("-", " ")}.`,
      facts: [
        { label: "Selected action", value: action.botRange.selectedBucket },
        { label: "Selected frequency", value: percent(action.botRange.selectedFrequency) },
        { label: "Legal profile mix", value: weights(action.botRange.actionWeights) },
      ],
    });
  }

  if (action.botPostflop) {
    steps.push({
      id: "texture",
      label: "Postflop read",
      summary: `The public board was classified as ${action.botPostflop.boardTexture}, with ${action.botPostflop.draw.replaceAll("-", " ")} draw properties.`,
      facts: [
        { label: "Selected action", value: action.botPostflop.selectedBucket },
        { label: "Selected frequency", value: percent(action.botPostflop.selectedFrequency) },
        { label: "Legal profile mix", value: weights(action.botPostflop.actionWeights) },
        { label: "Board flags", value: [action.botPostflop.paired ? "paired" : "unpaired", action.botPostflop.monotone ? "monotone" : "mixed suits", action.botPostflop.straightPressure ? "straight pressure" : "limited straight pressure"].join(" · ") },
      ],
    });
  }

  if (action.botExploit) {
    const strategy = action.botExploit.strategy === "baseline"
      ? "No exploit adjustment passed the sample threshold."
      : `The bot used the ${action.botExploit.strategy.replaceAll("-", " ")} adjustment after ${action.botExploit.samples} observations.`;
    steps.push({
      id: "exploit",
      label: "Opponent tendency",
      summary: strategy,
      facts: [
        { label: "Hero fold facing bets", value: percent(action.botExploit.foldToBet) },
        { label: "Hero call facing bets", value: percent(action.botExploit.callFacingBet) },
        { label: "Hero VPIP", value: percent(action.botExploit.heroVpip) },
        { label: "Weight modifiers", value: Object.keys(action.botExploit.weightMultipliers).length > 0 ? Object.entries(action.botExploit.weightMultipliers).map(([name, multiplier]) => `${name} x${multiplier}`).join(" · ") : "baseline" },
      ],
    });
  }

  if (action.botIcm) {
    steps.push({
      id: "icm",
      label: "Tournament pressure",
      summary: action.botIcm.stage === "field"
        ? "The field stage did not create ICM pressure."
        : `At the ${action.botIcm.stage.replaceAll("-", " ")} stage, the profile applied ${Math.round(action.botIcm.pressure * 100)}% pressure awareness.`,
      facts: [
        { label: "Players / paid", value: `${action.botIcm.remainingPlayers} / ${action.botIcm.paidPlaces}` },
        { label: "Stack / average", value: `${action.botIcm.stackBb.toFixed(1)} BB / ${action.botIcm.averageStackBb.toFixed(1)} BB` },
        { label: "Profile awareness", value: `${action.botIcm.personalityAwareness}%` },
        { label: "Sizing modifier", value: `x${action.botIcm.sizingMultiplier}` },
      ],
    });
  }

  if (action.botSizing) {
    steps.push({
      id: "sizing",
      label: "Size construction",
      summary: `The ${action.botSizing.intent} line produced a ${Math.round(action.botSizing.potFraction * 100)}% pot amount within legal bounds.`,
      facts: [
        { label: "Final / requested", value: `${action.botSizing.amount} / ${action.botSizing.requestedAmount}` },
        { label: "Legal bounds", value: `${action.botSizing.minimumAmount} to ${action.botSizing.maximumAmount}` },
        { label: "Stack-to-pot", value: action.botSizing.stackToPotRatio.toFixed(2) },
        { label: "Commitment", value: action.botSizing.allIn ? "all-in" : action.botSizing.shortStack ? "short-stack" : "standard" },
      ],
    });
  }

  const exploitRead = action.botExploit && action.botExploit.strategy !== "baseline"
    ? `This bot is reacting to ${action.botExploit.strategy.replaceAll("-", " ")}; vary frequencies rather than assuming one fixed line.`
    : action.botIcm && action.botIcm.stage !== "field"
      ? `This line is partly tournament-pressure driven, so compare chip risk with the bot's ${action.botIcm.stage.replaceAll("-", " ")} stage and stack.`
      : "Defend against the action mix and public-board class, not the assumption that every bot in this profile takes the same line.";

  return {
    sequence: action.sequence,
    player: action.player,
    profileId,
    street: action.street,
    action: action.type,
    amount: action.amount,
    steps,
    defensiveRead: exploitRead,
    source: "legacy-diagnostics",
  };
}

export function replayBotActions(actions: TournamentHistoryAction[]) {
  return actions.map(replayBotDecision).filter((entry): entry is BotDecisionReplay => entry !== null);
}
