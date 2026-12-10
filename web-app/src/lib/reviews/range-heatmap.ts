import type { ReviewCard, ReviewRange } from "@/lib/reviews/templates";

const ranks = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"];

export type RangeCategory = "value" | "call" | "bluff";
export type KnownCard = ReviewCard;

export function handLabel(row: number, column: number) {
  if (row === column) return `${ranks[row]}${ranks[column]}`;
  return `${ranks[row]}${ranks[column]}${column > row ? "s" : "o"}`;
}

export function handCombos(label: string, knownCards: KnownCard[] = []) {
  const firstRank = label[0];
  const secondRank = label[1];
  const available = (rank: string) => 4 - knownCards.filter(
    (card) => card.rank === rank,
  ).length;

  if (firstRank === secondRank) {
    const cards = available(firstRank);
    return cards * (cards - 1) / 2;
  }

  const firstAvailable = available(firstRank);
  const secondAvailable = available(secondRank);
  const total = firstAvailable * secondAvailable;
  if (!label.endsWith("s")) return Math.max(0, total - suitedCombos(firstRank, secondRank, knownCards));
  return suitedCombos(firstRank, secondRank, knownCards);
}

function suitedCombos(
  firstRank: string,
  secondRank: string,
  knownCards: KnownCard[],
) {
  return (["♠", "♥", "♦", "♣"] as const).filter((suit) =>
    !knownCards.some((card) => card.rank === firstRank && card.suit === suit) &&
    !knownCards.some((card) => card.rank === secondRank && card.suit === suit),
  ).length;
}

export function rangeCategory(
  range: ReviewRange,
  label: string,
): RangeCategory | null {
  if (range.value.includes(label)) return "value";
  if (range.call.includes(label)) return "call";
  if (range.bluff.includes(label)) return "bluff";
  return null;
}

export function rangeComboCount(
  range: ReviewRange,
  knownCards: KnownCard[] = [],
) {
  return new Set([...range.value, ...range.call, ...range.bluff])
    .values()
    .reduce((total, label) => total + handCombos(label, knownCards), 0);
}

export function rangeRows(range: ReviewRange, knownCards: KnownCard[] = []) {
  return ranks.map((_, row) => ranks.map((__, column) => {
    const label = handLabel(row, column);
    const combos = handCombos(label, knownCards);
    return {
      label,
      category: rangeCategory(range, label),
      combos,
      blocked: combos === 0,
      partiallyBlocked: combos > 0 && combos < handCombos(label),
    };
  }));
}

export function rangeCategoryCount(
  range: ReviewRange,
  category: RangeCategory,
  knownCards: KnownCard[] = [],
) {
  return new Set(range[category]).values()
    .reduce((total, label) => total + handCombos(label, knownCards), 0);
}
