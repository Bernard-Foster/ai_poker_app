import '../cards/playing_card.dart';

enum PlayerStatus { active, folded, allIn, sittingOut, eliminated }

class PlayerState {
  PlayerState({
    required this.seat,
    required this.name,
    required this.stack,
    required this.streetContribution,
    required this.handContribution,
    required this.status,
    List<PlayingCard> holeCards = const [],
  }) : assert(seat >= 0),
       assert(name.trim().isNotEmpty),
       assert(stack >= 0),
       assert(streetContribution >= 0),
       assert(handContribution >= streetContribution),
       assert(holeCards.length <= 2),
       holeCards = List.unmodifiable(holeCards) {
    final uniqueCards = holeCards.toSet();
    if (uniqueCards.length != holeCards.length) {
      throw ArgumentError('A player cannot hold duplicate cards.');
    }
  }

  final int seat;
  final String name;
  final int stack;
  final int streetContribution;
  final int handContribution;
  final PlayerStatus status;
  final List<PlayingCard> holeCards;

  bool get canAct => status == PlayerStatus.active && stack > 0;

  PlayerState copyWith({
    String? name,
    int? stack,
    int? streetContribution,
    int? handContribution,
    PlayerStatus? status,
    List<PlayingCard>? holeCards,
  }) {
    return PlayerState(
      seat: seat,
      name: name ?? this.name,
      stack: stack ?? this.stack,
      streetContribution: streetContribution ?? this.streetContribution,
      handContribution: handContribution ?? this.handContribution,
      status: status ?? this.status,
      holeCards: holeCards ?? this.holeCards,
    );
  }
}
