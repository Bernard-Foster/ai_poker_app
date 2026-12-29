/* eslint-disable valid-jsdoc */
export const MULTIPLAYER_SCHEMA_VERSION = 1;

export type MultiplayerStreet =
  | "waiting"
  | "preflop"
  | "flop"
  | "turn"
  | "river"
  | "complete";

export type MultiplayerActionType =
  | "fold"
  | "check"
  | "call"
  | "bet"
  | "raise";

export type PublicCard = {
  rank: string;
  suit: string;
};

export type MultiplayerLegalAction = {
  type: MultiplayerActionType;
  minAmount?: number;
  maxAmount?: number;
};

export type MultiplayerPublicPlayer = {
  uid: string;
  seat: number;
  displayName: string;
  stack: number;
  startingHandStack: number;
  streetContribution: number;
  handContribution: number;
  folded: boolean;
  allIn: boolean;
  botTemplateId?: string;
};

export type MultiplayerPublicGame = {
  schemaVersion: number;
  gameId: string;
  hostUid: string;
  status: "waiting" | "running" | "complete";
  revision: number;
  playerUids: string[];
  maxPlayers: number;
  handNumber: number;
  smallBlind: number;
  bigBlind: number;
  minimumRaise: number;
  street: MultiplayerStreet;
  board: PublicCard[];
  pot: number;
  buttonSeat: number | null;
  currentPlayerUid: string | null;
  legalActions: MultiplayerLegalAction[];
  players: MultiplayerPublicPlayer[];
  lastAction: MultiplayerActionRecord | null;
  handStartedAt: string | null;
  handCompletedAt: string | null;
  handResult: MultiplayerHandResult | null;
  createdAt: string;
  updatedAt: string;
};

export type MultiplayerHandWinner = {
  uid: string;
  seat: number;
  displayName: string;
  amountWon: number;
};

export type MultiplayerHandResult = {
  reason: "folded" | "showdown";
  totalPot: number;
  winners: MultiplayerHandWinner[];
  revealedCards: Record<string, PublicCard[]>;
};

export type MultiplayerPrivatePlayer = {
  schemaVersion: number;
  gameId: string;
  uid: string;
  handNumber: number;
  holeCards: PublicCard[];
  updatedAt: string;
};

export type MultiplayerActionRecord = {
  schemaVersion: number;
  actionId: string;
  gameId: string;
  handNumber: number;
  sequence: number;
  revision: number;
  actorUid: string;
  street: MultiplayerStreet;
  type: MultiplayerActionType;
  amount: number | null;
  potBefore: number;
  stackBefore: number;
  stackAfter: number;
  boardAfter: PublicCard[];
  boardTransitions: Array<{
    street: "flop" | "turn" | "river";
    board: PublicCard[];
  }>;
  streetAfter: MultiplayerStreet;
  createdAt: string;
};

export type CreateGameRequest = {
  displayName: string;
  maxPlayers?: number;
  startingStack?: number;
  smallBlind?: number;
  bigBlind?: number;
};

export type JoinGameRequest = {
  gameId: string;
  displayName: string;
};

export type StartGameRequest = {
  gameId: string;
};

export type MultiplayerInternalState = {
  schemaVersion: number;
  gameId: string;
  remainingDeck: PublicCard[];
  actedPlayerUids: string[];
};

export type SubmitMoveRequest = {
  gameId: string;
  expectedRevision: number;
  action: MultiplayerActionType;
  amount?: number;
};

/** Validates a player-visible multiplayer name. */
export function validateDisplayName(value: unknown) {
  return typeof value === "string" &&
    value.trim().length >= 1 && value.trim().length <= 32;
}

/** Type guard for the multiplayer action union. */
export function isMultiplayerActionType(
  value: unknown,
): value is MultiplayerActionType {
  return ["fold", "check", "call", "bet", "raise"]
    .includes(String(value));
}

/** Validates the create-session callable payload. */
export function validateCreateGameRequest(
  value: unknown,
): value is CreateGameRequest {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<CreateGameRequest>;
  const maxPlayers = data.maxPlayers ?? 6;
  const startingStack = data.startingStack ?? 10_000;
  const smallBlind = data.smallBlind ?? 50;
  const bigBlind = data.bigBlind ?? 100;
  return validateDisplayName(data.displayName) &&
    Number.isInteger(maxPlayers) && maxPlayers >= 2 && maxPlayers <= 9 &&
    Number.isInteger(startingStack) && startingStack >= 100 &&
    startingStack <= 1_000_000 &&
    Number.isInteger(smallBlind) && smallBlind > 0 &&
    Number.isInteger(bigBlind) && bigBlind >= smallBlind * 2 &&
    bigBlind <= startingStack;
}

/** Validates the join-session callable payload. */
export function validateJoinGameRequest(
  value: unknown,
): value is JoinGameRequest {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<JoinGameRequest>;
  return typeof data.gameId === "string" && data.gameId.length >= 1 &&
    data.gameId.length <= 128 && validateDisplayName(data.displayName);
}

/** Validates the host start-game request. */
export function validateStartGameRequest(
  value: unknown,
): value is StartGameRequest {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<StartGameRequest>;
  return typeof data.gameId === "string" &&
    data.gameId.length >= 1 && data.gameId.length <= 128;
}

/** Validates a revision-aware move request. */
export function validateSubmitMoveRequest(
  value: unknown,
): value is SubmitMoveRequest {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<SubmitMoveRequest>;
  return typeof data.gameId === "string" && data.gameId.length >= 1 &&
    data.gameId.length <= 128 &&
    Number.isInteger(data.expectedRevision) &&
    (data.expectedRevision ?? -1) >= 0 &&
    isMultiplayerActionType(data.action) &&
    (data.amount === undefined || data.amount === null ||
      (Number.isInteger(data.amount) && (data.amount ?? -1) >= 0));
}
