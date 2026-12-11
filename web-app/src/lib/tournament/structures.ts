import { z } from "zod";
import { botTemplates } from "@/lib/bots/templates";

const botTemplateIds = botTemplates.map((template) => template.id);

export const tournamentLevelSchema = z.object({
  level: z.int().positive(),
  durationMinutes: z.number().positive().max(120),
  smallBlind: z.int().positive(),
  bigBlind: z.int().positive(),
  ante: z.int().nonnegative(),
});

export const tournamentBreakSchema = z.object({
  afterLevel: z.int().positive(),
  durationMinutes: z.number().positive().max(120),
});

export const botMixSchema = z.object({
  templateId: z.string().refine((id) => botTemplateIds.includes(id)),
  percentage: z.number().min(0).max(100),
});

export const tournamentPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  buyIn: z.number().nonnegative(),
  fieldSize: z.int().min(2).max(300),
  seatsPerTable: z.union([
    z.literal(2),
    z.literal(6),
    z.literal(9),
    z.literal(10),
  ]),
  startingChips: z.int().positive(),
  levels: z.array(tournamentLevelSchema).min(1),
  breaks: z.array(tournamentBreakSchema),
  registration: z.object({
    closesBeforeLevel: z.int().positive().optional(),
    lateEntry: z.boolean(),
  }),
  reentry: z.object({
    enabled: z.boolean(),
    limit: z.int().positive().or(z.literal("unlimited")),
    allowedThroughLevel: z.int().positive().optional(),
  }),
  addon: z.object({
    enabled: z.boolean(),
    afterLevel: z.int().positive().optional(),
    chips: z.int().positive().optional(),
    price: z.number().nonnegative().optional(),
  }),
  botMix: z.array(botMixSchema).min(1),
}).superRefine((preset, context) => {
  if (preset.levels[0]?.level !== 1) {
    context.addIssue({ code: "custom", message: "Levels must start at 1." });
  }
  preset.levels.forEach((level, index) => {
    if (level.level !== index + 1) {
      context.addIssue({
        code: "custom",
        message: "Tournament levels must be contiguous.",
      });
    }
    if (level.bigBlind < level.smallBlind) {
      context.addIssue({
        code: "custom",
        message: `Level ${level.level} has blinds out of order.`,
      });
    }
  });
  const lastLevel = preset.levels.at(-1)?.level ?? 0;
  preset.breaks.forEach((eventBreak) => {
    if (eventBreak.afterLevel > lastLevel) {
      context.addIssue({
        code: "custom",
        message: "Break refers to a missing level.",
      });
    }
  });
  const mixTotal = preset.botMix.reduce(
    (total, entry) => total + entry.percentage,
    0,
  );
  if (Math.abs(mixTotal - 100) > 0.001) {
    context.addIssue({
      code: "custom",
      message: "Bot mix percentages must total 100.",
    });
  }
  if (preset.reentry.enabled && !preset.reentry.allowedThroughLevel) {
    context.addIssue({
      code: "custom",
      message: "Re-entry tournaments need a closing level.",
    });
  }
});

export type TournamentLevel = z.infer<typeof tournamentLevelSchema>;
export type TournamentBreak = z.infer<typeof tournamentBreakSchema>;
export type TournamentBotMix = z.infer<typeof botMixSchema>;
export type TournamentPreset = z.infer<typeof tournamentPresetSchema>;

export function allocateBotMix(
  botMix: TournamentBotMix[],
  fieldSize: number,
) {
  const botCount = Math.max(0, fieldSize - 1);
  const allocations = botMix.map((entry) => ({
    templateId: entry.templateId,
    count: Math.floor(botCount * entry.percentage / 100),
  }));
  let remainder = botCount - allocations.reduce(
    (total, entry) => total + entry.count,
    0,
  );
  const fractionalOrder = botMix
    .map((entry, index) => ({
      index,
      fraction: botCount * entry.percentage / 100 - allocations[index].count,
    }))
    .sort((left, right) => right.fraction - left.fraction);
  for (const entry of fractionalOrder) {
    if (remainder <= 0) break;
    allocations[entry.index].count += 1;
    remainder -= 1;
  }
  return allocations;
}

