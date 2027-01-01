import { NextResponse } from "next/server";
import { requireRegisteredUser } from "@/lib/firebase/require-user";
import {
  parseBotTraceCoachBody,
  promptFromBotTraceCoachRequest,
} from "@/lib/tournament/bot-trace-coach-request";

function errorResponse(code: string, status: number) {
  return NextResponse.json({ error: code }, { status });
}

export async function POST(request: Request) {
  const user = await requireRegisteredUser(request);
  if (user instanceof NextResponse) return user;
  let input;
  try {
    input = parseBotTraceCoachBody(await request.text());
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVALID_TRACE_COACH_REQUEST";
    return errorResponse(code, code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
  }

  let prepared;
  try {
    prepared = promptFromBotTraceCoachRequest(input);
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVALID_TRACE_COACH_REQUEST";
    return errorResponse(code, 400);
  }

  if (input.dryRun) {
    return NextResponse.json({
      mode: "dry-run",
      promptVersion: prepared.prompt.promptVersion,
      actionSequence: prepared.action.sequence,
      stageCount: prepared.action.botTrace?.stages.length ?? 0,
      prompt: prepared.prompt,
    });
  }

  const endpoint = process.env.GEMINI_COACH_ENDPOINT;
  if (!endpoint) {
    return errorResponse("COACH_UNAVAILABLE", 503);
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.token}`,
      },
      body: JSON.stringify({
        promptVersion: prepared.prompt.promptVersion,
        systemInstruction: prepared.prompt.systemInstruction,
        prompt: prepared.prompt.userPrompt,
      }),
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
    return errorResponse("COACH_UNAVAILABLE", 503);
  }
}
