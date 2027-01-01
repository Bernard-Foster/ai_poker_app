import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRegisteredUser } from "@/lib/firebase/require-user";

const equityRequestSchema = z.object({
  ranges: z.array(z.string().trim().min(1)).min(2).max(9),
  board: z.string().default(""),
  iterations: z.number().int().min(100).max(100_000).default(25_000),
});

export async function POST(request: Request) {
  const user = await requireRegisteredUser(request);
  if (user instanceof NextResponse) return user;
  const parsed = equityRequestSchema.safeParse(
    await request.json().catch(() => null),
  );

  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_REQUEST", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const endpoint = process.env.POKER_EQUITY_ENDPOINT ?? (
    process.env.NODE_ENV === "production"
      ? "https://us-central1-poker-app-7584b.cloudfunctions.net/calculate_equity_secure"
      : "http://127.0.0.1:5055/equity"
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
        error: "EQUITY_WORKER_UNAVAILABLE",
        message: "Start the PokerKit equity worker or configure POKER_EQUITY_ENDPOINT.",
      },
      { status: 503 },
    );
  }
}
