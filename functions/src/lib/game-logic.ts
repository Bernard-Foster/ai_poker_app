/* eslint-disable valid-jsdoc */
import {
  MultiplayerPublicGame,
  MultiplayerPublicPlayer,
} from "./multiplayer-schema";

/** Raised when a public multiplayer state cannot be advanced. */
export class MultiplayerStateError extends Error {}

/**
 * Finds the next seated player who can still act.
 * @return {string | null} Next player UID or no active player.
 */
export function nextActivePlayer(
  players: MultiplayerPublicPlayer[],
  actingSeat: number,
) {
  const ordered = [...players].sort((left, right) => left.seat - right.seat);
  const actingIndex = ordered.findIndex((player) => player.seat === actingSeat);
  if (actingIndex < 0) return null;
  for (let offset = 1; offset <= ordered.length; offset += 1) {
    const candidate = ordered[(actingIndex + offset) % ordered.length];
    if (!candidate.folded && !candidate.allIn) return candidate.uid;
  }
  return null;
}

/** Verifies the minimum state required to submit a move. */
export function assertRunnableState(game: MultiplayerPublicGame) {
  if (game.status !== "running") {
    throw new MultiplayerStateError("Game is not running.");
  }
  if (!game.currentPlayerUid) {
    throw new MultiplayerStateError("No player is scheduled to act.");
  }
  if (game.revision < 0) {
    throw new MultiplayerStateError("Game revision is invalid.");
  }
}
