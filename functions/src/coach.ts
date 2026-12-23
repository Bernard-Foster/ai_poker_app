import {GoogleGenAI} from "@google/genai";
import {onRequest} from "firebase-functions/v2/https";

const MAX_BODY_BYTES = 64 * 1024;
const MODEL = process.env.GEMINI_COACH_MODEL || "gemini-flash-latest";
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.GCLOUD_PROJECT || "poker-app-7584b";
const LOCATION = process.env.GEMINI_LOCATION || "us-central1";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_API_KEY;

const gemini = GEMINI_API_KEY ? new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
}) : new GoogleGenAI({
  enterprise: true,
  project: PROJECT_ID,
  location: LOCATION,
  apiVersion: "v1",
});

const SYSTEM_INSTRUCTION = `
You are the RiverLab poker coach.

You receive verified CoachFacts from the deterministic review pipeline.
Explain the decision clearly and briefly for a tournament player.
Use the supplied numbers as facts. Do not recalculate or invent cards, pot
sizes, stack sizes, equity, EV, ranges, grades, or confidence values.

Rules:
- Separate actual result from decision quality.
- Mention uncertainty when confidence is medium or low.
- Call range-sensitive spots range-sensitive.
- Use no markdown tables.
- Do not claim solver precision.
- Do not provide gambling advice, deposits, wagering, or real-money
  recommendations.
- End with one concrete practice focus.
`;

type BotTracePromptRequest = {
  promptVersion: number;
  systemInstruction: string;
  prompt: string;
};

type CoachFacts = {
  street: string;
  heroCards: string[];
  board: string[];
  heroAction: string;
  recommendedAction: string;
  grade: string | null;
  confidence: {
    level: "high" | "medium" | "low";
    reasons?: string[];
  };
  pot: number;
  amountToCall: number;
  effectiveStack: number;
  potOdds: number;
  requiredEquity: number;
  heroEquity: number;
  equityAdvantage: number;
  spr: number;
  actions: Array<{
    action: string;
    estimatedEv: number;
    evLoss: number;
  }>;
  rangeSummary: {
    base: string;
    tight?: string;
    wide?: string;
    source: string;
    isRangeSensitive: boolean;
  };
  keyFactors: string[];
};

/**
 * Checks that a value is a finite number.
 * @param {unknown} value Candidate value.
 * @return {boolean} Whether the value is a finite number.
 */
function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Checks that a value is an array of strings.
 * @param {unknown} value Candidate value.
 * @return {boolean} Whether the value is a string array.
 */
function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) &&
    value.every((item) => typeof item === "string");
}

/**
 * Validates the complete trace-v2 prompt envelope.
 * @param {unknown} value Candidate trace prompt request.
 * @return {boolean} Whether the request can be sent to Gemini.
 */
export function isBotTracePromptRequest(
  value: unknown,
): value is BotTracePromptRequest {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  if (data.promptVersion !== 1 ||
      typeof data.systemInstruction !== "string" ||
      data.systemInstruction.length < 200 ||
      data.systemInstruction.length > 12_000 ||
      typeof data.prompt !== "string" ||
      data.prompt.length < 500 ||
      data.prompt.length > 48_000) {
    return false;
  }
  const begin = data.prompt.indexOf("RIVERLAB_TRACE_PAYLOAD_BEGIN");
  const end = data.prompt.indexOf("RIVERLAB_TRACE_PAYLOAD_END");
  if (begin < 0 || end <= begin) return false;
  try {
    const json = data.prompt.slice(
      begin + "RIVERLAB_TRACE_PAYLOAD_BEGIN".length,
      end,
    );
    const payload = JSON.parse(json) as {
      decision?: {trace?: {
        traceVersion?: number;
        stages?: Array<{sequence?: number; kind?: string}>;
      }};
    };
    const trace = payload.decision?.trace;
    return trace?.traceVersion === 2 &&
      Array.isArray(trace.stages) &&
      trace.stages.length === 11 &&
      trace.stages.every((stage, index) =>
        stage.sequence === index && typeof stage.kind === "string",
      ) &&
      trace.stages[10]?.kind === "outcome";
  } catch {
    return false;
  }
}

/**
 * Validates the minimum structured facts from the review pipeline.
 * @param {unknown} value Candidate coach facts.
 * @return {boolean} Whether the value can be used as coach facts.
 */
function isCoachFacts(value: unknown): value is CoachFacts {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  const confidence = data.confidence as Record<string, unknown> | undefined;
  const rangeSummary = data.rangeSummary as Record<string, unknown> | undefined;
  return typeof data.street === "string" &&
    isStringArray(data.heroCards) &&
    isStringArray(data.board) &&
    typeof data.heroAction === "string" &&
    typeof data.recommendedAction === "string" &&
    (data.grade === null || typeof data.grade === "string") &&
    !!confidence &&
    ["high", "medium", "low"].includes(String(confidence.level)) &&
    isNumber(data.pot) &&
    isNumber(data.amountToCall) &&
    isNumber(data.effectiveStack) &&
    isNumber(data.potOdds) &&
    isNumber(data.requiredEquity) &&
    isNumber(data.heroEquity) &&
    isNumber(data.equityAdvantage) &&
    isNumber(data.spr) &&
    Array.isArray(data.actions) &&
    !!rangeSummary &&
    typeof rangeSummary.base === "string" &&
    typeof rangeSummary.source === "string" &&
    typeof rangeSummary.isRangeSensitive === "boolean" &&
    isStringArray(data.keyFactors);
}

export const explainHand = onRequest({
  cors: true,
  maxInstances: 2,
  timeoutSeconds: 45,
  memory: "512MiB",
}, async (request, response) => {
  if (request.method !== "POST") {
    response.status(405).json({error: "METHOD_NOT_ALLOWED"});
    return;
  }
  if ((request.rawBody?.length ?? 0) > MAX_BODY_BYTES) {
    response.status(413).json({error: "PAYLOAD_TOO_LARGE"});
    return;
  }
  const tracePrompt = isBotTracePromptRequest(request.body) ?
    request.body : null;
  const coachFacts = isCoachFacts(request.body?.facts) ?
    request.body.facts : null;
  if (!tracePrompt && !coachFacts) {
    response.status(400).json({
      error: "INVALID_COACH_REQUEST",
      message: "A validated CoachFacts or trace-v2 prompt payload is required.",
    });
    return;
  }

  try {
    response.set("Content-Type", "text/plain; charset=utf-8");
    response.status(200);
    const stream = await gemini.models.generateContentStream({
      model: MODEL,
      contents: [{
        role: "user",
        parts: [{
          text: tracePrompt ? tracePrompt.prompt : [
            "Explain this verified hand decision without recalculating it.",
            JSON.stringify(coachFacts),
          ].join("\n\n"),
        }],
      }],
      config: {
        systemInstruction: tracePrompt ?
          tracePrompt.systemInstruction : SYSTEM_INSTRUCTION,
        temperature: 0.2,
      },
    });

    for await (const chunk of stream) {
      const text = chunk.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("") || "";
      if (text) response.write(text);
    }
    response.end();
  } catch (error) {
    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(503).json({
      error: "GEMINI_UNAVAILABLE",
      message: error instanceof Error ?
        error.message : "Gemini request failed.",
    });
  }
});
