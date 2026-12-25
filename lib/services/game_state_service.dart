import 'package:cloud_firestore/cloud_firestore.dart';
import '../main.dart';
import 'game_data_mapper.dart';

/// Service responsible for mutating the game state in Firestore.
class GameStateService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  final String gameId;

  GameStateService(this.gameId);

  /// Handles the logic of a player making a move (e.g., fold, call, raise).
  /// This operation requires a secure transaction in a real production environment
  /// to prevent race conditions, but we will use a simple set for now.
  Future<void> makeMove(String playerId, String moveType, Map<String, dynamic> moveDetails) async {
    try {
      // 1. Get the current game state to ensure atomicity (optimistic read)
      final docRef = _firestore.collection('gameSessions').doc(gameId);
      final documentSnapshot = await docRef.get();

      if (!documentSnapshot.exists) {
        throw Exception('Game session not found.');
      }

      final Map<String, dynamic> currentGameState = documentSnapshot.data()!;

      // 2. Prepare the updates
      final timestamp = FieldValue.serverTimestamp();
      final moveData = {
        'move_details': moveDetails,
        'timestamp': timestamp,
        'player_id': playerId,
        'move_type': moveType,
      };

      // 3. Atomically update the game state.
      // In a real game, 'currentGameState' would be complexly analyzed to determine
      // if the move is valid (e.g., is the player allowed to act right now?).
      // Here, we just append the move to a 'moveHistory' array.
      
      await _firestore.runTransaction((transaction) async {
        final doc = await transaction.get(docRef);
        if (!doc.exists) {
          throw Exception("Game document vanished during transaction.");
        }

        final List<Map<String, dynamic>>? history = doc.data()?['moveHistory'] as List<Map<String, dynamic>>?;
        
        final newHistory = [...(history ?? []), moveData];

        transaction.update(docRef, {
          'moveHistory': newHistory,
          'last_updated': FieldValue.serverTimestamp(),
          // Other game states might be updated here (e.g., current_bet_amount)
        });
      });

      print('🟢 Move successfully processed for player $playerId: $moveType');

    } catch (e) {
      console.error('🔴 Error processing move for player $playerId: $e');
      throw e;
    }
  }

  /// Creates a new game session document in Firestore.
  Future<String> createNewGameSession(String initialPlayerId) async {
    final docRef = await _firestore.collection('gameSessions').add({
      'status': 'waiting_for_players',
      'current_game_id': null,
      'hands': {
        // Initial hands will be empty,
        // and the GameDataMapper will handle the structural change later
        // when hands are dealt.
        initialPlayerId: [], 
      },
      'moveHistory': [],
      'createdAt': FieldValue.serverTimestamp(),
    });
    
    // Use the generated ID
    return docRef.id;
  }
}
