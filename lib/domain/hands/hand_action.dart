import '../cards/playing_card.dart';

enum Street { preflop, flop, turn, river, showdown }

enum ActionType {
  postAnte,
  postBlind,
  fold,
  check,
  call,
  bet,
  raise,
  allIn,
  revealCards,
  returnUncalled,
  awardPot,
}

class HandAction {
  HandAction({
    required this.sequence,
    required this.street,
    required this.type,
    this.playerSeat,
    this.amount = 0,
    this.totalContribution = 0,
    List<PlayingCard> board = const [],
    List<PlayingCard> revealedCards = const [],
    this.description,
  }) : assert(sequence >= 0),
       assert(amount >= 0),
       assert(totalContribution >= amount),
       board = List.unmodifiable(board),
       revealedCards = List.unmodifiable(revealedCards) {
    if (playerSeat == null &&
        type != ActionType.awardPot &&
        type != ActionType.returnUncalled) {
      throw ArgumentError.value(
        playerSeat,
        'playerSeat',
        'is required for $type',
      );
    }
  }

  final int sequence;
  final Street street;
  final ActionType type;
  final int? playerSeat;
  final int amount;
  final int totalContribution;
  final List<PlayingCard> board;
  final List<PlayingCard> revealedCards;
  final String? description;

  bool get isPlayerDecision => const {
    ActionType.fold,
    ActionType.check,
    ActionType.call,
    ActionType.bet,
    ActionType.raise,
    ActionType.allIn,
  }.contains(type);
}
