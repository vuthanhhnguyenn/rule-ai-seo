import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password", () => {
  it("verifies correct and rejects wrong", async () => {
    const h = await hashPassword("matkhau");
    expect(await verifyPassword("matkhau", h)).toBe(true);
    expect(await verifyPassword("sai", h)).toBe(false);
    expect(await verifyPassword("matkhau", "hong")).toBe(false);
    expect(await verifyPassword("matkhau", "aa:bb")).toBe(false);
  });
});
