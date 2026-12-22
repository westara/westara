import { describe, expect, it } from "vitest";

import {
  isCompedBillingMode,
  isCompedGrantablePlan,
  isCompedPlanActive,
} from "./comped-plan-shared";

describe("isCompedBillingMode", () => {
  it("is true only for billingMode=comped", () => {
    expect(isCompedBillingMode("comped")).toBe(true);
    expect(isCompedBillingMode("subscription")).toBe(false);
    expect(isCompedBillingMode(null)).toBe(false);
  });
});

describe("isCompedGrantablePlan", () => {
  it("allows Solo and Family only", () => {
    expect(isCompedGrantablePlan("saas_pro")).toBe(true);
    expect(isCompedGrantablePlan("saas_family")).toBe(true);
    expect(isCompedGrantablePlan("saas_free")).toBe(false);
    expect(isCompedGrantablePlan("sovereign_full")).toBe(false);
  });
});

describe("isCompedPlanActive", () => {
  const now = new Date("2026-07-01T12:00:00.000Z");

  it("is inactive without comped mode", () => {
    expect(isCompedPlanActive({ billingMode: "subscription", now })).toBe(
      false,
    );
  });

  it("is active with no until date", () => {
    expect(isCompedPlanActive({ billingMode: "comped", now })).toBe(true);
  });

  it("respects until boundary", () => {
    expect(
      isCompedPlanActive({
        billingMode: "comped",
        compedUntil: "2026-07-02T00:00:00.000Z",
        now,
      }),
    ).toBe(true);
    expect(
      isCompedPlanActive({
        billingMode: "comped",
        compedUntil: "2026-06-30T00:00:00.000Z",
        now,
      }),
    ).toBe(false);
  });
});
