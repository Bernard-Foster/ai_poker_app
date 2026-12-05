import { z } from "zod";

export const lessonProgressSchema = z.object({
  learnerId: z.string().min(1).max(120),
  lessonSlug: z.string().min(1),
  currentStepId: z.string().min(1),
  completedStepIds: z.array(z.string()),
  correctDecisionIds: z.array(z.string()),
  masteryPoints: z.int().nonnegative(),
  completedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});

export type LessonProgress = z.infer<typeof lessonProgressSchema>;

export interface LessonProgressRepository {
  get(learnerId: string, lessonSlug: string): Promise<LessonProgress | null>;
  save(progress: LessonProgress): Promise<LessonProgress>;
}

const progressStore = new Map<string, LessonProgress>();

function progressKey(learnerId: string, lessonSlug: string) {
  return `${learnerId}:${lessonSlug}`;
}

export const developmentProgressRepository: LessonProgressRepository = {
  async get(learnerId, lessonSlug) {
    return progressStore.get(progressKey(learnerId, lessonSlug)) ?? null;
  },

  async save(progress) {
    const validated = lessonProgressSchema.parse(progress);
    progressStore.set(
      progressKey(validated.learnerId, validated.lessonSlug),
      validated,
    );
    return validated;
  },
};
