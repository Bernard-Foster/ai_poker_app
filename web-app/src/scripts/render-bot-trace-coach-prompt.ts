import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";
import { buildBotTraceCoachPrompt } from "@/lib/tournament/bot-trace-coach";

async function main() {
  const source = resolve(process.cwd(), "..", "examples", "bot-trace-runs", "heads-up-1-seed-101.txt");
  const output = resolve(process.cwd(), "..", "examples", "bot-trace-runs", "gemini-trace-prompt-review.txt");
  const parsed = parseRiverLabHistory(await readFile(source, "utf8"));
  assert.equal(parsed.errors.length, 0);
  const hand = parsed.hands.at(-1);
  assert(hand);
  const action = hand.actions.find((candidate) => candidate.botTrace?.traceVersion === 2);
  assert(action);
  const prompt = buildBotTraceCoachPrompt(hand, action);
  await writeFile(output, `${prompt.systemInstruction}\n\n--- USER PROMPT ---\n\n${prompt.userPrompt}\n`, "utf8");
  console.log(JSON.stringify({
    output,
    promptVersion: prompt.promptVersion,
    bytes: Buffer.byteLength(prompt.systemInstruction) + Buffer.byteLength(prompt.userPrompt),
    stageCount: action.botTrace?.stages.length,
    handNumber: hand.handNumber,
    action: `${action.type}${action.amount === undefined ? "" : ` ${action.amount}`}`,
  }));
}

void main();
