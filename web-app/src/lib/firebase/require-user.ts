import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { NextResponse } from "next/server";

type AuthenticatedUser = {
  uid: string;
  token: string;
};

const invalidTokenCodes = new Set([
  "auth/argument-error",
  "auth/invalid-argument",
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/invalid-id-token",
  "auth/user-disabled",
  "auth/user-not-found",
]);

export async function requireRegisteredUser(
  request: Request,
): Promise<AuthenticatedUser | NextResponse> {
  const match = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match) {
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Sign in to use this feature." },
      { status: 401 },
    );
  }
  try {
    const app = getApps().length ? getApp() : initializeApp({
      projectId: process.env.GCLOUD_PROJECT ??
        process.env.GOOGLE_CLOUD_PROJECT ??
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ??
        "poker-app-7584b",
    });
    const decoded = await getAuth(app).verifyIdToken(match[1], true);
    if (decoded.firebase.sign_in_provider === "anonymous") {
      return NextResponse.json(
        { error: "SIGN_UP_REQUIRED", message: "Sign up to use this feature." },
        { status: 403 },
      );
    }
    return { uid: decoded.uid, token: match[1] };
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ?
      error.code : undefined;
    if (typeof code === "string" && invalidTokenCodes.has(code)) {
      return NextResponse.json(
        { error: "UNAUTHENTICATED", message: "Your session has expired. Sign in again." },
        { status: 401 },
      );
    }
    console.error("Firebase token verification failed:", code ?? "unknown error");
    return NextResponse.json(
      { error: "AUTH_UNAVAILABLE", message: "Unable to verify your session. Try again." },
      { status: 503 },
    );
  }
}
