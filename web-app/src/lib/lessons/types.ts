import { z } from "zod";

export const lessonChoiceSchema = z.object({
  id: z.string(),
  label: z.string(),
  isRecommended: z.boolean().optional(),
  feedback: z.string(),
});

export const lessonQuestionSchema = z.object({
  id: z.string(),
  title: z.string(),
  prompt: z.string(),
  choices: z.array(lessonChoiceSchema).min(2),
});

export const lessonStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(["concept", "video", "decision", "recap"]),
  summary: z.string(),
  durationSeconds: z.int().nonnegative(),
  videoAssetId: z.string().optional(),
  question: lessonQuestionSchema.optional(),
});

export const lessonSchema = z.object({
  slug: z.string(),
  title: z.string(),
  stage: z.enum([
    "early-stage",
    "middle-stage",
    "bubble",
    "in-the-money",
    "final-two-tables",
    "final-table",
    "heads-up",
  ]),
  description: z.string(),
  version: z.int().positive(),
  estimatedMinutes: z.int().positive(),
  masteryPoints: z.int().positive(),
  prerequisites: z.array(z.string()),
  tags: z.array(z.string()),
  steps: z.array(lessonStepSchema).min(1),
});

export type LessonChoice = z.infer<typeof lessonChoiceSchema>;
export type LessonQuestion = z.infer<typeof lessonQuestionSchema>;
export type LessonStep = z.infer<typeof lessonStepSchema>;
export type Lesson = z.infer<typeof lessonSchema>;

export type LessonSummary = Pick<
  Lesson,
  | "slug"
  | "title"
  | "stage"
  | "description"
  | "version"
  | "estimatedMinutes"
  | "masteryPoints"
  | "tags"
> & {
  stepCount: number;
};
