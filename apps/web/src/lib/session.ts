// Web Crypto only, so the same code works in proxy.ts and route handlers.
export const SESSION_COOKIE = "seo_session";
export const SESSION_TTL_SECONDS = 604800;

const encoder = new TextEncoder();

function importKey(secret: string): Promise<CryptoKey> {
  if (secret.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function signSession(email: string, secret: string, now = Date.now()): Promise<string> {
  const key = await importKey(secret);
  const payload = Buffer.from(JSON.stringify({ email, exp: now + SESSION_TTL_SECONDS * 1000 })).toString("base64url");
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${Buffer.from(signature).toString("base64url")}`;
}

export async function verifySession(
  token: string | undefined,
  secret: string,
  now = Date.now(),
): Promise<{ email: string } | null> {
  const key = await importKey(secret);
  const [payload, signature, extra] = (token ?? "").split(".");
  if (!payload || !signature || extra !== undefined) return null;

  const valid = await crypto.subtle.verify("HMAC", key, Buffer.from(signature, "base64url"), encoder.encode(payload));
  if (!valid) return null;

  // The signature matched, so the payload is one we produced.
  const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as { email: string; exp: number };
  return data.exp > now ? { email: data.email } : null;
}
