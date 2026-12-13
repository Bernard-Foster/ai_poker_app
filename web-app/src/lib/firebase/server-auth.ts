const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ??
  "AIzaSyC_7FJWE7BN1APwSR7AgLzqV_oV0DqJCu8";

export async function hasValidFirebaseSession(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return false;

  const idToken = authorization.slice("Bearer ".length).trim();
  if (!idToken) return false;

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
      },
    );
    if (!response.ok) return false;
    const body = await response.json() as { users?: Array<{ localId?: string }> };
    return Boolean(body.users?.[0]?.localId);
  } catch {
    return false;
  }
}
