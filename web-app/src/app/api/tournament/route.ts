import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRegisteredUser } from "@/lib/firebase/require-user";
import {
  TournamentEngine,
} from "@/lib/tournament/engine";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
import { tournamentSnapshotToSolverRequest } from "@/lib/tournament/solver-request";
import { solverRangeForBot } from "@/lib/tournament/solver-ranges";
import { solverAssessment, type SolverResult } from "@/lib/tournament/solver-grading";
import {
  findTournamentPreset,
  tournamentPresetSchema,
} from "@/lib/tournament/structures";
import {
  createTournament,
  readTournament,
  TournamentConflict,
  TournamentNotFound,
  updateTournament,
} from "@/lib/tournament/server-store";

const startSchema = z.object({
  action: z.literal("start"),
  startingStackBb: z.number().int().positive().max(1_000),
  startingStackBbOverride: z.number().int().positive().max(1_000).optional(),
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
  expectedRevision: z.number().int().nonnegative().optional(),
});

const nextSchema = z.object({
  action: z.literal("next-hand"),
  tournamentId: z.string().min(1),
  expectedRevision: z.number().int().nonnegative().optional(),
});

const tournamentRequestSchema = z.discriminatedUnion("action", [
  startSchema,
  heroActionSchema,
  nextSchema,
]);

function errorResponse(error: unknown, status = 400) {
  if (error instanceof TournamentConflict) {
    return NextResponse.json({ error: "TOURNAMENT_CONFLICT", message: error.message }, { status: 409 });
  }
  if (error instanceof TournamentNotFound) {
    return NextResponse.json({ error: "TOURNAMENT_NOT_FOUND", message: error.message }, { status: 404 });
  }
  return NextResponse.json(
    {
      error: "TOURNAMENT_REQUEST_FAILED",
      message: error instanceof Error ? error.message : "Tournament request failed.",
    },
    { status },
  );
}

class TournamentActionError extends Error {}

export async function GET(request: Request) {
  const response = await getTournament(request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

async function getTournament(request: Request) {
  const user = await requireRegisteredUser(request);
  if (user instanceof NextResponse) return user;
  const url = new URL(request.url);
  const tournamentId = url.searchParams.get("tournamentId");
  if (!tournamentId) {
    return NextResponse.json(
      { error: "TOURNAMENT_ID_REQUIRED" },
      { status: 400 },
    );
  }

  try {
    const { tournament, revision } = await readTournament(tournamentId, user.uid);
    if (url.searchParams.get("history") === "true") {
      const history = "history" in tournament ? tournament.history() : [];
      return NextResponse.json({ history });
    }
    return NextResponse.json({ tournament: { ...tournament.snapshot(), revision } });
  } catch (error) {
    console.error("Unable to read tournament:", error);
    return errorResponse(error, 503);
  }
}

export async function POST(request: Request) {
  const user = await requireRegisteredUser(request);
  if (user instanceof NextResponse) return user;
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
          startingChips: parsed.data.startingStackBbOverride === undefined
            ? preset.startingChips
            : parsed.data.startingStackBbOverride * preset.levels[0].bigBlind,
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
      const snapshot = tournament.snapshot();
      await createTournament(tournament, user.uid);
      return NextResponse.json({ tournament: { ...snapshot, revision: 0 } });
    }

    const action = parsed.data;
    const updated = await updateTournament(action.tournamentId, user.uid, (tournament) => {
      try {
        if (action.action === "act") tournament.act(action.pokerAction, action.amount);
        else tournament.nextHand();
      } catch (error) {
        throw new TournamentActionError(error instanceof Error ? error.message : "Tournament action failed.");
      }
      return {
        snapshot: tournament.snapshot(),
        decision: action.action === "act" && tournament instanceof StructuredTournamentEngine
          ? tournament.latestHeroDecision() : null,
      };
    }, action.expectedRevision);
    let snapshot = { ...updated.result.snapshot, revision: updated.revision };
    const decision = updated.result.decision;
    if (decision && decision.snapshot.activePlayers === 2) {
          const opponent = decision.snapshot.players.find((player) => !player.isHero);
          const { range, source } = solverRangeForBot(opponent?.templateId);
          let assessment = decision.assessment;
          try {
            const solverRequest = tournamentSnapshotToSolverRequest(
              decision.snapshot,
              range,
              100,
              decision.sequence,
            );
            const endpoint = process.env.POKER_SOLVER_ENDPOINT ?? (
              process.env.NODE_ENV === "production"
                ? "https://us-central1-poker-app-7584b.cloudfunctions.net/solve_holdem_spot_secure"
                : "http://127.0.0.1:5055/solver"
            );
            const response = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
              body: JSON.stringify(solverRequest),
              cache: "no-store",
              signal: AbortSignal.timeout(120_000),
            });
            if (response.ok) {
              const result = await response.json() as SolverResult;
              assessment = solverAssessment(
                decision.snapshot,
                decision.action,
                decision.amount,
                result,
                range,
                source,
                decision.assessment,
              );
            } else {
              assessment = {
                  ...decision.assessment,
                  gradeSource: "heuristic",
                  evidence: [
                    ...decision.assessment.evidence,
                    `Solver worker returned HTTP ${response.status}; retaining heuristic grade.`,
                  ],
                  requiresMoreData: true,
                };
            }
          } catch (error) {
            assessment = {
                ...decision.assessment,
                gradeSource: "heuristic",
                evidence: [
                  ...decision.assessment.evidence,
                  `Solver worker unavailable (${error instanceof Error ? error.name : "unknown error"}); retaining heuristic grade.`,
                ],
                requiresMoreData: true,
              };
          }
          try {
            const graded = await updateTournament(action.tournamentId, user.uid, (tournament) => {
              if (tournament instanceof StructuredTournamentEngine) {
                tournament.updateHeroDecisionAssessment(decision.historyId, decision.sequence, assessment);
              }
              return tournament.snapshot();
            });
            snapshot = { ...graded.result, revision: graded.revision };
          } catch (error) {
            console.error("Unable to save solver assessment:", error);
          }
    }

    return NextResponse.json({ tournament: snapshot });
  } catch (error) {
    console.error("Tournament request failed:", error);
    return errorResponse(error, error instanceof TournamentActionError ? 400 : 503);
  }
}
