import { describe, expect, it } from "vitest";

import { timestampToMs } from "./database-health-shared";

describe("timestampToMs", () => {
  it("accepts Date", () => {
    const d = new Date("2026-08-11T12:00:00.000Z");
    expect(timestampToMs(d)).toBe(d.getTime());
  });

  it("accepts ISO strings", () => {
    expect(timestampToMs("2026-08-11T12:00:00.000Z")).toBe(
      Date.parse("2026-08-11T12:00:00.000Z"),
    );
  });

  it("returns null for invalid", () => {
    expect(timestampToMs(null)).toBeNull();
    expect(timestampToMs(undefined)).toBeNull();
    expect(timestampToMs("not-a-date")).toBeNull();
    expect(timestampToMs(new Date(Number.NaN))).toBeNull();
  });
});
