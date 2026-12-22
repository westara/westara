import { describe, expect, it } from "vitest";

import {
  getSharedPlanCardContent,
  listSharedPlanCards,
} from "./plan-card-shared";

describe("getSharedPlanCardContent", () => {
  it("returns Solo as recommended with includes ladder (EN)", () => {
    const solo = getSharedPlanCardContent("en", "saas_pro");
    expect(solo?.label).toBe("Solo");
    expect(solo?.recommended).toBe(true);
    expect(solo?.badge).toMatch(/AI|bank/i);
    expect(solo?.includes.some((l) => /Everything in Free|Free/i.test(l))).toBe(
      true,
    );
    // Live bank sync is not live in prod yet (AIS sandbox): muted "Coming" row, not a ✓.
    expect(solo?.includes.some((l) => /Open Banking/i.test(l))).toBe(false);
    expect(solo?.comingSoon).toMatch(/Open Banking/);
    expect(solo?.comingLabel).toBe("Coming");
    expect(solo?.yearlySavingsLabel).toBeTruthy();
  });

  it("returns DE Free card with notIncluded", () => {
    const free = getSharedPlanCardContent("de", "saas_free");
    expect(free?.label).toBe("Kostenlos");
    expect(free?.notIncluded).toMatch(/Live-Bankabruf/);
    expect(free?.includes.some((l) => /Datei-Import|CSV/i.test(l))).toBe(true);
    expect(free?.brokerLine).toMatch(/eToro/);
    expect(free?.brokerLine).toMatch(/CSV/);
    expect(free?.brokerLine).not.toMatch(/IBKR/);
    expect(free?.recommended).toBe(false);
  });

  it("uses the locale catalog price on paid DE Solo without a VAT fragment", () => {
    const solo = getSharedPlanCardContent("de", "saas_pro");
    expect(solo?.priceFallback).toBe("12,99 €/Mon. · 99 €/Jahr");
    expect(solo?.priceFallback).not.toMatch(/MwSt/);
  });

  it("lists three SaaS cards in Free → Solo → Family order", () => {
    const cards = listSharedPlanCards("en");
    expect(cards.map((c) => c.planId)).toEqual([
      "saas_free",
      "saas_pro",
      "saas_family",
    ]);
  });
});
