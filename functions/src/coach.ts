import {GoogleGenAI} from "@google/genai";
import {onRequest} from "firebase-functions/v2/https";

const MAX_BODY_BYTES = 24 * 1024;
const MODEL = process.env.GEMINI_COACH_MODEL || "gemini-2.5-flash";
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.GCLOUD_PROJECT || "poker-app-7584b";
const LOCATION = process.env.GEMINI_LOCATION || "us-central1";

const gemini = new GoogleGenAI({
  vertexai: true,
  project: PROJECT_ID,
  location: LOCATION,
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
  if (!isCoachFacts(request.body?.facts)) {
    response.status(400).json({
      error: "INVALID_COACH_FACTS",
      message: "A validated CoachFacts payload is required.",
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
          text: [
            "Explain this verified hand decision without recalculating it.",
            JSON.stringify(request.body.facts),
          ].join("\n\n"),
        }],
      }],
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0.25,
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
