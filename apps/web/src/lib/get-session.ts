import { cookies } from "next/headers";
import { isAuthEnabled } from "./auth-config";
import { SESSION_COOKIE, verifySession } from "./session";

export async function getSession(): Promise<{ email: string } | null> {
  if (!isAuthEnabled(process.env)) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token, process.env.AUTH_SECRET ?? "");
}
