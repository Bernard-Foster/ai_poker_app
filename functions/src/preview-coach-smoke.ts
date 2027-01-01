/* eslint-disable require-jsdoc */
import assert from "node:assert/strict";
import {initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {consumePreviewCoachQuota} from "./preview-coach";

async function main() {
  assert(process.env.FIRESTORE_EMULATOR_HOST, "Firestore emulator is required");
  initializeApp({projectId: "demo-riverlab-multiplayer"});
  const ref = getFirestore().collection("coachPreviewQuota")
    .doc("preview-test");
  await ref.delete();
  const date = new Date("2026-12-30T12:00:00Z");
  const requests = await Promise.all(
    Array.from({length: 12}, () =>
      consumePreviewCoachQuota("preview-test", date)),
  );
  assert.equal(requests.filter(Boolean).length, 10);
  assert.equal((await ref.get()).get("count"), 10);
  assert.equal(await consumePreviewCoachQuota("preview-test", date), false);
  assert.equal(await consumePreviewCoachQuota(
    "preview-test",
    new Date("2026-12-31T00:00:00Z"),
  ), true);
  assert.equal((await ref.get()).get("count"), 1);
  await ref.set({day: "2026-12-31", count: "invalid"});
  await assert.rejects(consumePreviewCoachQuota(
    "preview-test",
    new Date("2026-12-31T12:00:00Z"),
  ));
  await ref.delete();
  console.log("Preview coach quota smoke passed.");
}

void main();
