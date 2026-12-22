import { describe, expect, it } from "vitest";

import { BTC_CURRENCY_BADGE_CLASS } from "./currency-badge";

describe("BTC currency badge", () => {
  it("uses the shared BTC colour token instead of a hard-coded orange", () => {
    expect(BTC_CURRENCY_BADGE_CLASS).toContain("var(--captain-btc)");
    expect(BTC_CURRENCY_BADGE_CLASS).toContain("var(--captain-btc-text)");
    expect(BTC_CURRENCY_BADGE_CLASS).not.toMatch(/orange-/);
  });
});
