import PokerCard, { CardRank, CardSuit } from "poker-ts/dist/lib/card";
import PokerHand, { HandRanking } from "poker-ts/dist/lib/hand";
import type { PublicCard } from "@/lib/tournament/engine";

const rankKeys: Record<string, keyof typeof CardRank> = {
  "2": "_2",
  "3": "_3",
  "4": "_4",
  "5": "_5",
  "6": "_6",
  "7": "_7",
  "8": "_8",
  "9": "_9",
  T: "T",
  J: "J",
  Q: "Q",
  K: "K",
  A: "A",
};

const suitKeys: Record<string, keyof typeof CardSuit> = {
  c: "CLUBS",
  d: "DIAMONDS",
  h: "HEARTS",
  s: "SPADES",
};

export function handRankingName(ranking: number) {
  const names: Record<number, string> = {
    [HandRanking.HIGH_CARD]: "high card",
    [HandRanking.PAIR]: "one pair",
    [HandRanking.TWO_PAIR]: "two pair",
    [HandRanking.THREE_OF_A_KIND]: "three of a kind",
    [HandRanking.STRAIGHT]: "a straight",
    [HandRanking.FLUSH]: "a flush",
    [HandRanking.FULL_HOUSE]: "a full house",
    [HandRanking.FOUR_OF_A_KIND]: "four of a kind",
    [HandRanking.STRAIGHT_FLUSH]: "a straight flush",
    [HandRanking.ROYAL_FLUSH]: "a royal flush",
  };
  return names[ranking] ?? "a made hand";
}

export function evaluateMadeHand(
  holeCards: PublicCard[],
  board: PublicCard[],
) {
  if (holeCards.length !== 2 || board.length !== 5) return null;
  const cards = [...holeCards, ...board].map((card) =>
    new PokerCard(CardRank[rankKeys[card.rank]], CardSuit[suitKeys[card.suit]]),
  );
  return handRankingName(PokerHand.of(cards).ranking());
}
