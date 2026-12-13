import { NextResponse } from "next/server";
import { z } from "zod";
import {
  TournamentEngine,
  type TournamentAction,
} from "@/lib/tournament/engine";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import { tournamentSnapshotToSolverRequest } from "@/lib/tournament/solver-request";
import { solverRangeForBot } from "@/lib/tournament/solver-ranges";
import { solverAssessment, type SolverResult } from "@/lib/tournament/solver-grading";
import {
  findTournamentPreset,
  tournamentPresetSchema,
} from "@/lib/tournament/structures";

const startSchema = z.object({
  action: z.literal("start"),
  startingStackBb: z.number().int().positive().max(1_000),
  levelMinutes: z.number().int().positive().max(120),
  templateId: z.string().min(1),
  seed: z.number().int().optional(),
  presetId: z.string().min(1).optional(),
  botMix: z.array(z.object({
    templateId: z.string().min(1),
    percentage: z.number().min(0).max(100),
  })).optional(),
  profileOverrides: z
    .object({
      aggression: z.number().int().min(0).max(100).optional(),
      bluffFrequency: z.number().int().min(0).max(100).optional(),
      callingStation: z.number().int().min(0).max(100).optional(),
      icmAwareness: z.number().int().min(0).max(100).optional(),
    })
    .optional(),
});

const heroActionSchema = z.object({
  action: z.literal("act"),
  tournamentId: z.string().min(1),
  pokerAction: z.enum(["fold", "check", "call", "bet", "raise"]),
  amount: z.number().int().nonnegative().optional(),
});

const nextSchema = z.object({
  action: z.literal("next-hand"),
  tournamentId: z.string().min(1),
});

const tournamentRequestSchema = z.discriminatedUnion("action", [
  startSchema,
  heroActionSchema,
  nextSchema,
]);

type TournamentInstance = TournamentEngine | StructuredTournamentEngine;
type TournamentStore = Map<string, TournamentInstance>;
const globalStore = globalThis as typeof globalThis & {
  riverLabTournaments?: TournamentStore;
};
const tournaments =
  globalStore.riverLabTournaments ?? new Map<string, TournamentEngine>();
globalStore.riverLabTournaments = tournaments;

function errorResponse(error: unknown, status = 400) {
  return NextResponse.json(
    {
      error: "TOURNAMENT_REQUEST_FAILED",
      message: error instanceof Error ? error.message : "Tournament request failed.",
    },
    { status },
  );
}

export function GET(request: Request) {
  const url = new URL(request.url);
  const tournamentId = url.searchParams.get("tournamentId");
  if (!tournamentId) {
    return NextResponse.json(
      { error: "TOURNAMENT_ID_REQUIRED" },
      { status: 400 },
    );
  }

  const tournament = tournaments.get(tournamentId);
  if (!tournament) {
    return NextResponse.json({ error: "TOURNAMENT_NOT_FOUND" }, { status: 404 });
  }

  if (url.searchParams.get("history") === "true") {
    const history = "history" in tournament ? tournament.history() : [];
    return NextResponse.json({ history });
  }
  return NextResponse.json({ tournament: tournament.snapshot() });
}

export async function POST(request: Request) {
  const parsed = tournamentRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_REQUEST", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.action === "start") {
      const preset = parsed.data.presetId ?
        findTournamentPreset(parsed.data.presetId) : null;
      if (parsed.data.presetId && !preset) {
        return errorResponse(new Error("Tournament preset was not found."), 404);
      }
      const tournament = preset ? new StructuredTournamentEngine({
        preset: tournamentPresetSchema.parse({
          ...preset,
          botMix: parsed.data.botMix ?? preset.botMix,
        }),
        templateId: parsed.data.templateId,
        seed: parsed.data.seed,
        profileOverrides: parsed.data.profileOverrides,
      }) : new TournamentEngine({
        startingStackBb: parsed.data.startingStackBb,
        levelMinutes: parsed.data.levelMinutes,
        templateId: parsed.data.templateId,
        seed: parsed.data.seed,
        profileOverrides: parsed.data.profileOverrides,
      });
      tournament.start();
      tournaments.set(tournament.id, tournament);
      return NextResponse.json({ tournament: tournament.snapshot() });
    }

    const tournament = tournaments.get(parsed.data.tournamentId);
    if (!tournament) {
      return NextResponse.json({ error: "TOURNAMENT_NOT_FOUND" }, { status: 404 });
    }

    if (parsed.data.action === "act") {
      tournament.act(
        parsed.data.pokerAction as TournamentAction,
        parsed.data.amount,
      );
      const structured = tournament as StructuredTournamentEngine;
      if (typeof structured.latestHeroDecision === "function") {
        const decision = structured.latestHeroDecision();
        if (decision && decision.snapshot.activePlayers === 2) {
          const opponent = decision.snapshot.players.find((player) => !player.isHero);
          const { range, source } = solverRangeForBot(opponent?.templateId);
          try {
            const solverRequest = tournamentSnapshotToSolverRequest(
              decision.snapshot,
              range,
              100,
              decision.sequence,
            );
            const endpoint = process.env.POKER_SOLVER_ENDPOINT ?? (
              process.env.NODE_ENV === "production"
                ? "https://us-central1-poker-app-7584b.cloudfunctions.net/solve_holdem_spot"
                : "http://127.0.0.1:5055/solver"
            );
            const response = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(solverRequest),
              cache: "no-store",
              signal: AbortSignal.timeout(120_000),
            });
            if (response.ok) {
              const result = await response.json() as SolverResult;
              const upgraded = solverAssessment(
                decision.snapshot,
                decision.action,
                decision.amount,
                result,
                range,
                source,
                decision.assessment,
              );
              structured.updateHeroDecisionAssessment(
                decision.historyId,
                decision.sequence,
                upgraded,
              );
            } else {
              structured.updateHeroDecisionAssessment(
                decision.historyId,
                decision.sequence,
                {
                  ...decision.assessment,
                  gradeSource: "heuristic",
                  evidence: [
                    ...decision.assessment.evidence,
                    `Solver worker returned HTTP ${response.status}; retaining heuristic grade.`,
                  ],
                  requiresMoreData: true,
                },
              );
            }
          } catch (error) {
            structured.updateHeroDecisionAssessment(
              decision.historyId,
              decision.sequence,
              {
                ...decision.assessment,
                gradeSource: "heuristic",
                evidence: [
                  ...decision.assessment.evidence,
                  `Solver worker unavailable (${error instanceof Error ? error.name : "unknown error"}); retaining heuristic grade.`,
                ],
                requiresMoreData: true,
              },
            );
          }
        }
      }
    } else {
      tournament.nextHand();
    }

    return NextResponse.json({ tournament: tournament.snapshot() });
  } catch (error) {
    return errorResponse(error);
  }
}
