import type { TournamentHandHistory } from "@/lib/tournament/history";

const DATABASE_NAME = "riverlab-tournament-history";
const DATABASE_VERSION = 1;
const STORE_NAME = "hands";
const LEGACY_PREFIX = "riverlab:tournament-history:v1:";
const LEGACY_KEY = "riverlab:tournament-history:v1";
const HISTORY_EVENT = "riverlab:history-updated";
export const HISTORY_MAX_HANDS = 500;
export const HISTORY_MAX_BYTES = 100 * 1024 * 1024;

export type TournamentHistoryStorageStatus = {
  ownerId: string;
  handCount: number;
  bytesUsed: number;
  handLimit: number;
  byteLimit: number;
  evictedHands: number;
  lastError: string | null;
};

type StoredHistoryHand = TournamentHandHistory & {
  ownerId: string;
  bytes: number;
};

const cache = new Map<string, TournamentHandHistory[]>();
const statusCache = new Map<string, TournamentHistoryStorageStatus>();

function ownerKey(ownerId?: string) {
  return ownerId ?? "guest";
}

function bytesOf(value: unknown) {
  return new Blob([JSON.stringify(value)]).size;
}

function legacyHands(ownerId?: string) {
  if (typeof window === "undefined") return [];
  try {
    const stored = window.localStorage.getItem(`${LEGACY_PREFIX}${ownerKey(ownerId)}`) ??
      (!ownerId ? window.localStorage.getItem(LEGACY_KEY) : null);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed as TournamentHandHistory[] : [];
  } catch {
    return [];
  }
}

