export type BotSkill = "beginner" | "intermediate" | "advanced";

export type BotVariables = {
  aggression: number;
  bluffFrequency: number;
  callingStation: number;
  icmAwareness: number;
  openFrequency: number;
  foldToThreeBet: number;
  cBetFrequency: number;
  thinValue: number;
  variance: number;
};

export type BotTemplate = {
  id: string;
  level: number;
  name: string;
  shortName: string;
  description: string;
  skill: BotSkill;
  variables: BotVariables;
};

export const botTemplates: BotTemplate[] = [
  {
    id: "nit",
    level: 1,
    name: "Nit",
    shortName: "Nit",
    description: "Very tight and cautious. Enters few pots and over-folds to pressure.",
    skill: "beginner",
    variables: {
      aggression: 22,
      bluffFrequency: 12,
      callingStation: 14,
      icmAwareness: 72,
      openFrequency: 18,
      foldToThreeBet: 82,
      cBetFrequency: 35,
      thinValue: 10,
      variance: 8,
    },
  },
  {
    id: "tight-passive",
    level: 2,
    name: "Tight Passive",
    shortName: "Tight Passive",
    description: "Plays a narrow range, calls too often, and rarely takes initiative.",
    skill: "beginner",
    variables: {
      aggression: 30,
      bluffFrequency: 16,
      callingStation: 46,
      icmAwareness: 38,
      openFrequency: 24,
      foldToThreeBet: 70,
      cBetFrequency: 28,
      thinValue: 18,
      variance: 18,
    },
  },
  {
    id: "calling-station",
    level: 3,
    name: "Calling Station",
    shortName: "Station",
    description: "Keeps too much of its range, calls draws heavily, and almost never bluffs.",
    skill: "beginner",
    variables: {
      aggression: 24,
      bluffFrequency: 8,
      callingStation: 88,
      icmAwareness: 15,
      openFrequency: 38,
      foldToThreeBet: 34,
      cBetFrequency: 24,
      thinValue: 12,
      variance: 36,
    },
  },
  {
    id: "loose-passive",
    level: 4,
    name: "Loose Passive",
    shortName: "Loose Passive",
    description: "Enters a wide range for cheap but avoids aggression without a strong hand.",
    skill: "beginner",
    variables: {
      aggression: 34,
      bluffFrequency: 14,
      callingStation: 72,
      icmAwareness: 26,
      openFrequency: 48,
      foldToThreeBet: 46,
      cBetFrequency: 30,
      thinValue: 16,
      variance: 48,
    },
  },
  {
    id: "loose-aggressive",
    level: 5,
    name: "Loose Aggressive",
    shortName: "Loose Aggressive",
    description: "Plays many hands with pressure, frequent bluffs, and large sizing swings.",
    skill: "intermediate",
    variables: {
      aggression: 76,
      bluffFrequency: 68,
      callingStation: 34,
      icmAwareness: 58,
      openFrequency: 62,
      foldToThreeBet: 28,
      cBetFrequency: 74,
      thinValue: 52,
      variance: 72,
    },
  },
  {
    id: "loose-dunce",
    level: 6,
    name: "Loose Dunce",
    shortName: "Loose Dunce",
    description: "Extremely loose, erratic, and over-aggressive. Makes frequent sizing and range mistakes.",
    skill: "beginner",
    variables: {
      aggression: 91,
      bluffFrequency: 86,
      callingStation: 58,
      icmAwareness: 8,
      openFrequency: 88,
      foldToThreeBet: 18,
      cBetFrequency: 90,
      thinValue: 20,
      variance: 94,
    },
  },
];

export const defaultBotTemplate = botTemplates[2];
