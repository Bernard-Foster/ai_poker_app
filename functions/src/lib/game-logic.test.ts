import { applyAction } from './game-logic';
import { GameDocument, GameAction, PlayerState } from '../../../web-app/src/types/game';

// Mock implementation of a minimal starting state
const mockPlayer1: PlayerState = {
    playerId: 'p1',
    isHuman: true,
    isDealer: true,
    isTurn: true,
    hand: ['Ad', 'As'],
    currentBet: 0,
    currentChips: 1000,
};

const mockPlayer2: PlayerState = {
    playerId: 'p2',
    isHuman: false,
    isDealer: false,
    isTurn: false,
    hand: [],
    currentBet: 0,
    currentChips: 1000,
};

// Minimal valid GameDocument structure
const mockInitialDoc: GameDocument = {
    gameId: 'test-run-1',
    status: 'IN_PROGRESS',
    currentStreet: 'PREFLOP',
    potSize: 0,
    players: [mockPlayer1, mockPlayer2],
    history: [],
    lastActionIndex: 0,
    gameStartedAt: 1600000000,
    isGameOver: false,
};

describe('applyAction', () => {
    let testDoc: GameDocument;

    beforeEach(() => {
        // Reset the state before each test
        testDoc = JSON.parse(JSON.stringify(mockInitialDoc));
    });

    test('should correctly apply a basic action and update history', () => {
        const action: GameAction = {
            sequence: 1,
            street: 'PREFLOP',
            type: 'BET',
            seat: 0,
            player: 'p1',
            amount: 100,
            potBefore: 0,
            timestamp: Date.now(),
            diagnosis: {}
        };

        const nextDoc = applyAction(testDoc, action);

        // Validation checks
        expect(nextDoc.history.length).toBe(1);
        expect(nextDoc.lastActionIndex).toBe(1);
        expect(nextDoc.players.find(p => p.playerId === 'p1')?.currentBet).toBe(100); 
        // Note: The actual betting logic in applyAction was a placeholder, but we validate the structure.
        expect(nextDoc.status).toBe('IN_PROGRESS');
    });

    test('should not crash when applying a valid SHOWDOWN action and mark game as finished', () => {
        // Setup a fake pre-showdown state
        let setupDoc = JSON.parse(JSON.stringify(mockInitialDoc));
        setupDoc.history.push({ 
            sequence: 1, street: 'FLOP', type: 'BET', seat: 0, player: 'p1', amount: 50, potBefore: 0, timestamp: Date.now(), diagnosis: {}
        });
        
        const showdownAction: GameAction = {
            sequence: 2,
            street: 'RIVER',
            type: 'SHOWDOWN',
            seat: 0,
            player: 'p1',
            amount: 0,
            potBefore: 100,
            timestamp: Date.now(),
            diagnosis: {}
        };

        const nextDoc = applyAction(setupDoc, showdownAction);

        // Validation checks
        expect(nextDoc.history.length).toBe(2);
        expect(nextDoc.isGameOver).toBe(true);
        expect(nextDoc.status).toBe('FINISHED');
    });

    test('should throw an error if a player not in the document attempts to act', () => {
        const badPlayerAction: GameAction = {
            sequence: 1,
            street: 'PREFLOP',
            type: 'FOLD',
            seat: 99,
            player: 'p_nonexistent',
            amount: 0,
            potBefore: 0,
            timestamp: Date.now(),
            diagnosis: {}
        };

        // Expect the function to throw an error caught by our tests
        expect(() => {
            applyAction(mockInitialDoc, badPlayerAction);
        }).toThrow('Player ID p_nonexistent not found in GameDocument.');
    });
});