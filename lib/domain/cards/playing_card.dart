enum Suit {
  clubs('c'),
  diamonds('d'),
  hearts('h'),
  spades('s');

  const Suit(this.code);

  final String code;

  static Suit parse(String code) => Suit.values.firstWhere(
    (suit) => suit.code == code.toLowerCase(),
    orElse: () => throw FormatException('Invalid suit: $code'),
  );
}

enum Rank {
  two('2', 2),
  three('3', 3),
  four('4', 4),
  five('5', 5),
  six('6', 6),
  seven('7', 7),
  eight('8', 8),
  nine('9', 9),
  ten('T', 10),
  jack('J', 11),
  queen('Q', 12),
  king('K', 13),
  ace('A', 14);

  const Rank(this.code, this.value);

  final String code;
  final int value;

  static Rank parse(String code) {
    final normalized = code.toUpperCase();
    return Rank.values.firstWhere(
      (rank) => rank.code == normalized,
      orElse: () => throw FormatException('Invalid rank: $code'),
    );
  }
}

class PlayingCard implements Comparable<PlayingCard> {
  const PlayingCard({required this.rank, required this.suit});

  final Rank rank;
  final Suit suit;

  factory PlayingCard.parse(String value) {
    if (value.length != 2) {
      throw FormatException('A card must contain a rank and suit: $value');
    }

    return PlayingCard(rank: Rank.parse(value[0]), suit: Suit.parse(value[1]));
  }

  String get code => '${rank.code}${suit.code}';

  @override
  int compareTo(PlayingCard other) {
    final rankComparison = rank.value.compareTo(other.rank.value);
    return rankComparison != 0
        ? rankComparison
        : suit.index.compareTo(other.suit.index);
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is PlayingCard && rank == other.rank && suit == other.suit;

  @override
  int get hashCode => Object.hash(rank, suit);

  @override
  String toString() => code;
}
