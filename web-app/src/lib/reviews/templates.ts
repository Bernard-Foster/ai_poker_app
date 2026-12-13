import { bluffCatchBranchGraph } from "@/lib/reviews/branch-fixtures";
import type { PracticeGraph } from "@/lib/reviews/practice";

export type ReviewCard = {
  rank: string;
  suit: "♠" | "♥" | "♦" | "♣";
};

export type ReviewStreet = "Preflop" | "Flop" | "Turn" | "River";
export type ReviewPosition = "UTG" | "UTG+1" | "UTG+2" | "MP" | "LJ" | "HJ" | "CO" | "BTN" | "SB" | "BB";
export type ReviewSeat = {
  position: ReviewPosition;
  name: string;
  stackBb: number;
  isHero?: boolean;
  foldedOn?: ReviewStreet;
};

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

export type ReviewHandResult = {
  totalPot: number;
  showdown: boolean;
  board: ReviewCard[];
  pots: Array<{
    index: number;
    label: string;
    amount: number;
    winners: Array<{
      seat: number;
      name: string;
      amountWon: number;
      handName?: string;
    }>;
  }>;
  winners: Array<{
    seat: number;
    name: string;
    amountWon: number;
    handName?: string;
  }>;
  players: Array<{
    seat: number;
    name: string;
    folded: boolean;
    holeCards: ReviewCard[];
    handName?: string;
  }>;
};

