import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import type { TournamentHandHistory } from "@/lib/tournament/history";
import {
  cachedTournamentHistory,
  loadTournamentHistory,
  planTournamentHistoryRetention,
  saveTournamentHistory,
  tournamentHistoryStorageStatus,
} from "@/lib/tournament/history-storage";

const local = new Map<string, string>();
const windowStub = new EventTarget() as EventTarget & {
  localStorage: Storage;
};
windowStub.localStorage = {
  get length() { return local.size; },
  clear: () => local.clear(),
  getItem: (key: string) => local.get(key) ?? null,
  key: (index: number) => [...local.keys()][index] ?? null,
  removeItem: (key: string) => local.delete(key),
  setItem: (key: string, value: string) => local.set(key, value),
};
Object.assign(globalThis, {
  window: windowStub,
  CustomEvent: class<T> extends Event {
    detail: T;
    constructor(type: string, init: CustomEventInit<T>) {
      super(type);
      this.detail = init.detail as T;
    }
  },
});

function hand(id: string, timestamp: string, marker: string): TournamentHandHistory {
  return {
    id,
    tournamentId: "storage-smoke",
    tableId: "table-1",
    handNumber: Number(marker),
    level: 1,
    buttonSeat: 0,
    smallBlind: 50,
    bigBlind: 100,
    ante: 0,
    startedAt: timestamp,
    completedAt: timestamp,
    players: [{
      seat: 0,
      name: "You",
      isHero: true,
      startingStack: 10_000,
      endingStack: 10_000,
      entryNumber: 1,
    }],
    actions: [{
      sequence: 1,
      street: "preflop",
      type: "check",
      player: marker,
      botTrace: {
        traceVersion: 2,
        policyId: `trace-${marker}`,
        profileId: "nit",
        street: "preflop",
        selectedAction: "check",
        stages: [],
      },
    }],
    finalBoard: [],
    winners: [],
  };
}

async function main() {
  const legacy = hand("legacy", "2026-01-01T00:00:00.000Z", "1");
  local.set("riverlab:tournament-history:v1:guest", JSON.stringify([legacy]));
  assert.equal((await loadTournamentHistory()).length, 1);
  assert.equal(local.get("riverlab:tournament-history:v1:guest"), undefined);
  assert.equal(cachedTournamentHistory()[0].actions[0].botTrace?.traceVersion, 2);

  const second = hand("second", "2026-01-02T00:00:00.000Z", "2");
  const updated = { ...legacy, handNumber: 99 };
  const status = await saveTournamentHistory([second, updated]);
  assert.equal(status.handCount, 2);
  assert.equal(status.bytesUsed > 0, true);
  assert.equal(status.evictedHands, 0);
  assert.equal((await loadTournamentHistory()).find((entry) => entry.id === legacy.id)?.handNumber, 99);
  assert.equal((await loadTournamentHistory("other")).length, 0);
  assert.equal(tournamentHistoryStorageStatus().lastError, null);

  const many = Array.from({ length: 3 }, (_, index) => hand(
    `many-${index}`,
    `2026-01-0${index + 1}T00:00:00.000Z`,
    String(index + 1),
  ));
  const handCapped = planTournamentHistoryRetention(many, 2, 100_000);
  assert.deepEqual(handCapped.hands.map((entry) => entry.id), ["many-1", "many-2"]);
  const oneByteCapped = planTournamentHistoryRetention(many, 3, 600);
  assert(oneByteCapped.bytes <= 600);
  assert(oneByteCapped.evicted > 0);

  console.log("history storage smoke passed");
}

void main();
