import { NextResponse } from "next/server";
import { requireRegisteredUser } from "@/lib/firebase/require-user";
import { lessonRepository } from "@/lib/lessons/lessons";
import { getMediaUrl } from "@/lib/media/content-cdn";

type LessonRouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(request: Request, context: LessonRouteContext) {
  const response = await getLesson(request, context);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

async function getLesson(request: Request, context: LessonRouteContext) {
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

  const response = {
    ...lesson,
    premiumAccess: true,
    steps: lesson.steps.map((step) => ({
      ...step,
      videoUrl: step.videoAssetId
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

  return NextResponse.json(response);
}
