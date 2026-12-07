import type {
  PracticeAction,
  PracticeGraph,
  PracticeNode,
} from "@/lib/reviews/practice";

export type BranchStep = {
  nodeId: string;
  actionId: string;
  actionLabel: string;
  assessment: PracticeAction["assessment"];
  feedback: string;
  outcome: PracticeAction["outcome"];
};

export type BranchSession = {
  graphSlug: string;
  graphVersion: number;
  nodeId: string;
  history: BranchStep[];
  status: "active" | "folded" | "complete";
};

export function startBranchSession(graph: PracticeGraph): BranchSession {
  return {
    graphSlug: graph.slug,
    graphVersion: graph.version,
    nodeId: graph.entryNodeId,
    history: [],
    status: "active",
  };
}

export function getBranchNode(
  graph: PracticeGraph,
  session: BranchSession,
): PracticeNode {
  const node = graph.nodes.find((candidate) => candidate.id === session.nodeId);
  if (!node) throw new Error(`Practice node ${session.nodeId} does not exist.`);
  return node;
}

export function chooseBranchAction(
  graph: PracticeGraph,
  session: BranchSession,
  actionId: string,
): BranchSession {
  if (session.status !== "active") return session;

  const node = getBranchNode(graph, session);
  const action = node.actions.find((candidate) => candidate.id === actionId);
  if (!action) throw new Error(`Action ${actionId} is not legal at ${node.id}.`);

  const step: BranchStep = {
    nodeId: node.id,
    actionId: action.id,
    actionLabel: action.label,
    assessment: action.assessment,
    feedback: action.feedback,
    outcome: action.outcome,
  };

  return {
    ...session,
    nodeId: action.nextNodeId ?? node.id,
    history: [...session.history, step],
    status: action.outcome === "continue" ? "active" : action.outcome,
  };
}

export function branchScore(session: BranchSession) {
  if (session.history.length === 0) return 0;
  const recommended = session.history.filter(
    (step) => step.assessment === "recommended",
  ).length;
  return Math.round((recommended / session.history.length) * 100);
}
