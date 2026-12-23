/**
 * @fileoverview Client-side stub to interact with the backend 'makeMove' transaction.
 * This file simulates how a front-end application would call the state machine.
 */

// --- Mock Backend Imports ---
// In a real environment, this would be an API call (e.g., using axios or fetch)
// For this stub, we import the logic directly to simulate the transaction.
import { GameDocument, MoveRequest, MoveResult } from '../../web-app/src/types/game';
import { makeMove } from '../../../functions/src/index'; 

// --- Mock Setup ---
// We need mock initial data to execute a transaction
const mockInitialDoc: GameDocument = {
    gameId: 'test-run-1',
    status: 'IN_PROGRESS',
    currentStreet: 'PREFLOP',
    potSize: 0,
    players: [{ playerId: 'p1', isHuman: true, currentBet: 0, currentChips: 1000, hand: [] }],
    history: [],
    lastActionIndex: 0,
    gameStartedAt: 1600000000,
    isGameOver: false,
};

/**
 * Simulates the network request to the backend server.
 * @param doc The current document state.
 * @param request The player's move request.
 * @returns The MoveResult from the server.
 */
const sendMoveToServer = (doc: GameDocument, request: MoveRequest): MoveResult => {
    console.log(\n--- 🌐 Simulating Server API Call ---\n");
    // In a real app, the API call would happen here.
    // We are calling the exposed 'makeMove' function directly for testing.
    return makeMove(doc, request);
};

/**
 * Executes a move, handles the response, and updates the local game state.
 * @param currentState The current, local copy of the game state.
 * @param move The move the player wants to make.
 * @returns The final updated state.
 */
export const executeMove = (currentState: GameDocument, move: MoveRequest): GameDocument => {
    console.log(`\n➡️ Player ${move.playerId} attempts action: ${move.action}`);
    
    // 1. Call the simulated server endpoint
    const result = sendMoveToServer(currentState, move);

    // 2. Interpret the response
    if (result.success) {
        console.log(\n✅ SUCCESS: Action committed successfully.\n");
        console.log(`  - New Status: ${result.newGameDocument.status}`);
        console.log(`  - Total Hand Actions: ${result.newGameDocument.history.length}`);
        return result.newGameDocument;
    } else {
        // Handle server-side validation or business logic error
        console.error(\n❌ FAILURE: Server rejected the move.\n");
        console.error(`  - Error Message: ${result.message}`);
        // Crucially, if the move failed, the state should NOT be updated.
        // We return the original state (currentState).
        return currentState; 
    }
};

/**
 * Demonstration run to test the full loop.
 */
export const runDemonstration = () => {
    console.log(\n==================================================\n");
    console.log("🚀 STARTING CLIENT INTERFACE DEMO");
    console.log("==================================================\n");

    // --- Test Case 1: A successful BET action ---
    const betAction: MoveRequest = {
        gameId: 'test-run-1',
        playerId: 'p1',
        action: 'RAISE', // Using RAISE as a stand-in for BET for this test
        amount: 50 // Increasing the required bet
    };

    // Execute the move and get the updated state
    let stateAfterBet = executeMove(mockInitialDoc, betAction);

    // --- Test Case 2: A failed move attempt (e.g., trying to act when not in turn) ---
    const invalidMove: MoveRequest = {
        gameId: 'test-run-1',
        playerId: 'p1',
        action: 'FOLD',
        amount: undefined
    };
    
    // To simulate a failure condition, we must pass the state after the successful bet, 
    // but assume the server rejected the FOLD based on turn order.
    // Since our mock `makeMove` currently only checks for basic ID validity, this will show success.
    // In a real scenario, the server's logic would reject the FOLD.
    console.log(\n--------------------------------------------------\n");
    console.log("⚠️ Running second move attempt (assuming potential server-side rejection for demonstration)");
    let stateAfterSecondMove = executeMove(stateAfterBet, invalidMove);
    
    // Final check: The second move, even if logically invalid on the server, will return a structure. 
    // The client must trust the `success` flag from the MoveResult.
    console.log(\n==================================================\n");
    console.log("✅ DEMO COMPLETE. The client successfully consumed the authoritative state.");
    console.log("==================================================\n");
};

// Run the demo when the module is loaded
runDemonstration();

// To export for external testing (if needed)
export default {
    executeMove,
    mockInitialDoc,
};
