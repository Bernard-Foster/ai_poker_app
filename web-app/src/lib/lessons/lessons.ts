import type { Lesson, LessonSummary } from "@/lib/lessons/types";
import { lessonSchema } from "@/lib/lessons/types";

const openingRangesLesson: Lesson = {
  slug: "opening-ranges",
  title: "Opening Ranges by Position",
  stage: "early-stage",
  description:
    "Build a profitable early-stage opening range and understand why position determines which hands belong in it.",
  version: 1,
  estimatedMinutes: 7,
  masteryPoints: 20,
  prerequisites: [],
  tags: ["preflop", "position", "early-stage", "range-construction"],
  steps: [
    {
      id: "position-premium",
      title: "Position changes the price of a hand",
      type: "concept",
      summary:
        "Hands opened later in the action lose fewer future decisions to opponents and can begin with wider, position-dependent ranges.",
      durationSeconds: 45,
    },
    {
      id: "opening-video",
      title: "Watch: From UTG to the button",
      type: "video",
      summary:
        "A short walkthrough comparing the early, middle, cutoff, and button opening regions on a 100-BB tournament chart.",
      durationSeconds: 150,
      videoAssetId: "lessons/opening-ranges/v1/range-walkthrough.mp4",
    },
    {
      id: "utg-decision",
      title: "Decision: UTG at 80 big blinds",
      type: "decision",
      summary:
        "Use position and stack depth to choose the strongest available opening decision.",
      durationSeconds: 75,
      question: {
        id: "utg-open-q1",
        title: "A8s from under the gun",
        prompt:
          "Eight-handed, 80 BB effective, no antes. Everyone is behind you. What is the best default action?",
        choices: [
          {
            id: "fold",
            label: "Fold",
            isRecommended: true,
            feedback:
              "Correct. At this stack depth and position, A8s is generally too weak to open from early position against many players still to act.",
          },
          {
            id: "open-standard",
            label: "Open to 2.2 BB",
            feedback:
              "Too loose for a standard early-position baseline. It risks being 3-bet and leaves you out of position when called.",
          },
          {
            id: "limp",
            label: "Limp",
            feedback:
              "Limping creates a weak, face-up range and usually gives the table a favorable multiway price.",
          },
        ],
      },
    },
    {
      id: "button-decision",
      title: "Decision: Same hand on the button",
      type: "decision",
      summary:
        "Compare the same hand after the early positions and cutoff fold.",
      durationSeconds: 75,
      question: {
        id: "button-open-q1",
        title: "A8s on the button",
        prompt:
          "The action folds to you on the button. The blinds are average opponents with 60 BB effective. What is the best default action?",
        choices: [
          {
            id: "fold",
            label: "Fold",
            feedback:
              "Too tight. You act last postflop, and the remaining field is much smaller than from under the gun.",
          },
          {
            id: "open-standard",
            label: "Open to 2.2 BB",
            isRecommended: true,
            feedback:
              "Correct. A8s comfortably belongs in a standard button opening range against average blinds.",
          },
          {
            id: "open-tiny",
            label: "Open to 4.5 BB",
            feedback:
              "The hand is profitable, but this sizing is larger than needed and creates unnecessary risk before the flop.",
          },
        ],
      },
    },
    {
      id: "position-recap",
      title: "Build the habit",
      type: "recap",
      summary:
        "Ask how many players remain, who can enter, and whether position compensates for the hand's raw strength before opening.",
      durationSeconds: 45,
    },
  ],
};

const lessons = [openingRangesLesson];

export const lessonRepository = {
  list(): LessonSummary[] {
    return lessons.map(({ steps, ...lesson }) => ({
      ...lesson,
      stepCount: steps.length,
    }));
  },

  findBySlug(slug: string): Lesson | null {
    const lesson = lessons.find((candidate) => candidate.slug === slug);
    return lesson ? lessonSchema.parse(lesson) : null;
  },
};
