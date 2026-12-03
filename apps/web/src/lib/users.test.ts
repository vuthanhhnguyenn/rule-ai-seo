import { describe, expect, it } from "vitest";
import { parseUsers } from "./users";

describe("parseUsers", () => {
  it("parses and lowercases", () =>
    expect(parseUsers("A@X.vn:aa:bb, b@x.vn:cc:dd").get("a@x.vn")).toBe("aa:bb"));

  it("throws naming AUTH_USERS when empty or malformed", () => {
    expect(() => parseUsers(undefined)).toThrow(/AUTH_USERS/);
    expect(() => parseUsers("  ")).toThrow(/AUTH_USERS/);
    expect(() => parseUsers("a@x.vn:onlyone")).toThrow(/AUTH_USERS/);
  });
});
