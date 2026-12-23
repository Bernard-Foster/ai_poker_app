import { GameDocument, MoveRequest, MoveResult } from \"../../../web-app/src/types/game\";
import { applyAction } from \"./lib/game-logic\";

/**
 * The primary entry point for handling a player move in a running game.
 * This function is designed to be used within a transactional cloud function environment.
 * @param currentDoc The authoritative state before the move.
 * @param request The move request from the client.
 * @returns The result containing the new state or a validation error.
 */
export const makeMove = (currentDoc: GameDocument, request: MoveRequest): MoveResult => {
    // 1. Validation step (A complete solution would use a separate validator)
    // if (!validateMoveRequest(currentDoc, request)) {
    //     return { success: false, newGameDocument: currentDoc, message: "Pre-check failed." };
    // }

    try {
        // 2. State Transition
        const newGameDocument = applyAction(currentDoc, {
            sequence: currentDoc.history.length + 1, // Assume sequential action logging
            street: currentDoc.currentStreet,
            type: request.action,
            seat: currentDoc.players.findIndex(p => p.playerId === request.playerId),
            player: request.playerId,
            amount: request.amount,
            potBefore: currentDoc.potSize,
            timestamp: Date.now(),
            diagnosis: {}, // Placeholder
        });

        return { success: true, newGameDocument: newGameDocument, message: \"Action committed successfully.\" };

    } catch (e) {
        // 3. Error Handling
        const error = e instanceof Error ? e.message : \"Unknown error during state transition.\";
        return { success: false, newGameDocument: currentDoc, message: \`ERROR: \${error}\` };
    }
};

