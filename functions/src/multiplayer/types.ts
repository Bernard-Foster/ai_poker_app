// Firestore data model for multiplayer tournaments.
//
// Collections (all writes happen server-side via Admin SDK / callables):
//   tournaments/{tournamentId}                  TournamentDoc          public
//   tournaments/{tournamentId}/entrants/{id}    EntrantDoc             public
//   tables/{tableId}                            TableDoc               public
//   tables/{tableId}/actions/{actionId}         TableActionDoc      public
//   tables/{tableId}/private/{uid}              PrivateHandDoc      owner only
//
// Hole cards live only in tables/{tableId}/private/{uid}. They are copied to
// TableDoc.showdown only when a hand reaches showdown.

export type TournamentMode = "humansOnly" | "mixed";
export type TournamentStatus =
  | "registering"
  | "running"
  | "finished"
  | "cancelled";

export interface TournamentDoc {
  name: string;
  hostUid: string;
  mode: TournamentMode;
  // Bots fill empty seats at start in "mixed" mode; 0 in "humansOnly".
  botFill: number;
  maxPlayers: number;
  startingStack: number;
  // Key into the blind-structure presets shared with the web app.
  structurePreset: string;
  status: TournamentStatus;
  startsAt: number | null;
  level: number;
  levelEndsAt: number | null;
  entrantCount: number;
  tableIds: string[];
  // Reserved for a future voice/video room (WebRTC provider).
  commsRoomId: string | null;
  createdAt: number;
}

export type EntrantStatus = "registered" | "active" | "busted";

export interface EntrantDoc {
  // uid for humans, generated id for bots.
  entrantId: string;
  displayName: string;
  isBot: boolean;
  botTemplateId: string | null;
  status: EntrantStatus;
  tableId: string | null;
  seat: number | null;
  stack: number;
  // 1 = winner. Set when busted or when the tournament ends.
  finishPlace: number | null;
}

export type Street = "preflop" | "flop" | "turn" | "river" | "showdown";

// Card notation matches the web app's PublicCard: rank + suit, e.g. "As".
export type Card = string;

export interface SeatState {
  seat: number;
  entrantId: string | null;
  displayName: string | null;
  isBot: boolean;
  stack: number;
  bet: number;
  folded: boolean;
  allIn: boolean;
  sittingOut: boolean;
}

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  callAmount: number;
  minRaiseTo: number | null;
  maxRaiseTo: number | null;
}

export interface TableDoc {
  tournamentId: string;
  handNumber: number;
  street: Street | null;
  board: Card[];
  pot: number;
  button: number;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  seats: SeatState[];
  actingSeat: number | null;
  legal: LegalActions | null;
  actionDeadline: number | null;
  // Optimistic-concurrency counter; submitAction must echo it back.
  version: number;
  // Revealed hole cards by seat, only populated at showdown.
  showdown: Record<number, Card[]> | null;
  updatedAt: number;
}

export type PlayerActionType = "fold" | "check" | "call" | "raise";

export interface TableActionDoc {
  handNumber: number;
  seat: number;
  type: PlayerActionType | "timeout-fold" | "post-blind";
  amount: number | null;
  at: number;
}

export interface PrivateHandDoc {
  handNumber: number;
  holeCards: Card[];
}
