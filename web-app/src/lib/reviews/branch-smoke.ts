import assert from "node:assert/strict";
import {
  branchScore,
  chooseBranchAction,
  getBranchNode,
  startBranchSession,
} from "@/lib/reviews/branch-engine";
import { bluffCatchBranchGraph } from "@/lib/reviews/branch-fixtures";

let session = startBranchSession(bluffCatchBranchGraph);
assert.equal(getBranchNode(bluffCatchBranchGraph, session).street, "Preflop");

session = chooseBranchAction(bluffCatchBranchGraph, session, "call");
assert.equal(session.nodeId, "flop-call-line");
assert.equal(getBranchNode(bluffCatchBranchGraph, session).pot, 720);

session = chooseBranchAction(bluffCatchBranchGraph, session, "call");
session = chooseBranchAction(bluffCatchBranchGraph, session, "call");
assert.equal(session.nodeId, "river-canonical");

session = chooseBranchAction(bluffCatchBranchGraph, session, "call");
assert.equal(session.status, "complete");
assert.equal(branchScore(session), 100);

const folded = chooseBranchAction(
  bluffCatchBranchGraph,
  startBranchSession(bluffCatchBranchGraph),
  "fold",
);
assert.equal(folded.status, "folded");
assert.equal(folded.nodeId, "preflop-open");

let alternate = chooseBranchAction(
  bluffCatchBranchGraph,
  startBranchSession(bluffCatchBranchGraph),
  "raise",
);
assert.equal(alternate.nodeId, "flop-raised-line");
assert.equal(getBranchNode(bluffCatchBranchGraph, alternate).pot, 950);
alternate = chooseBranchAction(bluffCatchBranchGraph, alternate, "check");
alternate = chooseBranchAction(bluffCatchBranchGraph, alternate, "call");
alternate = chooseBranchAction(bluffCatchBranchGraph, alternate, "call");
assert.equal(alternate.status, "complete");
assert.equal(branchScore(alternate), 75);

assert.throws(() => chooseBranchAction(
  bluffCatchBranchGraph,
  startBranchSession(bluffCatchBranchGraph),
  "not-a-legal-action",
));

console.log("Branch drill smoke test passed.");
