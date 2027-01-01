/* eslint-disable valid-jsdoc */
import {getApps, initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {HttpsError, onCall} from "firebase-functions/v2/https";
import {
  createMultiplayerGame,
  getMultiplayerGame,
  joinMultiplayerGame,
  startMultiplayerGame as startMultiplayerGameCore,
  submitMultiplayerMove as submitMultiplayerMoveCore,
} from "./lib/multiplayer-game";
import {
  validateCreateGameRequest,
  validateJoinGameRequest,
  validateStartGameRequest,
  validateSubmitMoveRequest,
} from "./lib/multiplayer-schema";

if (getApps().length === 0) initializeApp();
const firestore = getFirestore();

/** @return {string} Authenticated caller UID. */
function requireUid(auth: {
  uid: string;
  token: {firebase: {sign_in_provider: string}};
} | undefined) {
  if (!auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in to access multiplayer.");
  }
  if (auth.token.firebase.sign_in_provider === "anonymous") {
    throw new HttpsError("permission-denied", "Sign up to access multiplayer.");
  }
  return auth.uid;
}

export const createMultiplayerSession = onCall({
  region: "us-central1",
  maxInstances: 20,
}, async (request) => {
  if (!validateCreateGameRequest(request.data)) {
    throw new HttpsError("invalid-argument", "Invalid game configuration.");
  }
  return createMultiplayerGame(
    firestore,
    requireUid(request.auth),
    request.data,
  );
});

export const joinMultiplayerSession = onCall({
  region: "us-central1",
  maxInstances: 20,
}, async (request) => {
  if (!validateJoinGameRequest(request.data)) {
    throw new HttpsError("invalid-argument", "Invalid join request.");
  }
  return joinMultiplayerGame(
    firestore,
    requireUid(request.auth),
    request.data,
  );
});

export const getMultiplayerSession = onCall({
  region: "us-central1",
  maxInstances: 20,
}, async (request) => {
  if (!validateStartGameRequest(request.data)) {
    throw new HttpsError("invalid-argument", "Invalid session request.");
  }
  return getMultiplayerGame(
    firestore,
    requireUid(request.auth),
    request.data,
  );
});

export const startMultiplayerSession = onCall({
  region: "us-central1",
  maxInstances: 20,
}, async (request) => {
  if (!validateStartGameRequest(request.data)) {
    throw new HttpsError("invalid-argument", "Invalid start request.");
  }
  return startMultiplayerGameCore(
    firestore,
    requireUid(request.auth),
    request.data,
  );
});

export const submitMultiplayerMove = onCall({
  region: "us-central1",
  maxInstances: 20,
}, async (request) => {
  if (!validateSubmitMoveRequest(request.data)) {
    throw new HttpsError("invalid-argument", "Invalid multiplayer action.");
  }
  return submitMultiplayerMoveCore(
    firestore,
    requireUid(request.auth),
    request.data,
  );
});

export {previewExplainHand} from "./preview-coach";

