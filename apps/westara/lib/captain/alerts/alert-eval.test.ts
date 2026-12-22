import { describe, expect, it } from "vitest";

import {
  evaluateAlertTrigger,
  isAlertInCooldown,
} from "@/lib/captain/alerts/alert-eval";

describe("evaluateAlertTrigger", () => {
  it("fires price_above when price exceeds threshold", () => {
    const r = evaluateAlertTrigger("price_above", 100, 105, null, null);
    expect(r.triggered).toBe(true);
    expect(r.observed).toBe(105);
  });

  it("fires score_below when score is under threshold", () => {
    const r = evaluateAlertTrigger("score_below", 40, null, 35, null);
    expect(r.triggered).toBe(true);
  });

  it("fires aum_change on absolute day move", () => {
    const r = evaluateAlertTrigger("aum_change", 2, null, null, -2.5);
    expect(r.triggered).toBe(true);
  });
});

describe("isAlertInCooldown", () => {
  it("returns true within cooldown window", () => {
    const last = new Date(Date.now() - 60_000);
    expect(isAlertInCooldown(last, 24 * 60 * 60 * 1000)).toBe(true);
  });

  it("returns false after cooldown window", () => {
    const last = new Date(Date.now() - 25 * 60 * 60 * 1000);
    expect(isAlertInCooldown(last, 24 * 60 * 60 * 1000)).toBe(false);
  });
});
