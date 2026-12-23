import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";

async function main() {
  const source = resolve(process.cwd(), "..", "examples", "bot-trace-runs", "heads-up-1-seed-101.txt");
  const output = resolve(process.cwd(), "bot-trace-coach-request.json");
  const parsed = parseRiverLabHistory(await readFile(source, "utf8"));
  assert.equal(parsed.errors.length, 0);
  const hand = parsed.hands.find((candidate) => candidate.handNumber === 14);
  assert(hand);
  const action = hand.actions.find((candidate) => candidate.botTrace?.traceVersion === 2);
  assert(action);
  const request = { hand, actionSequence: action.sequence, dryRun: true };
  await writeFile(output, JSON.stringify(request), "utf8");
  console.log(JSON.stringify({ output, handNumber: hand.handNumber, actionSequence: action.sequence, bytes: Buffer.byteLength(JSON.stringify(request)) }));
}

void main();
