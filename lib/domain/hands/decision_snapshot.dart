import '../cards/playing_card.dart';
import 'hand_action.dart';
import 'player_state.dart';
import 'pot_state.dart';

class DecisionSnapshot {
  DecisionSnapshot({
    required this.handId,
    required this.actionIndex,
    required this.street,
    required List<PlayingCard> board,
    required List<PlayerState> players,
    required List<PotState> pots,
    required this.currentPlayerSeat,
    required this.amountToCall,
    required this.minimumRaise,
    this.lastAction,
  }) : assert(actionIndex >= 0),
       assert(amountToCall >= 0),
       assert(minimumRaise >= 0),
       board = List.unmodifiable(board),
       players = List.unmodifiable(players),
       pots = List.unmodifiable(pots) {
    final seats = players.map((player) => player.seat).toSet();
    if (seats.length != players.length) {
      throw ArgumentError('Every player must have a unique seat.');
    }
    if (players.isEmpty) {
      throw ArgumentError('A snapshot must contain at least one player.');
    }
    if (currentPlayerSeat != null && !seats.contains(currentPlayerSeat)) {
      throw ArgumentError.value(
        currentPlayerSeat,
        'currentPlayerSeat',
        'must refer to a player in the snapshot',
      );
    }
    if (board.length > 5) {
      throw ArgumentError(
        'A Holdem board cannot contain more than five cards.',
      );
    }

    final visibleCards = <PlayingCard>[
      ...board,
      ...players.expand((player) => player.holeCards),
    ];
    if (visibleCards.toSet().length != visibleCards.length) {
      throw ArgumentError('Visible cards must be unique across the snapshot.');
    }
  }

  final String handId;
  final int actionIndex;
  final Street street;
  final List<PlayingCard> board;
  final List<PlayerState> players;
  final List<PotState> pots;
  final int? currentPlayerSeat;
  final int amountToCall;
  final int minimumRaise;
  final HandAction? lastAction;

  int get tablePot => pots.fold(0, (total, pot) => total + pot.amount);
  int get chipsOnTable =>
      tablePot +
      players.fold(0, (total, player) => total + player.streetContribution);

  PlayerState? playerAt(int seat) {
    for (final player in players) {
      if (player.seat == seat) return player;
    }
    return null;
  }
}