const balancedBotMix: TournamentBotMix[] = [
  { templateId: "nit", percentage: 15 },
  { templateId: "tight-passive", percentage: 15 },
  { templateId: "calling-station", percentage: 20 },
  { templateId: "loose-passive", percentage: 15 },
  { templateId: "loose-aggressive", percentage: 25 },
  { templateId: "loose-dunce", percentage: 10 },
];

const rebuyBotMix: TournamentBotMix[] = [
  { templateId: "nit", percentage: 10 },
  { templateId: "tight-passive", percentage: 10 },
  { templateId: "calling-station", percentage: 20 },
  { templateId: "loose-passive", percentage: 15 },
  { templateId: "loose-aggressive", percentage: 30 },
  { templateId: "loose-dunce", percentage: 15 },
];

export const tournamentPresets: TournamentPreset[] = [
  tournamentPresetSchema.parse({
    id: "heads-up-drill",
    name: "Heads-Up Drill",
    description: "One bot, one Hero, and no tournament field complexity.",
    buyIn: 0,
    fieldSize: 2,
    seatsPerTable: 2,
    startingChips: 10_000,
    levels: [
      { level: 1, durationMinutes: 4, smallBlind: 50, bigBlind: 100, ante: 0 },
      { level: 2, durationMinutes: 4, smallBlind: 75, bigBlind: 150, ante: 0 },
      { level: 3, durationMinutes: 4, smallBlind: 100, bigBlind: 200, ante: 25 },
    ],
    breaks: [],
    registration: { lateEntry: false },
    reentry: { enabled: false, limit: 1 },
    addon: { enabled: false },
    botMix: [{ templateId: "loose-aggressive", percentage: 100 }],
  }),
  tournamentPresetSchema.parse({
    id: "classic-24",
    name: "Classic 24-Player Lab",
    description: "The current fast testing format retained as a compatibility preset.",
    buyIn: 0,
    fieldSize: 24,
    seatsPerTable: 6,
    startingChips: 1_250,
    levels: [
      { level: 1, durationMinutes: 4, smallBlind: 25, bigBlind: 50, ante: 0 },
      { level: 2, durationMinutes: 4, smallBlind: 50, bigBlind: 100, ante: 10 },
      { level: 3, durationMinutes: 4, smallBlind: 75, bigBlind: 150, ante: 15 },
      { level: 4, durationMinutes: 4, smallBlind: 100, bigBlind: 200, ante: 25 },
      { level: 5, durationMinutes: 4, smallBlind: 150, bigBlind: 300, ante: 30 },
      { level: 6, durationMinutes: 4, smallBlind: 200, bigBlind: 400, ante: 50 },
      { level: 7, durationMinutes: 4, smallBlind: 300, bigBlind: 600, ante: 75 },
    ],
    breaks: [],
    registration: { lateEntry: false },
    reentry: { enabled: false, limit: 1 },
    addon: { enabled: false },
    botMix: balancedBotMix,
  }),
  tournamentPresetSchema.parse({
    id: "dania-20-turbo",
    name: "$20 Turbo Rebuy",
    description: "Dania-style 5k stack, seven-minute levels, and heavy personality-based re-entry.",
    buyIn: 20,
    fieldSize: 150,
    seatsPerTable: 9,
    startingChips: 5_000,
    levels: [
      { level: 1, durationMinutes: 7, smallBlind: 100, bigBlind: 200, ante: 200 },
      { level: 2, durationMinutes: 7, smallBlind: 200, bigBlind: 300, ante: 300 },
      { level: 3, durationMinutes: 7, smallBlind: 200, bigBlind: 400, ante: 400 },
      { level: 4, durationMinutes: 7, smallBlind: 300, bigBlind: 600, ante: 600 },
      { level: 5, durationMinutes: 7, smallBlind: 400, bigBlind: 800, ante: 800 },
      { level: 6, durationMinutes: 7, smallBlind: 500, bigBlind: 1_000, ante: 1_000 },
      { level: 7, durationMinutes: 7, smallBlind: 500, bigBlind: 1_500, ante: 1_500 },
      { level: 8, durationMinutes: 7, smallBlind: 1_000, bigBlind: 1_500, ante: 1_500 },
      { level: 9, durationMinutes: 7, smallBlind: 1_000, bigBlind: 2_000, ante: 2_000 },
      { level: 10, durationMinutes: 7, smallBlind: 2_000, bigBlind: 3_000, ante: 3_000 },
      { level: 11, durationMinutes: 7, smallBlind: 2_000, bigBlind: 4_000, ante: 4_000 },
      { level: 12, durationMinutes: 7, smallBlind: 3_000, bigBlind: 6_000, ante: 6_000 },
      { level: 13, durationMinutes: 7, smallBlind: 4_000, bigBlind: 8_000, ante: 8_000 },
      { level: 14, durationMinutes: 7, smallBlind: 5_000, bigBlind: 10_000, ante: 10_000 },
      { level: 15, durationMinutes: 7, smallBlind: 10_000, bigBlind: 15_000, ante: 15_000 },
      { level: 16, durationMinutes: 7, smallBlind: 10_000, bigBlind: 20_000, ante: 20_000 },
    ],
    breaks: [{ afterLevel: 8, durationMinutes: 7 }],
    registration: { lateEntry: true, closesBeforeLevel: 9 },
    reentry: { enabled: true, limit: "unlimited", allowedThroughLevel: 15 },
    addon: { enabled: true, afterLevel: 8 },
    botMix: rebuyBotMix,
  }),
  tournamentPresetSchema.parse({
    id: "dania-150-deep-stack",
    name: "$150 Deep Stack",
    description: "Dania-style 20k stack, 20-minute levels, and controlled late re-entry.",
    buyIn: 150,
    fieldSize: 300,
    seatsPerTable: 10,
    startingChips: 20_000,
    levels: [
      { level: 1, durationMinutes: 20, smallBlind: 100, bigBlind: 200, ante: 200 },
      { level: 2, durationMinutes: 20, smallBlind: 200, bigBlind: 300, ante: 300 },
      { level: 3, durationMinutes: 20, smallBlind: 200, bigBlind: 400, ante: 400 },
      { level: 4, durationMinutes: 20, smallBlind: 300, bigBlind: 600, ante: 600 },
      { level: 5, durationMinutes: 20, smallBlind: 400, bigBlind: 800, ante: 800 },
      { level: 6, durationMinutes: 20, smallBlind: 500, bigBlind: 1_000, ante: 1_000 },
      { level: 7, durationMinutes: 20, smallBlind: 500, bigBlind: 1_500, ante: 1_500 },
      { level: 8, durationMinutes: 20, smallBlind: 1_000, bigBlind: 1_500, ante: 1_500 },
      { level: 9, durationMinutes: 15, smallBlind: 1_000, bigBlind: 2_000, ante: 2_000 },
      { level: 10, durationMinutes: 15, smallBlind: 2_000, bigBlind: 3_000, ante: 3_000 },
      { level: 11, durationMinutes: 20, smallBlind: 2_000, bigBlind: 4_000, ante: 4_000 },
      { level: 12, durationMinutes: 20, smallBlind: 3_000, bigBlind: 6_000, ante: 6_000 },
      { level: 13, durationMinutes: 20, smallBlind: 4_000, bigBlind: 8_000, ante: 8_000 },
      { level: 14, durationMinutes: 20, smallBlind: 5_000, bigBlind: 10_000, ante: 10_000 },
      { level: 15, durationMinutes: 20, smallBlind: 10_000, bigBlind: 15_000, ante: 15_000 },
      { level: 16, durationMinutes: 20, smallBlind: 10_000, bigBlind: 20_000, ante: 20_000 },
    ],
    breaks: [{ afterLevel: 8, durationMinutes: 15 }],
    registration: { lateEntry: true, closesBeforeLevel: 10 },
    reentry: { enabled: true, limit: "unlimited", allowedThroughLevel: 9 },
    addon: { enabled: true, afterLevel: 8 },
    botMix: balancedBotMix,
  }),
];

export function findTournamentPreset(id: string) {
  return tournamentPresets.find((preset) => preset.id === id) ?? null;
}
