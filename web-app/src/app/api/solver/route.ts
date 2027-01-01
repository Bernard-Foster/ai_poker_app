import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRegisteredUser } from "@/lib/firebase/require-user";

const cardRank = "AKQJT98765432";
const cardSuit = "shdc";
const handPattern = new RegExp(`^[${cardRank}][${cardSuit}][${cardRank}][${cardSuit}]$`);
const cardPattern = `[${cardRank}][${cardSuit}]`;
const boardPattern = new RegExp(`^(?:|(?:${cardPattern}){3,5})$`);

const solverRequestSchema = z.object({
  hero: z.string().regex(handPattern),
  opponentRange: z.string().trim().min(1).max(1_024),
  board: z.string().regex(boardPattern),
  pot: z.number().int().positive(),
  stacks: z.tuple([
    z.number().int().nonnegative(),
    z.number().int().nonnegative(),
  ]),
  iterations: z.number().int().min(100).max(100_000).default(10_000),
  seed: z.number().int().default(0),
  rootState: z.object({
    actor: z.literal(0),
    stacks: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    contributed: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    invested: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    pendingBet: z.number().int().nonnegative(),
    raisesThisStreet: z.number().int().nonnegative().max(1),
    checked: z.boolean(),
    heroPosition: z.string().trim().min(1).max(16),
    smallBlind: z.number().int().nonnegative(),
    bigBlind: z.number().int().nonnegative(),
    ante: z.number().int().nonnegative(),
    actionHistory: z.array(z.object({
      street: z.enum(["preflop", "flop", "turn", "river"]),
      actor: z.union([z.literal(0), z.literal(1)]),
      action: z.enum(["post", "fold", "check", "call", "bet", "raise", "all-in"]),
      amount: z.number().int().nonnegative(),
    })).max(256).default([]),
  }).optional(),
});

export async function POST(request: Request) {
  const user = await requireRegisteredUser(request);
  if (user instanceof NextResponse) return user;
  const parsed = solverRequestSchema.safeParse(
    await request.json().catch(() => null),
  );

  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_REQUEST", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const endpoint = process.env.POKER_SOLVER_ENDPOINT ?? (
    process.env.NODE_ENV === "production"
      ? "https://us-central1-poker-app-7584b.cloudfunctions.net/solve_holdem_spot_secure"
      : "http://127.0.0.1:5055/solver"
  );

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });

    const body = await response.json();
    return NextResponse.json(body, { status: response.status });
  } catch {
    return NextResponse.json(
      {
        error: "SOLVER_WORKER_UNAVAILABLE",
        message:
          "Start the PokerKit solver worker or configure POKER_SOLVER_ENDPOINT.",
      },
      { status: 503 },
    );
  }
}
