export type MultiplayerStreet = "waiting" | "preflop" | "flop" | "turn" | "river" | "complete";
export type MultiplayerActionType = "fold" | "check" | "call" | "bet" | "raise";

export type PublicCard = { rank: string; suit: string };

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
  handResult: {
    reason: "folded" | "showdown";
    totalPot: number;
    winners: Array<{
      uid: string;
      seat: number;
      displayName: string;
      amountWon: number;
    }>;
    revealedCards: Record<string, PublicCard[]>;
  } | null;
  createdAt: string;
  updatedAt: string;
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

export type SubmitMoveRequest = {
  gameId: string;
  expectedRevision: number;
  action: MultiplayerActionType;
  amount?: number;
};
