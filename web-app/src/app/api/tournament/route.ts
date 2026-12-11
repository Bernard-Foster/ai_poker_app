import { NextResponse } from "next/server";
import { z } from "zod";
import {
  TournamentEngine,
  type TournamentAction,
} from "@/lib/tournament/engine";
import { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";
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
    } else {
      tournament.nextHand();
    }

    return NextResponse.json({ tournament: tournament.snapshot() });
  } catch (error) {
    return errorResponse(error);
  }
}
