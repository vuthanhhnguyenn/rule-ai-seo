import { describe, expect, it } from "vitest";
import { JobStatusSchema } from "./jobs.schema";

describe("JobStatusSchema", () => {
  it("parses a valid job status", () => {
    expect(
      JobStatusSchema.parse({
        id: "a",
        name: "demo",
        state: "active",
        progress: 40,
      }).progress,
    ).toBe(40);
  });

  it("rejects progress > 100", () => {
    expect(() =>
      JobStatusSchema.parse({
        id: "a",
        name: "demo",
        state: "active",
        progress: 101,
      }),
    ).toThrow();
  });
});
