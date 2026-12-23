import assert from "node:assert/strict";
import {isBotTracePromptRequest} from "./coach";

const stages = Array.from({length: 11}, (_, sequence) => ({
  sequence,
  kind: sequence === 10 ? "outcome" : `stage-${sequence}`,
}));
const valid = {
  promptVersion: 1,
  systemInstruction: "x".repeat(500),
  prompt: [
    "x".repeat(500),
    "RIVERLAB_TRACE_PAYLOAD_BEGIN",
    JSON.stringify({
      decision: {trace: {traceVersion: 2, stages}},
    }),
    "RIVERLAB_TRACE_PAYLOAD_END",
  ].join("\n"),
};

assert.equal(isBotTracePromptRequest(valid), true);
assert.equal(isBotTracePromptRequest({
  ...valid,
  promptVersion: 2,
}), false);
assert.equal(isBotTracePromptRequest({
  ...valid,
  prompt: valid.prompt.replace("RIVERLAB_TRACE_PAYLOAD_END", ""),
}), false);
assert.equal(isBotTracePromptRequest({
  ...valid,
  prompt: valid.prompt.replace(
    "\"traceVersion\":2",
    "\"traceVersion\":1",
  ),
}), false);
assert.equal(isBotTracePromptRequest({
  ...valid,
  prompt: "RIVERLAB_TRACE_PAYLOAD_BEGIN\n{}\n" +
    "RIVERLAB_TRACE_PAYLOAD_END",
}), false);
assert.equal(isBotTracePromptRequest({
  ...valid,
  systemInstruction: "short",
}), false);

console.log("Gemini trace prompt validation smoke passed");
