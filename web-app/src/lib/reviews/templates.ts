import { bluffCatchBranchGraph } from "@/lib/reviews/branch-fixtures";
import type { PracticeGraph } from "@/lib/reviews/practice";

export type ReviewCard = {
  rank: string;
  suit: "♠" | "♥" | "♦" | "♣";
};

export type ReviewStreet = "Preflop" | "Flop" | "Turn" | "River";

export type ReviewDecision = {
  pot: number;
  amountToCall: number;
  prompt: string;
  heroEquity: number;
  requiredEquity: number;
  actions: string[];
  recommendedAction: string;
  coach: {
    lede: string;
    summary: string;
  };
};

export type ReviewTemplate = {
  id: string;
  title: string;
  topic: string;
  goal: string;
  difficulty: "foundations" | "intermediate" | "advanced";
  tableLabel: string;
  handLabel: string;
  street: ReviewStreet;
  heroCards: ReviewCard[];
  board: ReviewCard[];
  effectiveStack: number;
  heroStack: number;
  decisions: Partial<Record<ReviewStreet, ReviewDecision>>;
  range: {
    summary: string;
    source: string;
    isRangeSensitive: boolean;
  };
  practiceFocus: string;
  branchGraph?: PracticeGraph;
};

export const reviewTemplates: ReviewTemplate[] = [
  {
    id: "river-bluff-catch",
    title: "River bluff catch",
    topic: "Bluff catching",
    goal: "Compare showdown equity with the price offered before reacting to pressure.",
    difficulty: "intermediate",
    tableLabel: "ClubWPT · 9-max · 15/30 blinds",
    handLabel: "Hand #28884650",
    street: "River",
    heroCards: [
      { rank: "J", suit: "♣" },
      { rank: "Q", suit: "♠" },
    ],
    board: [
      { rank: "A", suit: "♠" },
      { rank: "Q", suit: "♠" },
      { rank: "J", suit: "♣" },
      { rank: "9", suit: "♥" },
      { rank: "3", suit: "♦" },
    ],
    effectiveStack: 7_200,
    heroStack: 6_720,
    decisions: {
      Preflop: {
        pot: 150,
        amountToCall: 90,
        prompt: "FoldEquity opens to 120 on the button.",
        heroEquity: 56.8,
        requiredEquity: 30,
        actions: ["Fold", "Call 90", "Raise 360"],
        recommendedAction: "Call 90",
        coach: {
          lede: "Keep the playable broadway in position.",
          summary: "The hand has enough equity and playability to defend here.",
        },
      },
      Flop: {
        pot: 720,
        amountToCall: 360,
        prompt: "NightShift c-bets 360 into 720 on the flop.",
        heroEquity: 48.2,
        requiredEquity: 33,
        actions: ["Fold", "Call 360", "Raise 1,100"],
        recommendedAction: "Call 360",
        coach: {
          lede: "Realize the two-pair potential.",
          summary: "The top-two-pair possibilities and backdoors support a call.",
        },
      },
      Turn: {
        pot: 1_440,
        amountToCall: 650,
        prompt: "NightShift fires 650 into 1,440 on the turn.",
        heroEquity: 42.6,
        requiredEquity: 31,
        actions: ["Fold", "Call 650", "Raise 1,950"],
        recommendedAction: "Call 650",
        coach: {
          lede: "Continue at the right price.",
          summary: "The range retains enough river equity to continue without raising.",
        },
      },
      River: {
        pot: 2_450,
        amountToCall: 1_100,
        prompt: "NightShift bets 1,100 into 2,450.",
        heroEquity: 38.4,
        requiredEquity: 31,
        actions: ["Fold", "Call 1,100", "Raise 2,600"],
        recommendedAction: "Call 1,100",
        coach: {
          lede: "This is a defend, not a pump.",
          summary: "The call stays profitable because hero equity clears the price.",
        },
      },
    },
    range: {
      summary: "47-combo opponent range shown in the demo review.",
      source: "RiverLab demo hand review",
      isRangeSensitive: true,
    },
    practiceFocus: "State the required equity before choosing a bluff-catching line.",
    branchGraph: bluffCatchBranchGraph,
  },
  {
    id: "flop-value-decision",
    title: "Flop value decision",
    topic: "Thin value and protection",
    goal: "Choose between calling and raising while preserving value against the villain range.",
    difficulty: "intermediate",
    tableLabel: "Bot Field · 6-max · 25/50 blinds",
    handLabel: "Hand #28884651",
    street: "Flop",
    heroCards: [
      { rank: "K", suit: "♥" },
      { rank: "K", suit: "♣" },
    ],
    board: [
      { rank: "Q", suit: "♠" },
      { rank: "8", suit: "♦" },
      { rank: "2", suit: "♣" },
    ],
    effectiveStack: 8_400,
    heroStack: 8_400,
    decisions: {
      Preflop: {
        pot: 225,
        amountToCall: 150,
        prompt: "LAG Sam opens to 150 from the cutoff.",
        heroEquity: 81.4,
        requiredEquity: 26,
        actions: ["Fold", "Call 150", "Raise 450"],
        recommendedAction: "Raise 450",
        coach: {
          lede: "Build value before the flop.",
          summary: "Kings are strong enough to isolate the cutoff open.",
        },
      },
      Flop: {
        pot: 1_150,
        amountToCall: 700,
        prompt: "LAG Sam c-bets 700 into a 1,150 pot.",
        heroEquity: 71.2,
        requiredEquity: 27,
        actions: ["Fold", "Call 700", "Raise 2,600"],
        recommendedAction: "Raise 2,600",
        coach: {
          lede: "Value is the job here.",
          summary: "The equity edge supports pressure rather than a passive call.",
        },
      },
    },
    range: {
      summary: "Wide continuation range facing a strong overpair.",
      source: "RiverLab demo hand review",
      isRangeSensitive: false,
    },
    practiceFocus: "Identify hands and board textures that support immediate value raising.",
  },
  {
    id: "turn-draw-pressure",
    title: "Turn draw pressure",
    topic: "Drawing and pot odds",
    goal: "Use the price, raw equity, and future position to continue with a draw.",
    difficulty: "foundations",
    tableLabel: "Casino notes · 8-max · 100/200 blinds",
    handLabel: "Hand #28884652",
    street: "Turn",
    heroCards: [
      { rank: "8", suit: "♠" },
      { rank: "7", suit: "♠" },
    ],
    board: [
      { rank: "A", suit: "♣" },
      { rank: "9", suit: "♠" },
      { rank: "4", suit: "♦" },
      { rank: "2", suit: "♠" },
    ],
    effectiveStack: 12_000,
    heroStack: 12_000,
    decisions: {
      Preflop: {
        pot: 600,
        amountToCall: 400,
        prompt: "PassivePat opens to 400 from middle position.",
        heroEquity: 49.6,
        requiredEquity: 35,
        actions: ["Fold", "Call 400", "Raise 1,200"],
        recommendedAction: "Call 400",
        coach: {
          lede: "Playability favors the suited connector.",
          summary: "The hand has enough equity to continue without overinflating the pot.",
        },
      },
      Flop: {
        pot: 1_250,
        amountToCall: 500,
        prompt: "PassivePat c-bets 500 into 1,250 on the flop.",
        heroEquity: 31.9,
        requiredEquity: 29,
        actions: ["Fold", "Call 500", "Raise 1,500"],
        recommendedAction: "Call 500",
        coach: {
          lede: "A narrow but real continuation.",
          summary: "Backdoor equity makes the immediate call preferable to folding.",
        },
      },
      Turn: {
        pot: 2_100,
        amountToCall: 900,
        prompt: "PassivePat bets 900 into 2,100 on the turn.",
        heroEquity: 34.8,
        requiredEquity: 30,
        actions: ["Fold", "Call 900", "Raise 2,600"],
        recommendedAction: "Call 900",
        coach: {
          lede: "The draw has a price it can defend.",
          summary: "Hero equity narrowly clears the immediate threshold.",
        },
      },
    },
    range: {
      summary: "Passive value-heavy range with limited bluff frequency.",
      source: "RiverLab demo hand review",
      isRangeSensitive: true,
    },
    practiceFocus: "Estimate required equity before considering implied odds.",
  },
];
