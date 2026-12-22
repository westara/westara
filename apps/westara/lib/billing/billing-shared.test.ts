import { describe, expect, it } from "vitest";

import {
  parseDonationKind,
  parseSupporterTier,
} from "@/lib/billing/billing-shared";

describe("parseSupporterTier", () => {
  it("accepts known tiers", () => {
    expect(parseSupporterTier("one_time")).toBe("one_time");
    expect(parseSupporterTier("recurring")).toBe("recurring");
  });

  it("defaults unknown values to none", () => {
    expect(parseSupporterTier("monthly")).toBe("none");
    expect(parseSupporterTier(null)).toBe("none");
  });
});

describe("parseDonationKind", () => {
  it("accepts checkout kinds", () => {
    expect(parseDonationKind("one_time")).toBe("one_time");
    expect(parseDonationKind("recurring")).toBe("recurring");
  });

  it("rejects invalid kinds", () => {
    expect(parseDonationKind("subscription")).toBeNull();
  });
});
