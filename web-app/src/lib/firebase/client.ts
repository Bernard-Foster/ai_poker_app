import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";

export const useFirebaseEmulators =
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ??
    "AIzaSyC_7FJWE7BN1APwSR7AgLzqV_oV0DqJCu8",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ??
    "poker-app-7584b.firebaseapp.com",
  projectId: useFirebaseEmulators
    ? "demo-riverlab-multiplayer"
    : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "poker-app-7584b",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ??
    "poker-app-7584b.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ??
    "889115958719",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ??
    "1:889115958719:web:d17e64cb85a7d805d6550a",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ??
    "G-RMLT142NX7",
};

export const firebaseApp = getApps().length > 0
  ? getApp()
  : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);

if (useFirebaseEmulators) {
  connectAuthEmulator(firebaseAuth, "http://127.0.0.1:9099", {
    disableWarnings: true,
  });
}
