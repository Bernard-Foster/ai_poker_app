import assert from "node:assert/strict";
import { POST as equity } from "@/app/api/equity/route";
import { POST as solver } from "@/app/api/solver/route";
import { POST as coach } from "@/app/api/coach/route";
import { POST as trace } from "@/app/api/bot-trace-coach/route";
import { POST as tournament } from "@/app/api/tournament/route";
import { POST as attempt } from "@/app/api/lessons/[slug]/attempt/route";
import { GET as progress } from "@/app/api/lessons/[slug]/progress/route";
import { GET as lessonDetails } from "@/app/api/lessons/[slug]/route";

async function main() {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  assert(host, "Auth emulator is required");
  async function signUp(anonymous = false) {
    const response = await fetch(
      `http://${host}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(anonymous ? { returnSecureToken: true } : {
          email: "route-user@example.test",
          password: "example-password",
          returnSecureToken: true,
        }),
      },
    );
    assert(response.ok);
    return await response.json() as { idToken: string; localId: string };
  }
  const user = await signUp();
  const guest = await signUp(true);
  const post = (url: string, token?: string, body = "{}") => new Request(url, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  const routes = [equity, solver, coach, trace, tournament];
  for (const route of routes) {
    assert.equal((await route(post("http://localhost/api/test"))).status, 401);
    assert.equal((await route(post("http://localhost/api/test", "invalid"))).status, 401);
    assert.equal((await route(post("http://localhost/api/test", guest.idToken))).status, 403);
  }
  const lesson = { params: Promise.resolve({ slug: "opening-ranges" }) };
  assert.equal((await attempt(post("http://localhost/api/lessons/test/attempt"), lesson)).status, 401);
  const lessonRequest = (token?: string) => new Request("http://localhost/api/lessons/opening-ranges", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  assert.equal((await lessonDetails(lessonRequest(), lesson)).status, 401);
  assert.equal((await lessonDetails(lessonRequest(guest.idToken), lesson)).status, 403);
  const registeredLesson = await lessonDetails(lessonRequest(user.idToken), lesson);
  assert.equal(registeredLesson.status, 200);
  assert.equal(registeredLesson.headers.get("cache-control"), "private, no-store");
  assert.equal((await registeredLesson.json()).premiumAccess, true);
  const deniedProgress = await progress(new Request(
    "http://localhost/api/lessons/test/progress?learnerId=other",
    { headers: { Authorization: `Bearer ${user.idToken}` } },
  ), lesson);
  assert.equal(deniedProgress.status, 403);
  assert.equal(deniedProgress.headers.get("cache-control"), "private, no-store");

  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async (_url, init) => {
    upstreamCalls += 1;
    assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${user.idToken}`);
    return Response.json({ ok: true });
  };
  try {
    const response = await equity(post(
      "http://localhost/api/equity",
      user.idToken,
      JSON.stringify({ ranges: ["AsKh", "QdQc"], board: "", iterations: 100 }),
    ));
    assert.equal(response.status, 200);
    assert.equal(upstreamCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log("Authenticated route smoke passed.");
}

void main();
