import { describe, expect, it } from "vitest";

import {
  isSupportAmountCents,
  supportCheckoutProductName,
  supportEurosToCents,
} from "./support-amount-shared";

describe("support amounts", () => {
  it("accepts suggested gifts and the published floor and ceiling", () => {
    expect(isSupportAmountCents("one_time", 500)).toBe(true);
    expect(isSupportAmountCents("one_time", 2_500)).toBe(true);
    expect(isSupportAmountCents("one_time", 50_000)).toBe(true);
    expect(isSupportAmountCents("recurring", 300)).toBe(true);
    expect(isSupportAmountCents("recurring", 500)).toBe(true);
    expect(isSupportAmountCents("recurring", 10_000)).toBe(true);
  });

  it("rejects a gift the supporter did not stay inside the range for", () => {
    expect(isSupportAmountCents("one_time", 499)).toBe(false);
    expect(isSupportAmountCents("one_time", 50_001)).toBe(false);
    expect(isSupportAmountCents("recurring", 299)).toBe(false);
    expect(isSupportAmountCents("recurring", 10_001)).toBe(false);
    expect(isSupportAmountCents("one_time", 25.5)).toBe(false);
  });

  it("converts whole euros and cents, and rejects a third decimal", () => {
    expect(supportEurosToCents(25)).toBe(2_500);
    expect(supportEurosToCents(10.5)).toBe(1_050);
    expect(supportEurosToCents(10.555)).toBeNull();
    expect(supportEurosToCents(Number.NaN)).toBeNull();
  });

  it("names the Stripe line in German when the captain's locale is German", () => {
    expect(supportCheckoutProductName("one_time", "de")).toBe(
      "Westara Unterstützung",
    );
    expect(supportCheckoutProductName("recurring", "de-DE")).toBe(
      "Westara monatliche Unterstützung",
    );
    expect(supportCheckoutProductName("one_time", "en")).toBe(
      "Westara support",
    );
  });
});
