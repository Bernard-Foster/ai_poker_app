import { NextResponse } from "next/server";
import { hasValidFirebaseSession } from "@/lib/firebase/server-auth";
import { lessonRepository } from "@/lib/lessons/lessons";
import { getMediaUrl } from "@/lib/media/content-cdn";

type LessonRouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(request: Request, context: LessonRouteContext) {
  const { slug } = await context.params;
  const lesson = lessonRepository.findBySlug(slug);

  if (!lesson) {
    return NextResponse.json(
      { error: "LESSON_NOT_FOUND", message: `No lesson exists for ${slug}.` },
      { status: 404 },
    );
  }

  const canAccessPremium = await hasValidFirebaseSession(request);
  const response = {
    ...lesson,
    premiumAccess: canAccessPremium,
    steps: lesson.steps.map((step) => ({
      ...step,
      videoUrl: canAccessPremium && step.videoAssetId
        ? getMediaUrl(step.videoAssetId)
        : null,
      question: step.question
        ? {
            id: step.question.id,
            title: step.question.title,
            prompt: step.question.prompt,
            choices: step.question.choices.map(({ id, label }) => ({ id, label })),
          }
        : undefined,
    })),
  };

  return NextResponse.json(response, {
    headers: {
      "Cache-Control": canAccessPremium
        ? "private, no-store"
        : "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}
