import { Firestore, Timestamp, type Transaction } from "@google-cloud/firestore";
import { decodeTournament, encodeTournament } from "@/lib/tournament/checkpoint";
import type { TournamentEngine } from "@/lib/tournament/engine";
import type { StructuredTournamentEngine } from "@/lib/tournament/structured-engine";

type Tournament = TournamentEngine | StructuredTournamentEngine;
const COLLECTION = "tournamentCheckpoints";
const CHUNK_BYTES = 700 * 1024;
const MAX_CHECKPOINT_BYTES = 8 * 1024 * 1024;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export class TournamentNotFound extends Error {
  constructor() {
    super("Tournament is no longer available.");
  }
}
export class TournamentConflict extends Error {
  constructor() {
    super("The tournament changed. Refresh the table before acting again.");
  }
}

type MemoryStore = Map<string, Tournament>;
const globalStore = globalThis as typeof globalThis & {
  riverLabTournaments?: MemoryStore;
  riverLabTournamentVersions?: Map<string, number>;
  riverLabTournamentOwners?: Map<string, string>;
  riverLabFirestore?: Firestore;
};
const memory = globalStore.riverLabTournaments ?? new Map<string, Tournament>();
globalStore.riverLabTournaments = memory;
const versions = globalStore.riverLabTournamentVersions ?? new Map<string, number>();
globalStore.riverLabTournamentVersions = versions;
const owners = globalStore.riverLabTournamentOwners ?? new Map<string, string>();
globalStore.riverLabTournamentOwners = owners;

function usesMemory() {
  return process.env.NODE_ENV !== "production" && !process.env.FIRESTORE_EMULATOR_HOST;
}

function database() {
  globalStore.riverLabFirestore ??= new Firestore();
  return globalStore.riverLabFirestore;
}

function rootRef(id: string) {
  if (!/^tour-[0-9a-f-]{36}$/i.test(id)) throw new TournamentNotFound();
  return database().collection(COLLECTION).doc(`auth-${id}`);
}

function chunkRef(id: string, index: number) {
  return database().collection(COLLECTION).doc(`auth-${id}-chunk-${index}`);
}

async function readFirestore(id: string, ownerUid: string, transaction?: Transaction) {
  const ref = rootRef(id);
  const snapshot = transaction ? await transaction.get(ref) : await ref.get();
  if (!snapshot.exists || snapshot.get("ownerUid") !== ownerUid) throw new TournamentNotFound();
  const count: unknown = snapshot.get("chunkCount");
  const revision: unknown = snapshot.get("revision");
  if (!Number.isInteger(count) || typeof count !== "number" || count < 1 ||
      count > Math.ceil(MAX_CHECKPOINT_BYTES / CHUNK_BYTES) ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) {
    throw new Error("Invalid tournament checkpoint metadata.");
  }
  const refs = Array.from({ length: count }, (_, index) => chunkRef(id, index));
  const chunks = transaction ? await transaction.getAll(...refs) : await database().getAll(...refs);
  const buffers = chunks.map((chunk) => {
    const bytes: unknown = chunk.get("bytes");
    if (!chunk.exists || !Buffer.isBuffer(bytes)) {
      throw new Error("Tournament checkpoint is incomplete.");
    }
    return bytes;
  });
  const tournament = decodeTournament(Buffer.concat(buffers));
  if (tournament.id !== id) throw new Error("Tournament checkpoint ID mismatch.");
  return { tournament, count, revision };
}

function writeFirestore(transaction: Transaction, tournament: Tournament, ownerUid: string, oldCount: number, revision: number) {
  const bytes = encodeTournament(tournament);
  if (bytes.length > MAX_CHECKPOINT_BYTES) {
    throw new Error("Tournament checkpoint exceeds the storage limit.");
  }
  const count = Math.ceil(bytes.length / CHUNK_BYTES);
  const expiresAt = Timestamp.fromMillis(Date.now() + RETENTION_MS);
  transaction.set(rootRef(tournament.id), { ownerUid, chunkCount: count, revision, expiresAt });
  for (let index = 0; index < count; index += 1) {
    transaction.set(chunkRef(tournament.id, index), {
      bytes: bytes.subarray(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES),
      expiresAt,
    });
  }
  for (let index = count; index < oldCount; index += 1) {
    transaction.delete(chunkRef(tournament.id, index));
  }
}

export async function createTournament(tournament: Tournament, ownerUid: string) {
  if (usesMemory()) {
    memory.set(tournament.id, tournament);
    versions.set(tournament.id, 0);
    owners.set(tournament.id, ownerUid);
    return;
  }
  await database().runTransaction(async (transaction) => {
    const existing = await transaction.get(rootRef(tournament.id));
    if (existing.exists) throw new Error("Tournament ID already exists.");
    writeFirestore(transaction, tournament, ownerUid, 0, 0);
  });
}

export async function readTournament(id: string, ownerUid: string) {
  if (usesMemory()) {
    const tournament = memory.get(id);
    if (!tournament || owners.get(id) !== ownerUid) throw new TournamentNotFound();
    return { tournament, revision: versions.get(id) ?? 0 };
  }
  return database().runTransaction(async (transaction) =>
    readFirestore(id, ownerUid, transaction), { readOnly: true });
}

export async function updateTournament<T>(
  id: string,
  ownerUid: string,
  update: (tournament: Tournament) => T,
  expectedRevision?: number,
) {
  if (usesMemory()) {
    const tournament = memory.get(id);
    if (!tournament || owners.get(id) !== ownerUid) throw new TournamentNotFound();
    const revision = versions.get(id) ?? 0;
    if (expectedRevision !== undefined && expectedRevision !== revision) throw new TournamentConflict();
    const result = update(tournament);
    versions.set(id, revision + 1);
    return { result, revision: revision + 1 };
  }
  return database().runTransaction(async (transaction) => {
    const { tournament, count, revision } = await readFirestore(id, ownerUid, transaction);
    if (expectedRevision !== undefined && expectedRevision !== revision) throw new TournamentConflict();
    const result = update(tournament);
    writeFirestore(transaction, tournament, ownerUid, count, revision + 1);
    return { result, revision: revision + 1 };
  });
}
