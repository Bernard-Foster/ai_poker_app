import { NextResponse } from "next/server";
import { z } from "zod";
import {
  TournamentEngine,
  type TournamentAction,
} from "@/lib/tournament/engine";

const startSchema = z.object({
  action: z.literal("start"),
  startingStackBb: z.union([z.literal(15), z.literal(25), z.literal(40), z.literal(60)]),
  levelMinutes: z.union([z.literal(2), z.literal(4), z.literal(6), z.literal(10)]),
  templateId: z.string().min(1),
  seed: z.number().int().optional(),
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
  amount: z.number().int().positive().optional(),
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

type TournamentStore = Map<string, TournamentEngine>;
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
  const tournamentId = new URL(request.url).searchParams.get("tournamentId");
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
      const tournament = new TournamentEngine({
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
