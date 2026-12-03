import { describe, expect, it } from "vitest";
import { currentUserEmail, DEFAULT_USER_EMAIL, isAuthEnabled } from "./auth-config";

describe("auth config", () => {
  it("is enabled only for the exact value true", () => {
    expect(isAuthEnabled({})).toBe(false);
    expect(isAuthEnabled({ AUTH_ENABLED: "1" })).toBe(false);
    expect(isAuthEnabled({ AUTH_ENABLED: "true" })).toBe(true);
  });

  it("uses the default user when disabled", () => {
    expect(currentUserEmail(null, {})).toBe(DEFAULT_USER_EMAIL);
    expect(currentUserEmail(null, { DEFAULT_USER_EMAIL: "me@x.vn" })).toBe("me@x.vn");
  });

  it("uses only the session when enabled", () => {
    const env = { AUTH_ENABLED: "true", DEFAULT_USER_EMAIL: "me@x.vn" };
    expect(currentUserEmail(null, env)).toBeNull();
    expect(currentUserEmail({ email: "a@x.vn" }, env)).toBe("a@x.vn");
  });
});
