import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POST } from "@/app/api/bot-trace-coach/route";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";

async function main() {
  assert(process.env.FIREBASE_AUTH_EMULATOR_HOST, "Auth emulator is required");
  const signup = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "coach@example.test", password: "example-password", returnSecureToken: true }),
    },
  );
  assert(signup.ok);
  const { idToken } = await signup.json() as { idToken: string };
  const hand = parseRiverLabHistory(
    readFileSync("../examples/bot-trace-runs/heads-up-1-seed-101.txt", "utf8"),
  ).hands[1];
  const action = hand.actions.find((candidate) => candidate.botTrace);
  assert(action);
  process.env.GEMINI_COACH_ENDPOINT = "https://example.test/coach";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), `Bearer ${idToken}`);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.promptVersion, 1);
    assert.match(body.prompt, /RIVERLAB_TRACE_PAYLOAD_BEGIN/);
    return new Response("Grounded explanation", { status: 200 });
  };
  try {
    const response = await POST(new Request("http://localhost/api/bot-trace-coach", {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ hand, actionSequence: action.sequence }),
    }));
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "Grounded explanation");
    const invalid = await POST(new Request("http://localhost/api/bot-trace-coach", {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ hand, actionSequence: 99999 }),
    }));
    assert.equal(invalid.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log("Bot trace coach route smoke passed.");
}

void main();
