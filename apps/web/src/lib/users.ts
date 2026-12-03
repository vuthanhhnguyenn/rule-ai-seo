// AUTH_USERS="email:saltHex:hashHex,email2:saltHex:hashHex"
export function parseUsers(raw: string | undefined): Map<string, string> {
  const entries = (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length === 0) throw new Error("AUTH_USERS is empty");

  return new Map(
    entries.map((entry) => {
      const [email, salt, hash, extra] = entry.split(":");
      if (!email || !salt || !hash || extra !== undefined) {
        throw new Error("AUTH_USERS entries must look like email:saltHex:hashHex");
      }
      return [email.toLowerCase(), `${salt}:${hash}`];
    }),
  );
}
