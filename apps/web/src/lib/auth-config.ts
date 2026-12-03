// Login is built but off by default; AUTH_ENABLED=true turns it on.
export const DEFAULT_USER_EMAIL = "local@seo-tool";

type EnvSource = Record<string, string | undefined>;

export function isAuthEnabled(env: EnvSource): boolean {
  return env.AUTH_ENABLED === "true";
}

export function currentUserEmail(session: { email: string } | null, env: EnvSource): string | null {
  if (!isAuthEnabled(env)) return env.DEFAULT_USER_EMAIL || DEFAULT_USER_EMAIL;
  return session?.email ?? null;
}
