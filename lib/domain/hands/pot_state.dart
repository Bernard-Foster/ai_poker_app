enum PotType { main, side }

class PotState {
  PotState({
    required this.id,
    required this.type,
    required this.amount,
    required Set<int> eligibleSeats,
  }) : assert(id >= 0),
       assert(amount >= 0),
       eligibleSeats = Set.unmodifiable(eligibleSeats) {
    if (eligibleSeats.isEmpty) {
      throw ArgumentError('A pot must have at least one eligible seat.');
    }
    if (eligibleSeats.any((seat) => seat < 0)) {
      throw ArgumentError('Pot eligibility contains an invalid seat.');
    }
  }

  final int id;
  final PotType type;
  final int amount;
  final Set<int> eligibleSeats;
}
