import 'package:flutter_test/flutter_test.dart';
import 'package:poker_app/domain/domain.dart';

void main() {
  group('PlayingCard', () {
    test('parses and preserves canonical card codes', () {
      expect(PlayingCard.parse('As').code, 'As');
      expect(PlayingCard.parse('th').code, 'Th');
    });

    test('rejects invalid card strings', () {
      expect(() => PlayingCard.parse('A'), throwsFormatException);
      expect(() => PlayingCard.parse('1s'), throwsFormatException);
      expect(() => PlayingCard.parse('Ax'), throwsFormatException);
    });
  });

  group('Poker domain invariants', () {
    test('player cards and pot seats are defensively copied', () {
      final cards = <PlayingCard>[PlayingCard.parse('As')];
      final seats = <int>{0, 1};
      final player = _player(0, holeCards: cards);
      final pot = PotState(
        id: 0,
        type: PotType.main,
        amount: 100,
        eligibleSeats: seats,
      );

      cards.add(PlayingCard.parse('Kd'));
      seats.add(2);

      expect(player.holeCards, hasLength(1));
      expect(pot.eligibleSeats, {0, 1});
      expect(
        () => player.holeCards.add(PlayingCard.parse('Qh')),
        throwsUnsupportedError,
      );
    });

    test('players cannot hold duplicate cards', () {
      expect(
        () => _player(
          0,
          holeCards: [PlayingCard.parse('As'), PlayingCard.parse('As')],
        ),
        throwsArgumentError,
      );
    });

    test('snapshots reject duplicate visible cards', () {
      final ace = PlayingCard.parse('As');

      expect(
        () => DecisionSnapshot(
          handId: 'hand-1',
          actionIndex: 0,
          street: Street.flop,
          board: [ace, PlayingCard.parse('Kd'), PlayingCard.parse('2c')],
          players: [
            _player(0, holeCards: [ace]),
          ],
          pots: [
            PotState(id: 0, type: PotType.main, amount: 20, eligibleSeats: {0}),
          ],
          currentPlayerSeat: 0,
          amountToCall: 0,
          minimumRaise: 2,
        ),
        throwsArgumentError,
      );
    });

    test('hands require contiguous action sequences', () {
      expect(
        () => PokerHand(
          id: 'hand-1',
          source: HandSource.generated,
          buttonSeat: 0,
          smallBlind: 1,
          bigBlind: 2,
          startingPlayers: [_player(0)],
          actions: [
            HandAction(
              sequence: 2,
              street: Street.preflop,
              type: ActionType.check,
              playerSeat: 0,
            ),
          ],
        ),
        throwsArgumentError,
      );
    });

    test('snapshot exposes derived chip totals', () {
      final snapshot = DecisionSnapshot(
        handId: 'hand-1',
        actionIndex: 3,
        street: Street.flop,
        board: [
          PlayingCard.parse('Ah'),
          PlayingCard.parse('Kd'),
          PlayingCard.parse('2c'),
        ],
        players: [
          _player(0, stack: 90, streetContribution: 10, handContribution: 20),
          _player(1, stack: 95, streetContribution: 5, handContribution: 15),
        ],
        pots: [
          PotState(
            id: 0,
            type: PotType.main,
            amount: 20,
            eligibleSeats: {0, 1},
          ),
        ],
        currentPlayerSeat: 1,
        amountToCall: 5,
        minimumRaise: 10,
      );

      expect(snapshot.tablePot, 20);
      expect(snapshot.chipsOnTable, 35);
      expect(snapshot.playerAt(1)?.stack, 95);
    });
  });
}

PlayerState _player(
  int seat, {
  int stack = 100,
  int streetContribution = 0,
  int handContribution = 0,
  List<PlayingCard> holeCards = const [],
}) {
  return PlayerState(
    seat: seat,
    name: 'Player $seat',
    stack: stack,
    streetContribution: streetContribution,
    handContribution: handContribution,
    status: PlayerStatus.active,
    holeCards: holeCards,
  );
}