function removeLegacy(ownerId?: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${LEGACY_PREFIX}${ownerKey(ownerId)}`);
    if (!ownerId) window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // IndexedDB remains authoritative; legacy cleanup is best effort.
  }
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      const store = database.createObjectStore(STORE_NAME, { keyPath: ["ownerId", "id"] });
      store.createIndex("ownerIdStartedAt", ["ownerId", "startedAt"]);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to open tournament history storage."));
  });
}

function getAllForOwner(database: IDBDatabase, owner: string) {
  return new Promise<StoredHistoryHand[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME)
      .index("ownerIdStartedAt")
      .getAll(IDBKeyRange.bound([owner, ""], [owner, "\uffff"]));
    request.onsuccess = () => resolve(request.result as StoredHistoryHand[]);
    request.onerror = () => reject(request.error ?? new Error("Unable to read tournament history."));
  });
}

function persistedHands(hands: TournamentHandHistory[], owner: string) {
  return hands.map((hand) => ({ ...hand, ownerId: owner, bytes: bytesOf(hand) })) as StoredHistoryHand[];
}

export function planTournamentHistoryRetention(
  hands: TournamentHandHistory[],
  maxHands = HISTORY_MAX_HANDS,
  maxBytes = HISTORY_MAX_BYTES,
) {
  const stored = hands.map((hand) => ({ ...hand, ownerId: "", bytes: bytesOf(hand) })) as StoredHistoryHand[];
  return retainedStoredHands(stored, maxHands, maxBytes);
}

function retainedStoredHands(
  hands: StoredHistoryHand[],
  maxHands = HISTORY_MAX_HANDS,
  maxBytes = HISTORY_MAX_BYTES,
) {
  const sorted = [...hands].sort((left, right) =>
    left.startedAt.localeCompare(right.startedAt) || left.id.localeCompare(right.id),
  );
  const retained: StoredHistoryHand[] = [];
  let bytes = 0;
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const hand = sorted[index];
    if (retained.length >= maxHands || bytes + hand.bytes > maxBytes) continue;
    retained.push(hand);
    bytes += hand.bytes;
  }
  return {
    hands: retained.reverse(),
    evicted: sorted.length - retained.length,
    bytes,
  };
}

function updateStatus(owner: string, hands: StoredHistoryHand[], evictedHands: number, lastError: string | null) {
  const status: TournamentHistoryStorageStatus = {
    ownerId: owner,
    handCount: hands.length,
    bytesUsed: hands.reduce((total, hand) => total + hand.bytes, 0),
    handLimit: HISTORY_MAX_HANDS,
    byteLimit: HISTORY_MAX_BYTES,
    evictedHands,
    lastError,
  };
  statusCache.set(owner, status);
  return status;
}

function dispatchHistoryUpdated(owner: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(HISTORY_EVENT, { detail: { ownerId: owner === "guest" ? undefined : owner, status: statusCache.get(owner) } }));
  }
}

export function cachedTournamentHistory(ownerId?: string) {
  return cache.get(ownerKey(ownerId)) ?? [];
}

export function tournamentHistoryStorageStatus(ownerId?: string) {
  return statusCache.get(ownerKey(ownerId)) ?? {
    ownerId: ownerKey(ownerId),
    handCount: cachedTournamentHistory(ownerId).length,
    bytesUsed: 0,
    handLimit: HISTORY_MAX_HANDS,
    byteLimit: HISTORY_MAX_BYTES,
    evictedHands: 0,
    lastError: null,
  };
}

export async function loadTournamentHistory(ownerId?: string) {
  const owner = ownerKey(ownerId);
  if (typeof window === "undefined") return cachedTournamentHistory(ownerId);
  try {
    const database = await openDatabase();
    const indexed = await getAllForOwner(database, owner);
    const legacy = legacyHands(ownerId);
    const merged = new Map<string, StoredHistoryHand>();
    indexed.forEach((hand) => merged.set(hand.id, hand));
    persistedHands(legacy, owner).forEach((hand) => merged.set(hand.id, hand));
    const retained = retainedStoredHands([...merged.values()]);
    if (legacy.length > 0) {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      retained.hands.forEach((hand) => transaction.objectStore(STORE_NAME).put(hand));
      transaction.oncomplete = () => removeLegacy(ownerId);
      await new Promise<void>((resolve, reject) => {
        transaction.addEventListener("complete", () => resolve(), { once: true });
        transaction.addEventListener("error", () => reject(transaction.error), { once: true });
      });
    }
    const hands = retained.hands.map(({ ownerId: _ownerId, bytes: _bytes, ...hand }) => hand as TournamentHandHistory);
    cache.set(owner, hands);
    updateStatus(owner, retained.hands, retained.evicted, null);
    database.close();
    return hands;
  } catch (error) {
    const hands = legacyHands(ownerId);
    cache.set(owner, hands);
    updateStatus(owner, persistedHands(hands, owner), 0, error instanceof Error ? error.message : "Unable to load history storage.");
    return hands;
  }
}

export async function saveTournamentHistory(hands: TournamentHandHistory[], ownerId?: string) {
  if (typeof window === "undefined" || hands.length === 0) return tournamentHistoryStorageStatus(ownerId);
  const owner = ownerKey(ownerId);
  try {
    const database = await openDatabase();
    const indexed = await getAllForOwner(database, owner);
    const merged = new Map<string, StoredHistoryHand>();
    indexed.forEach((hand) => merged.set(hand.id, hand));
    persistedHands(hands, owner).forEach((hand) => merged.set(hand.id, hand));
    const retained = retainedStoredHands([...merged.values()]);
    const retainedIds = new Set(retained.hands.map((hand) => hand.id));
    const transaction = database.transaction(STORE_NAME, "readwrite");
    indexed.filter((hand) => !retainedIds.has(hand.id)).forEach((hand) => transaction.objectStore(STORE_NAME).delete([owner, hand.id]));
    retained.hands.forEach((hand) => transaction.objectStore(STORE_NAME).put(hand));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to save tournament history."));
    });
    database.close();
    const visibleHands = retained.hands.map(({ ownerId: _ownerId, bytes: _bytes, ...hand }) => hand as TournamentHandHistory);
    cache.set(owner, visibleHands);
    const status = updateStatus(owner, retained.hands, retained.evicted, null);
    dispatchHistoryUpdated(owner);
    return status;
  } catch (error) {
    const status = updateStatus(owner, persistedHands(cache.get(owner) ?? [], owner), 0, error instanceof Error ? error.message : "Unable to save history storage.");
    dispatchHistoryUpdated(owner);
    return status;
  }
}

export function subscribeTournamentHistory(listener: () => void, ownerId?: string) {
  const owner = ownerKey(ownerId);
  const onHistoryUpdated = (event: Event) => {
    const detail = (event as CustomEvent<{ ownerId?: string }>).detail;
    if (ownerKey(detail?.ownerId) === owner) listener();
  };
  window.addEventListener(HISTORY_EVENT, onHistoryUpdated);
  return () => window.removeEventListener(HISTORY_EVENT, onHistoryUpdated);
}
