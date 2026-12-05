import { NextResponse } from "next/server";
import { lessonRepository } from "@/lib/lessons/lessons";
import {
  developmentProgressRepository,
  lessonProgressSchema,
} from "@/lib/lessons/progress";

type ProgressRouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(request: Request, context: ProgressRouteContext) {
  const { slug } = await context.params;
  const learnerId = new URL(request.url).searchParams.get("learnerId");

  if (!learnerId) {
    return NextResponse.json(
      { error: "LEARNER_ID_REQUIRED", message: "Pass learnerId as a query parameter." },
      { status: 400 },
    );
  }

  if (!lessonRepository.findBySlug(slug)) {
    return NextResponse.json(
      { error: "LESSON_NOT_FOUND", message: `No lesson exists for ${slug}.` },
      { status: 404 },
    );
  }

  const progress = await developmentProgressRepository.get(learnerId, slug);
  return NextResponse.json({ progress });
}

export async function POST(request: Request, context: ProgressRouteContext) {
  const { slug } = await context.params;

  if (!lessonRepository.findBySlug(slug)) {
    return NextResponse.json(
      { error: "LESSON_NOT_FOUND", message: `No lesson exists for ${slug}.` },
      { status: 404 },
    );
  }

  const parsed = lessonProgressSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_PROGRESS", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (parsed.data.lessonSlug !== slug) {
    return NextResponse.json(
      { error: "LESSON_SLUG_MISMATCH", message: "The body and URL lesson must match." },
      { status: 400 },
    );
  }

  const saved = await developmentProgressRepository.save(parsed.data);
  return NextResponse.json({ progress: saved });
}
