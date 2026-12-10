import type { ReviewCard, ReviewRange } from "@/lib/reviews/templates";

const suitCodes = {
  "♠": "s",
  "♥": "h",
  "♦": "d",
  "♣": "c",
} as const;

export function pokerKitCards(cards: ReviewCard[]) {
  return cards.map((card) => `${card.rank}${suitCodes[card.suit]}`).join("");
}

export function pokerKitRange(range: ReviewRange) {
  return [...new Set([...range.value, ...range.call, ...range.bluff])].join(",");
}

export function reviewEquityRequest(
  heroCards: ReviewCard[],
  board: ReviewCard[],
  range: ReviewRange,
) {
  const opponentRange = pokerKitRange(range);
  return {
    ranges: [
      pokerKitCards(heroCards),
      ...Array.from({ length: range.opponentCount ?? 1 }, () => opponentRange),
    ],
    board: pokerKitCards(board),
    iterations: 5_000,
  };
}

export function parseEquityResponse(value: unknown) {
  if (!value || typeof value !== "object") {
    throw new Error("PokerKit returned an invalid equity response.");
  }
  const body = value as {
    equities?: unknown;
    iterations?: unknown;
    error?: unknown;
    message?: unknown;
  };
  if (!Array.isArray(body.equities) || typeof body.equities[0] !== "number") {
    throw new Error(
      typeof body.message === "string" ? body.message :
        typeof body.error === "string" ? body.error :
          "PokerKit returned no hero equity.",
    );
  }
  return {
    heroEquity: body.equities[0] * 100,
    equities: body.equities as number[],
    iterations: typeof body.iterations === "number" ? body.iterations : 0,
  };
}
