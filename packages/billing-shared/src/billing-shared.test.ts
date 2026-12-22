import { describe, expect, it } from "vitest";

import { parseDonationKind, parseSupporterTier } from "./billing-shared";

describe("parseSupporterTier", () => {
  it("accepts one_time and recurring only", () => {
    expect(parseSupporterTier("one_time")).toBe("one_time");
    expect(parseSupporterTier("recurring")).toBe("recurring");
    expect(parseSupporterTier("none")).toBe("none");
    expect(parseSupporterTier(null)).toBe("none");
  });
});

describe("parseDonationKind", () => {
  it("parses known kinds", () => {
    expect(parseDonationKind("one_time")).toBe("one_time");
    expect(parseDonationKind("recurring")).toBe("recurring");
    expect(parseDonationKind("monthly")).toBeNull();
  });
});
