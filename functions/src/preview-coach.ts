/* eslint-disable require-jsdoc */
import {ApiError, GoogleGenAI} from "@google/genai";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import {defineSecret} from "firebase-functions/params";
import {onRequest} from "firebase-functions/v2/https";
import {logger} from "firebase-functions";
import {
  isBotTracePromptRequest,
  isCoachFacts,
  SYSTEM_INSTRUCTION,
} from "./coach";

const apiKey = defineSecret("GEMINI_API_KEY");
const ownerUid = defineSecret("COACH_PREVIEW_OWNER_UID");
const DAILY_LIMIT = 10;

export async function consumePreviewCoachQuota(uid: string, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const ref = getFirestore().collection("coachPreviewQuota").doc(uid);
  return getFirestore().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data();
    const count = data?.day === day ? data.count : 0;
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error("Invalid coach quota state.");
    }
    if (count >= DAILY_LIMIT) return false;
    transaction.set(ref, {day, count: count + 1});
    return true;
  });
}

export const previewExplainHand = onRequest({
  region: "us-central1",
  secrets: [apiKey, ownerUid],
  cors: false,
  maxInstances: 2,
  timeoutSeconds: 45,
  memory: "512MiB",
}, async (request, response) => {
  if (request.method !== "POST") {
    response.status(405).json({error: "METHOD_NOT_ALLOWED"});
    return;
  }
  const match = /^Bearer (.+)$/.exec(request.header("Authorization") ?? "");
  if (!match) {
    response.status(401).json({
      error: "UNAUTHENTICATED",
      message: "Sign in to use the AI coach.",
    });
    return;
  }
  let uid: string;
  try {
    uid = (await getAuth().verifyIdToken(match[1], true)).uid;
  } catch {
    response.status(401).json({
      error: "UNAUTHENTICATED",
      message: "Your session has expired. Sign in again.",
    });
    return;
  }
  if (!ownerUid.value() || uid !== ownerUid.value()) {
    response.status(403).json({
      error: "FORBIDDEN",
      message: "AI coaching is limited to the preview owner.",
    });
    return;
  }
  if ((request.rawBody?.length ?? 0) > 64 * 1024) {
    response.status(413).json({error: "PAYLOAD_TOO_LARGE"});
    return;
  }
  const facts = request.body?.facts;
  const tracePrompt = isBotTracePromptRequest(request.body) ?
    request.body : null;
  if (!tracePrompt && !isCoachFacts(facts)) {
    response.status(400).json({error: "INVALID_COACH_REQUEST"});
    return;
  }

  try {
    if (!await consumePreviewCoachQuota(uid)) {
      response.status(429).json({
        error: "COACH_QUOTA_EXCEEDED",
        message: "Daily AI coach limit reached. Try again after midnight UTC.",
      });
      return;
    }
    const gemini = new GoogleGenAI({apiKey: apiKey.value()});
    const stream = await gemini.models.generateContentStream({
      model: process.env.GEMINI_COACH_MODEL || "gemini-flash-latest",
      contents: [{
        role: "user",
        parts: [{
          text: tracePrompt ? tracePrompt.prompt :
            "Explain this verified hand decision without recalculating " +
              `it.\n\n${JSON.stringify(facts)}`,
        }],
      }],
      config: {
        systemInstruction: tracePrompt ?
          tracePrompt.systemInstruction : SYSTEM_INSTRUCTION,
        temperature: 0.2,
        maxOutputTokens: 4096,
      },
    });
    let text = "";
    for await (const chunk of stream) {
      text += chunk.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "").join("") || "";
    }
    if (!text.trim()) throw new Error("Gemini returned an empty response.");
    response.set("Content-Type", "text/plain; charset=utf-8");
    response.set("Cache-Control", "no-store");
    response.send(text);
  } catch (error) {
    logger.error("Preview coach request failed", {
      type: error instanceof Error ? error.name : "UnknownError",
      status: error instanceof ApiError ? error.status : undefined,
    });
    if (error instanceof ApiError && error.status === 402) {
      response.status(503).json({
        error: "GEMINI_BILLING_REQUIRED",
        message: "Gemini rejected the request (HTTP 402). " +
          "Check Gemini API billing and available credits in AI Studio.",
      });
      return;
    }
    response.status(503).json({
      error: "COACH_UNAVAILABLE",
      message: "The AI coach is temporarily unavailable.",
    });
  }
});
