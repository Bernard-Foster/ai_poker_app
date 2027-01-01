import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRegisteredUser } from "@/lib/firebase/require-user";
import { lessonRepository } from "@/lib/lessons/lessons";

const attemptSchema = z.object({
  stepId: z.string().min(1),
  questionId: z.string().min(1),
  choiceId: z.string().min(1),
});

type AttemptRouteContext = {
  params: Promise<{ slug: string }>;
};

export async function POST(request: Request, context: AttemptRouteContext) {
  const user = await requireRegisteredUser(request);
  if (user instanceof NextResponse) return user;
  const { slug } = await context.params;
  const lesson = lessonRepository.findBySlug(slug);

  if (!lesson) {
    return NextResponse.json(
      { error: "LESSON_NOT_FOUND", message: `No lesson exists for ${slug}.` },
      { status: 404 },
    );
  }

  const parsed = attemptSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_ATTEMPT", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const step = lesson.steps.find((candidate) => candidate.id === parsed.data.stepId);
  const question = step?.question;
  const choice = question?.choices.find(
    (candidate) => candidate.id === parsed.data.choiceId,
  );

  if (!question || question.id !== parsed.data.questionId || !choice) {
    return NextResponse.json(
      { error: "DECISION_NOT_FOUND", message: "The step, question, or choice is invalid." },
      { status: 400 },
    );
  }

  return NextResponse.json({
    correct: choice.isRecommended === true,
    feedback: choice.feedback,
    stepId: step.id,
    questionId: question.id,
    choiceId: choice.id,
  });
}
