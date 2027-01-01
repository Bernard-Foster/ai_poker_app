import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRegisteredUser } from "@/lib/firebase/require-user";

const MAX_BODY_BYTES = 24 * 1024;

const coachFactsSchema = z.object({
  street: z.string().min(1).max(32),
  heroCards: z.array(z.string().min(2).max(3)).min(2).max(2),
  board: z.array(z.string().min(2).max(3)).max(5),
  heroAction: z.string().min(1).max(80),
  recommendedAction: z.string().min(1).max(80),
  grade: z.string().max(32).nullable(),
  confidence: z.object({
    level: z.enum(["high", "medium", "low"]),
    reasons: z.array(z.string().max(160)).max(8).optional(),
  }),
  pot: z.number().finite().nonnegative(),
  amountToCall: z.number().finite().nonnegative(),
  effectiveStack: z.number().finite().nonnegative(),
  potOdds: z.number().finite().nonnegative(),
  requiredEquity: z.number().finite().min(0).max(100),
  heroEquity: z.number().finite().min(0).max(100),
  equityAdvantage: z.number().finite(),
  spr: z.number().finite().nonnegative(),
  actions: z.array(z.object({
    action: z.string().min(1).max(80),
    estimatedEv: z.number().finite(),
    evLoss: z.number().finite().nonnegative(),
  })).min(1).max(6),
  rangeSummary: z.object({
    base: z.string().min(1).max(500),
    tight: z.string().max(500).optional(),
    wide: z.string().max(500).optional(),
    source: z.string().min(1).max(120),
    isRangeSensitive: z.boolean(),
  }),
  keyFactors: z.array(z.string().max(200)).max(10),
});

const coachRequestSchema = z.object({ facts: coachFactsSchema });

export async function POST(request: Request) {
  const user = await requireRegisteredUser(request);
  if (user instanceof NextResponse) return user;
  const endpoint = process.env.GEMINI_COACH_ENDPOINT;
  if (!endpoint) {
    return NextResponse.json(
      {
        error: "COACH_UNAVAILABLE",
        message: "Configure GEMINI_COACH_ENDPOINT to enable AI explanations.",
      },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "PAYLOAD_TOO_LARGE" },
      { status: 413 },
    );
  }

  let input: unknown;
  try {
    input = JSON.parse(rawBody || "null") as unknown;
  } catch {
    return NextResponse.json(
      { error: "INVALID_COACH_FACTS" },
      { status: 400 },
    );
  }

  const parsed = coachRequestSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_COACH_FACTS", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
      signal: AbortSignal.timeout(50_000),
    });

    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("Content-Type") ?? "text/plain",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      {
        error: "COACH_UNAVAILABLE",
        message: "The AI coach is temporarily unavailable.",
      },
      { status: 503 },
    );
  }
}
