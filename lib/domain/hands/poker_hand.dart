import '../cards/playing_card.dart';
import 'hand_action.dart';
import 'player_state.dart';

enum HandSource { clubWpt, manual, generated, live, simulatedTournament }

class PokerHand {
  PokerHand({
    required this.id,
    required this.source,
    required this.buttonSeat,
    required this.smallBlind,
    required this.bigBlind,
    required List<PlayerState> startingPlayers,
    required List<HandAction> actions,
    this.tournamentId,
    this.ante = 0,
  }) : assert(id.trim().isNotEmpty),
       assert(buttonSeat >= 0),
       assert(smallBlind >= 0),
       assert(bigBlind >= smallBlind),
       assert(ante >= 0),
       startingPlayers = List.unmodifiable(startingPlayers),
       actions = List.unmodifiable(actions) {
    if (startingPlayers.isEmpty) {
      throw ArgumentError('A hand must contain at least one player.');
    }
    final seats = startingPlayers.map((player) => player.seat).toSet();
    if (seats.length != startingPlayers.length) {
      throw ArgumentError('Every starting player must have a unique seat.');
    }
    if (!seats.contains(buttonSeat)) {
      throw ArgumentError('The button seat must belong to a player.');
    }
    final cards = <PlayingCard>[
      ...startingPlayers.expand((player) => player.holeCards),
    ];
    if (cards.toSet().length != cards.length) {
      throw ArgumentError('Cards cannot be held by multiple players.');
    }
    for (var index = 0; index < actions.length; index++) {
      if (actions[index].sequence != index) {
        throw ArgumentError('Actions must have contiguous sequence numbers.');
      }
    }
  }

  final String id;
  final String? tournamentId;
  final HandSource source;
  final int buttonSeat;
  final int smallBlind;
  final int bigBlind;
  final int ante;
  final List<PlayerState> startingPlayers;
  final List<HandAction> actions;
}
