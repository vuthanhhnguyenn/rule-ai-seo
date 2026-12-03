import { describe, expect, it } from "vitest";
import { effective, isEdited } from "./editable";

const base = { ai: "AI", edited: null, editedBy: null, editedAt: null };

describe("Editable", () => {
  it("effective returns ai when not edited", () => expect(effective(base)).toBe("AI"));

  it("effective returns edited when edited", () =>
    expect(
      effective({
        ...base,
        edited: "Me",
        editedBy: "a@x.vn",
        editedAt: "2026-12-03T00:00:00Z",
      }),
    ).toBe("Me"));

  it("isEdited is false for edited=null", () => expect(isEdited(base)).toBe(false));
});
