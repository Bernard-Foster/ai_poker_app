import { GameDocument, GameAction, PlayerState } from \"../../../web-app/src/types/game\";

/**
 * Applies a single GameAction to a GameDocument, resulting in a new state.
 * This is the heart of the state machine.
 *
 * @param currentDoc The current, authoritative game state.
 * @param action The action to be processed.
 * @returns The new GameDocument state.
 */
export function applyAction(currentDoc: GameDocument, action: GameAction): GameDocument {
    // Create a deep copy to ensure immutability of the original state
    const nextDoc = JSON.parse(JSON.stringify(currentDoc));
    const nextPlayer = nextDoc.players.find(p => p.playerId === action.player);

    // Basic integrity checks
    if (!nextPlayer) {
        throw new Error(\`Player ID \${action.player} not found in GameDocument.\`);
    }

    if (action.type === 'RAISE' || action.type === 'BET') {
        // Logic for raising/betting:
        // 1. Validate the amount (e.g., must be at least the minimum raise size).
        // 2. Update the player's current bet amount.
        // 3. Update the global potSize.
        
        // Placeholder implementation: just log the change
        console.log(\`\${action.player} raised/bet \${action.amount} chips.\`);

    } else if (action.type === 'CALL') {
        // Logic for calling:
        // 1. Update the player's bet to match the current required amount.
        // 2. Update the global potSize.
    }
    
    // A real implementation would involve complex betting round tracking and
    // turn sequencing (preflop, flop, turn, river betting structures).

    // Record the action in the history array
    nextDoc.history.push(action);

    // Check for game end conditions (simplified check)
    if (action.type === 'SHOWDOWN') {
        nextDoc.isGameOver = true;
        nextDoc.status = 'FINISHED';
    }

    return nextDoc;
}

/**
 * Helper function to determine the current player based on the action sequence.
 * (Simplified: assumes a sequential player rotation)
 */
export function getCurrentPlayer(currentDoc: GameDocument, actionIndex: number): PlayerState {
    // In a real game, this would involve tracking active/folded players 
    // and comparing to the action log.
    return currentDoc.players[actionIndex % currentDoc.players.length];
}