export type ReviewRange = {
  summary: string;
  source: string;
  opponentCount?: number;
  confidence: "high" | "medium" | "low";
  isRangeSensitive: boolean;
  value: string[];
  call: string[];
  bluff: string[];
  rationale: string[];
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
  seats: ReviewSeat[];
  heroCards: ReviewCard[];
  board: ReviewCard[];
  effectiveStack: number;
  heroStack: number;
  decisions: Partial<Record<ReviewStreet, ReviewDecision>>;
  result?: ReviewHandResult;
  decisionsRecorded?: Array<{
    id: number;
    street: ReviewStreet;
    action: string;
    amount?: number;
    grade: "good" | "acceptable" | "poor" | "ungraded";
    confidence: "high" | "medium" | "low";
    gradeSource?: "heuristic" | "solver-provisional" | "solver";
    solverVersion?: number;
    evLoss?: number;
    referenceAction?: string;
    referenceAmount?: number;
    evidence: string[];
  }>;
  range: ReviewRange;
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
    seats: [
      { position: "UTG", name: "FoldEquity", stackBb: 18.2, foldedOn: "Flop" },
      { position: "UTG+1", name: "StackFox", stackBb: 25.4, foldedOn: "Flop" },
      { position: "UTG+2", name: "SeatSeven", stackBb: 19.7, foldedOn: "Flop" },
      { position: "MP", name: "ChipTheory", stackBb: 28.1, foldedOn: "Flop" },
      { position: "HJ", name: "RangeRider", stackBb: 21.3, foldedOn: "Flop" },
      { position: "CO", name: "NightShift", stackBb: 31.8 },
      { position: "BTN", name: "ButtonBoss", stackBb: 26.5, foldedOn: "Flop" },
      { position: "SB", name: "Maverick", stackBb: 22.4, foldedOn: "Flop" },
      { position: "BB", name: "You", stackBb: 22.4, isHero: true },
    ],
    heroCards: [
      { rank: "J", suit: "♣" },
      { rank: "Q", suit: "♠" },
    ],
    board: [
      { rank: "A", suit: "♠" },
      { rank: "Q", suit: "♥" },
      { rank: "J", suit: "♦" },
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
        heroEquity: 61.9,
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
      summary: "NightShift reaches the river with a polarized CO value range plus missed club and wheel draws.",
      source: "position + street action model",
      confidence: "medium",
      isRangeSensitive: true,
      value: ["AA", "QQ", "JJ", "99", "AQs", "AJo", "KQo"],
      call: ["ATs", "KTs", "QTs", "JTs", "98s"],
      bluff: ["K9s", "Q9s", "J9s", "T9s", "A5s", "A4s"],
      rationale: [
        "CO opens and continues through multiple barrels.",
        "Value includes two pair+, ace-high made hands, and premium blockers.",
        "Bluffs come from missed clubs and straight-draw holdings.",
      ],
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
    seats: [
      { position: "UTG", name: "SeatSeven", stackBb: 34.6, foldedOn: "Flop" },
      { position: "MP", name: "ChipTheory", stackBb: 41.2, foldedOn: "Flop" },
      { position: "CO", name: "LAG Sam", stackBb: 52.8 },
      { position: "BTN", name: "ButtonBoss", stackBb: 29.4, foldedOn: "Flop" },
      { position: "SB", name: "Maverick", stackBb: 37.1, foldedOn: "Flop" },
      { position: "BB", name: "You", stackBb: 168, isHero: true },
    ],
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
        heroEquity: 74.7,
        requiredEquity: 37.8,
        actions: ["Fold", "Call 700", "Raise 2,600"],
        recommendedAction: "Raise 2,600",
        coach: {
          lede: "Value is the job here.",
          summary: "The equity edge supports pressure rather than a passive call.",
        },
      },
    },
    range: {
      summary: "LAG Sam c-bets a wide cutoff continuation range on Q82 with thin value, draws, and air.",
      source: "position + c-bet profile model",
      confidence: "medium",
      isRangeSensitive: false,
      value: ["QQ", "88", "22", "AQs", "AQo", "KQs", "QJs", "QJo"],
      call: ["KQo", "JTs", "T9s", "98s", "A8s", "K8s", "Q9s"],
      bluff: ["AKs", "AKo", "AJs", "KJs", "A5s", "A4s", "76s", "65s"],
      rationale: [
        "The c-better opened cutoff and uses a high-frequency flop barrel.",
        "Top pair and overpair blockers support a value raise.",
        "The continuing range includes enough marginal hands and air to protect hero equity.",
      ],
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
    seats: [
      { position: "UTG", name: "FoldEquity", stackBb: 46.8, foldedOn: "Flop" },
      { position: "UTG+1", name: "SeatSeven", stackBb: 38.2, foldedOn: "Flop" },
      { position: "MP", name: "PassivePat", stackBb: 62.4 },
      { position: "HJ", name: "ChipTheory", stackBb: 51.3, foldedOn: "Flop" },
      { position: "CO", name: "NightShift", stackBb: 44.1, foldedOn: "Flop" },
      { position: "BTN", name: "ButtonBoss", stackBb: 58.6, foldedOn: "Flop" },
      { position: "SB", name: "Maverick", stackBb: 40.9, foldedOn: "Flop" },
      { position: "BB", name: "You", stackBb: 60, isHero: true },
    ],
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
        heroEquity: 24.6,
        requiredEquity: 30,
        actions: ["Fold", "Call 900", "Raise 2,600"],
        recommendedAction: "Fold",
        coach: {
          lede: "The draw has a price it can defend.",
          summary: "Hero equity narrowly clears the immediate threshold.",
        },
      },
    },
    range: {
      summary: "PassivePat's turn bet is value-heavy but retains ace pairs, sets, and selected draws.",
      source: "passive profile + turn action model",
      confidence: "medium",
      isRangeSensitive: true,
      value: ["AA", "99", "44", "22", "AKs", "AKo", "AQs", "AQo", "A9s", "A9o"],
      call: ["AJs", "ATs", "KQs", "QJs", "JTs", "T9s", "98s"],
      bluff: ["KJs", "KTs", "QTs", "87s", "76s"],
      rationale: [
        "Passive profiles reduce pure bluffs after two streets of betting.",
        "Turn calls remain possible with ace pairs, two pair+, and strong draws.",
        "The decision is range-sensitive because a tighter value-only range erases the equity edge.",
      ],
    },
    practiceFocus: "Estimate required equity before considering implied odds.",
  },
  {
    id: "river-overcalling-one-pair",
    title: "Overcalling with one pair",
    topic: "Release blockers and weak showdown value",
    goal: "Fold one pair when a passive opponent's river action narrows to a value-heavy range.",
    difficulty: "intermediate",
    tableLabel: "Friday league · 8-max · 150/300 blinds",
    handLabel: "Hand #28884653",
    street: "River",
    seats: [
      { position: "UTG", name: "SeatSeven", stackBb: 31.6, foldedOn: "Flop" },
      { position: "UTG+1", name: "FoldEquity", stackBb: 27.9, foldedOn: "Flop" },
      { position: "MP", name: "TightTom", stackBb: 50 },
      { position: "HJ", name: "ChipTheory", stackBb: 43.2, foldedOn: "Flop" },
      { position: "CO", name: "RangeRider", stackBb: 35.8, foldedOn: "Flop" },
      { position: "BTN", name: "ButtonBoss", stackBb: 29.1, foldedOn: "Flop" },
      { position: "SB", name: "Maverick", stackBb: 33.7, foldedOn: "Flop" },
      { position: "BB", name: "You", stackBb: 36, isHero: true },
    ],
    heroCards: [
      { rank: "A", suit: "♣" },
      { rank: "J", suit: "♦" },
    ],
    board: [
      { rank: "A", suit: "♥" },
      { rank: "8", suit: "♠" },
      { rank: "5", suit: "♦" },
      { rank: "4", suit: "♣" },
      { rank: "2", suit: "♠" },
    ],
    effectiveStack: 15_000,
    heroStack: 10_800,
    decisions: {
      Preflop: {
        pot: 900,
        amountToCall: 600,
        prompt: "TightTom opens to 600 from middle position.",
        heroEquity: 58.1,
        requiredEquity: 29,
        actions: ["Fold", "Call 600", "Raise 1,800"],
        recommendedAction: "Call 600",
        coach: {
          lede: "Keep the profitable in-position defend.",
          summary: "AJo has enough equity to continue without forcing the issue.",
        },
      },
      Flop: {
        pot: 1_850,
        amountToCall: 550,
        prompt: "TightTom c-bets 550 into 1,850 on the ace-high flop.",
        heroEquity: 72.4,
        requiredEquity: 23,
        actions: ["Fold", "Call 550", "Raise 1,800"],
        recommendedAction: "Call 550",
        coach: {
          lede: "Top pair can continue without inflating the pot.",
          summary: "Calling keeps weaker aces and underpairs in the opponent's range.",
        },
      },
      Turn: {
        pot: 2_950,
        amountToCall: 1_100,
        prompt: "TightTom barrels 1,100 into 2,950 after the blank turn.",
        heroEquity: 61.8,
        requiredEquity: 27,
        actions: ["Fold", "Call 1,100", "Raise 3,000"],
        recommendedAction: "Call 1,100",
        coach: {
          lede: "The second barrel is still priceable.",
          summary: "Top pair retains enough value, but the range is getting stronger.",
        },
      },
      River: {
        pot: 5_150,
        amountToCall: 3_600,
        prompt: "TightTom jams 3,600 into 5,150 on the river.",
        heroEquity: 25.5,
        requiredEquity: 41.1,
        actions: ["Fold", "Call 3,600", "Raise all-in 9,650"],
        recommendedAction: "Fold",
        coach: {
          lede: "Do not let a top pair become a bluff catcher by habit.",
          summary: "The jam narrows this opponent to a value-heavy range below calling equity.",
        },
      },
    },
    range: {
      summary: "TightTom's river jam is concentrated in two pair+, sets, and the backdoor straight.",
      source: "passive profile + river sizing model",
      confidence: "high",
      isRangeSensitive: false,
      value: ["AA", "88", "55", "44", "22", "AKs", "AKo", "A8s", "A8o", "65s", "63s"],
      call: ["AQs", "AQo", "AJs"],
      bluff: ["KQs", "KJs", "QJs"],
      rationale: [
        "TightTom's large river sizing follows two streets of patient value betting.",
        "Only selected top pairs remain as thin value after the jam.",
        "Bluff combinations are sparse, which explains the fold despite a made top pair.",
      ],
    },
    practiceFocus: "Recalculate the opponent range after unusually strong river aggression.",
  },
  {
    id: "multiway-auto-cbet",
    title: "Automatic c-bet into two callers",
    topic: "Multiway continuation betting",
    goal: "Check when a weak high-card hand loses equity and fold equity against multiple callers.",
    difficulty: "foundations",
    tableLabel: "Online study · 6-max · 50/100 blinds",
    handLabel: "Hand #28884654",
    street: "Flop",
    seats: [
      { position: "UTG", name: "SeatSeven", stackBb: 62.4, foldedOn: "Flop" },
      { position: "MP", name: "NightShift", stackBb: 71.8, foldedOn: "Flop" },
      { position: "CO", name: "You", stackBb: 98, isHero: true },
      { position: "BTN", name: "ButtonBoss", stackBb: 84.2, foldedOn: "Flop" },
      { position: "SB", name: "Maverick", stackBb: 73.1 },
      { position: "BB", name: "BlindSteal", stackBb: 66.7 },
    ],
    heroCards: [
      { rank: "K", suit: "♦" },
      { rank: "Q", suit: "♥" },
    ],
    board: [
      { rank: "J", suit: "♣" },
      { rank: "8", suit: "♣" },
      { rank: "4", suit: "♠" },
    ],
    effectiveStack: 9_800,
    heroStack: 9_800,
    decisions: {
      Preflop: {
        pot: 150,
        amountToCall: 0,
        prompt: "The action folds to you in the cutoff with KQo.",
        heroEquity: 48.7,
        requiredEquity: 0,
        actions: ["Fold", "Open 250", "Open 400"],
        recommendedAction: "Open 250",
        coach: {
          lede: "Opening is standard; future streets are not automatic.",
          summary: "KQ can be opened, but its postflop plan must account for two callers.",
        },
      },
      Flop: {
        pot: 850,
        amountToCall: 0,
        prompt: "Both opponents check on J♣8♣4♠. What is your plan?",
        heroEquity: 14.8,
        requiredEquity: 0,
        actions: ["Check", "Bet 250", "Bet 700"],
        recommendedAction: "Check",
        coach: {
          lede: "Multiway boards punish automatic c-bets.",
          summary: "Two callers connect often enough that checking preserves equity and avoids a forced bluff.",
        },
      },
    },
    range: {
      summary: "Both blind defenders retain paired, draw, and broadway combinations on the connected club flop.",
      source: "two-player defense model + board texture",
      opponentCount: 2,
      confidence: "medium",
      isRangeSensitive: true,
      value: ["JJ", "88", "44", "J8s", "J4s", "84s"],
      call: ["KJs", "KTs", "QJs", "QTs", "JTs", "T9s", "98s", "87s", "A8s", "A4s"],
      bluff: ["KQo", "QTo", "A5s", "A3s", "76s", "65s", "54s"],
      rationale: [
        "Two callers create more pairs and draws than a heads-up continuation spot.",
        "The weak broadway has direct backdoor outs but no clear value target.",
        "Low fold equity makes a check preferable to an automatic multiway c-bet.",
      ],
    },
    practiceFocus: "Count defenders and connected board types before continuation betting.",
  },
];
