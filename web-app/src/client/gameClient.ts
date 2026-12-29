import {connectFunctionsEmulator, getFunctions, httpsCallable} from "firebase/functions";
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import {getFirestore} from "firebase/firestore";
import {firebaseApp, useFirebaseEmulators} from "@/lib/firebase/client";
import type {
  CreateGameRequest,
  JoinGameRequest,
  MultiplayerActionRecord,
  MultiplayerPrivatePlayer,
  MultiplayerPublicGame,
  StartGameRequest,
  SubmitMoveRequest,
} from "@/types/multiplayer";

const functions = getFunctions(firebaseApp, "us-central1");
const firestore = getFirestore(firebaseApp);

if (useFirebaseEmulators) {
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  connectFirestoreEmulator(firestore, "127.0.0.1", 8080);
}

export async function createMultiplayerSession(request: CreateGameRequest) {
  const callable = httpsCallable<CreateGameRequest, MultiplayerPublicGame>(
    functions,
    "createMultiplayerSession",
  );
  const result = await callable(request);
  return result.data;
}

export async function joinMultiplayerSession(request: JoinGameRequest) {
  const callable = httpsCallable<JoinGameRequest, MultiplayerPublicGame>(
    functions,
    "joinMultiplayerSession",
  );
  const result = await callable(request);
  return result.data;
}

export async function getMultiplayerSession(request: StartGameRequest) {
  const callable = httpsCallable<StartGameRequest, MultiplayerPublicGame>(
    functions,
    "getMultiplayerSession",
  );
  const result = await callable(request);
  return result.data;
}

export async function startMultiplayerSession(request: StartGameRequest) {
  const callable = httpsCallable<StartGameRequest, MultiplayerPublicGame>(
    functions,
    "startMultiplayerSession",
  );
  const result = await callable(request);
  return result.data;
}

export async function submitMultiplayerMove(request: SubmitMoveRequest) {
  const callable = httpsCallable<SubmitMoveRequest, MultiplayerPublicGame>(
    functions,
    "submitMultiplayerMove",
  );
  const result = await callable(request);
  return result.data;
}

export function subscribeMultiplayerGame(
  gameId: string,
  listener: (game: MultiplayerPublicGame) => void,
  onError?: (error: Error) => void,
) {
  return onSnapshot(doc(firestore, "games", gameId), (snapshot) => {
    if (snapshot.exists()) {
      listener(snapshot.data() as MultiplayerPublicGame);
    }
  }, onError);
}

export async function getMultiplayerActions(
  gameId: string,
  handNumber: number,
) {
  const snapshot = await getDocs(query(
    collection(firestore, "games", gameId, "actions"),
    orderBy("sequence", "asc"),
  ));
  return snapshot.docs
    .map((action) => action.data() as MultiplayerActionRecord)
    .filter((action) => action.handNumber === handNumber);
}

export function subscribeMultiplayerCards(
  gameId: string,
  uid: string,
  listener: (player: MultiplayerPrivatePlayer) => void,
  onError?: (error: Error) => void,
) {
  return onSnapshot(
    doc(firestore, "games", gameId, "privatePlayers", uid),
    (snapshot) => {
      if (snapshot.exists()) {
        listener(snapshot.data() as MultiplayerPrivatePlayer);
      }
    },
    onError,
  );
}
