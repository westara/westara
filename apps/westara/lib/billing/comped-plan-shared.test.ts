import { describe, expect, it } from "vitest";

import {
  formatCompedUntilLabel,
  isCompedPlanActive,
} from "@/lib/billing/comped-plan-shared";

describe("isCompedPlanActive", () => {
  const now = new Date("2026-06-01T12:00:00.000Z");

  it("returns false for non-comped billing mode", () => {
    expect(isCompedPlanActive({ billingMode: "subscription", now })).toBe(
      false,
    );
  });

  it("returns true for comped without expiry", () => {
    expect(isCompedPlanActive({ billingMode: "comped", now })).toBe(true);
  });

  it("returns true when expiry is in the future", () => {
    expect(
      isCompedPlanActive({
        billingMode: "comped",
        compedUntil: "2099-01-01T00:00:00.000Z",
        now,
      }),
    ).toBe(true);
  });

  it("returns false when expiry has passed", () => {
    expect(
      isCompedPlanActive({
        billingMode: "comped",
        compedUntil: "2020-01-01T00:00:00.000Z",
        now,
      }),
    ).toBe(false);
  });

  it("treats invalid expiry as active comped", () => {
    expect(
      isCompedPlanActive({
        billingMode: "comped",
        compedUntil: "not-a-date",
        now,
      }),
    ).toBe(true);
  });
});

describe("formatCompedUntilLabel", () => {
  it("formats valid ISO dates with English month names by default", () => {
    const label = formatCompedUntilLabel("2026-12-31T00:00:00.000Z");
    expect(label).toMatch(/Dec/i);
    expect(label).not.toMatch(/Dez/i);
  });

  it("uses German numeric medium date when asked", () => {
    const label = formatCompedUntilLabel("2026-12-31T00:00:00.000Z", "de-DE");
    expect(label).toMatch(/31\.12\.2026|Dez/i);
  });

  it("returns null for invalid or missing dates", () => {
    expect(formatCompedUntilLabel("not-a-date")).toBeNull();
    expect(formatCompedUntilLabel(null)).toBeNull();
    expect(formatCompedUntilLabel(undefined)).toBeNull();
  });
});
