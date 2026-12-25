import '../main.dart';
import 'dart:convert';

/// Service to handle the conversion between raw Firebase Firestore data 
/// (Map<String, dynamic>) and strongly-typed game objects.
class GameDataMapper {
  
  /// Converts a raw map representation of a card from Firestore into a Card object.
  /// Expected Firestore structure: 
  /// {
  ///   "rank": "ACE", 
  ///   "suit": "SPADES",
  ///   "is_face_down": false // Optional field to track state
  /// }
  static Card? mapCardFromFirestore(Map<String, dynamic> rawCard) {
    final rankString = rawCard['rank'] as String?;
    final suitString = rawCard['suit'] as String?;

    if (rankString == null || suitString == null) {
      print("Warning: Incomplete raw card data received.");
      return null;
    }

    try {
      // Map string codes back to enums
      final rank = Rank.values.firstWhere((r) => r.toString().split('.').last == rankString.toUpperCase(), 
        orElse: () => Rank.unknown);
      final suit = Suit.values.firstWhere((s) => s.toString().split('.').last == suitString.toUpperCase(),
        orElse: () => Suit.unknown);

      if (rank == Rank.unknown || suit == Suit.unknown) {
          print("Warning: Unknown rank or suit in raw card data.");
          return null;
      }
      
      // Create a temporary Card object. We ignore the 'is_face_down' here 
      // as it would ideally be handled by the game state logic, not just mapping.
      return Card(suit: suit, rank: rank); 
    } catch (e) {
      print("Error mapping card: $e");
      return null;
    }
  }

  /// Converts the 'hands' field in a full GameSession document 
  /// into a map of PlayerID to List<Card>.
  /// Expected Firestore structure:
  /// {
  ///   "hands": {
  ///     "player_id_1": [
  ///       {"rank": "ACE", "suit": "SPADES", "is_face_down": false},
  ///       {"rank": "KING", "suit": "HEARTS", "is_face_down": false}
  ///     ],
  ///     "player_id_2": [ ... ]
  ///   }
  /// }
  static Map<String, List<Card>> mapHandsFromGameSession(Map<String, dynamic> gameSession) {
    final handsMap = gameSession['hands'] as Map<String, dynamic>?;
    if (handsMap == null) {
      print("Warning: 'hands' field is missing or null in game session.");
      return {};
    }

    final mappedHands = <String, List<Card>>{};
    
    handsMap.forEach((playerId, rawCards) {
      final cardsList = rawCards as List<dynamic>?;
      if (cardsList != null) {
        final mappedCards = cardsList
            .whereType<Map<String, dynamic>>()
            .map((rawCard) => GameDataMapper.mapCardFromFirestore(rawCard))
            .where((card) => card != null)
            .toList();
        
        mappedHands[playerId] = mappedCards;
      }
    });

    return mappedHands;
  }

  // Placeholder for mapping a full game state into a cleaner Dart model
  // GameSession? mapFullGameSession(Map<String, dynamic> gameSession) { ... }
}
