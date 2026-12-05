import { NextResponse } from "next/server";
import { lessonRepository } from "@/lib/lessons/lessons";

export function GET() {
  return NextResponse.json(
    {
      items: lessonRepository.list(),
      count: lessonRepository.list().length,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    },
  );
}
