import { z } from "zod";
import type { ReviewCard, ReviewStreet } from "@/lib/reviews/templates";

export const practiceActionKindSchema = z.enum([
  "fold",
  "check",
  "call",
  "bet",
  "raise",
]);

export const practiceActionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: practiceActionKindSchema,
  amount: z.number().nonnegative().optional(),
  assessment: z.enum(["recommended", "acceptable", "mistake"]),
  feedback: z.string().min(1),
  nextNodeId: z.string().min(1).nullable(),
  outcome: z.enum(["continue", "folded", "complete"]),
});

export const practiceNodeSchema = z.object({
  id: z.string().min(1),
  street: z.enum(["Preflop", "Flop", "Turn", "River"]),
  title: z.string().min(1),
  prompt: z.string().min(1),
  boardCardCount: z.int().min(0).max(5),
  pot: z.number().nonnegative(),
  amountToCall: z.number().nonnegative(),
  heroEquity: z.number().min(0).max(100),
  requiredEquity: z.number().min(0).max(100),
  actions: z.array(practiceActionSchema).min(2),
  coachNote: z.object({
    lede: z.string().min(1),
    concept: z.string().min(1),
  }),
});

export const practiceGraphSchema = z.object({
  schemaVersion: z.literal(1),
  slug: z.string().min(1),
  version: z.int().positive(),
  entryNodeId: z.string().min(1),
  nodes: z.array(practiceNodeSchema).min(1),
}).superRefine((graph, context) => {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  if (nodes.size !== graph.nodes.length) {
    context.addIssue({
      code: "custom",
      message: "Practice node IDs must be unique.",
    });
  }
  if (!nodes.has(graph.entryNodeId)) {
    context.addIssue({
      code: "custom",
      message: "Practice entry node does not exist.",
    });
  }
  for (const node of graph.nodes) {
    const actionIds = new Set(node.actions.map((action) => action.id));
    if (actionIds.size !== node.actions.length) {
      context.addIssue({
        code: "custom",
        message: `Action IDs in ${node.id} must be unique.`,
      });
    }
    if (!node.actions.some((action) => action.assessment === "recommended")) {
      context.addIssue({
        code: "custom",
        message: `${node.id} needs one recommended action.`,
      });
    }
    for (const action of node.actions) {
      if (action.outcome === "continue" && !action.nextNodeId) {
        context.addIssue({
          code: "custom",
          message: `${action.id} continues without a next node.`,
        });
      }
      if (action.nextNodeId && !nodes.has(action.nextNodeId)) {
        context.addIssue({
          code: "custom",
          message: `${action.id} points to missing node ${action.nextNodeId}.`,
        });
      }
      if (action.outcome !== "continue" && action.nextNodeId !== null) {
        context.addIssue({
          code: "custom",
          message: `${action.id} must be terminal without a next node.`,
        });
      }
    }
  }
});

export type PracticeActionKind = z.infer<typeof practiceActionKindSchema>;
export type PracticeAction = z.infer<typeof practiceActionSchema>;
export type PracticeNode = z.infer<typeof practiceNodeSchema>;
export type PracticeGraph = z.infer<typeof practiceGraphSchema>;

export type PracticeScenario = {
  graph: PracticeGraph;
  heroCards: ReviewCard[];
  board: ReviewCard[];
};

export const streetOrder: ReviewStreet[] = [
  "Preflop",
  "Flop",
  "Turn",
  "River",
];

export function visibleBoard(
  scenario: Pick<PracticeScenario, "board">,
  node: PracticeNode,
): ReviewCard[] {
  return scenario.board.slice(0, node.boardCardCount);
}
