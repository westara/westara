/**
 * S0 shared-price poisoning: plausibility guard for writes into the shared
 * price_cache / price_history rows (no user column, every household reads them).
 */
import { describe, expect, it } from "vitest";

import {
  decideSharedPriceWrite,
  isJumpConfirmedBySource,
  isValidSharedPrice,
  SHARED_PRICE_CONFIRM_TOLERANCE_RATIO,
  SHARED_PRICE_MAX_JUMP_RATIO,
  SHARED_PRICE_REFERENCE_MAX_AGE_MS,
  SHARED_PRICE_TRUSTED_SINCE_MS,
  sharedDayChangePct,
  trustedSharedReferencePrice,
} from "@/lib/captain/pricing/shared-price-guard-shared";

// After the S0 fix deploy (SHARED_PRICE_TRUSTED_SINCE_MS), so post-fix rows
// within 72 h are real references.
const NOW = Date.parse("2026-10-05T12:00:00Z");
const HOUR = 60 * 60 * 1000;
const ETH_TAG = "coingecko:ethereum";

function ethRow(price: number, ageMs = HOUR, source = ETH_TAG) {
  return { price: String(price), source, fetchedAt: new Date(NOW - ageMs) };
}

describe("documented thresholds", () => {
  it("3× jump band, 1.5× vendor confirmation, 72 h reference age", () => {
    expect(SHARED_PRICE_MAX_JUMP_RATIO).toBe(3);
    expect(SHARED_PRICE_CONFIRM_TOLERANCE_RATIO).toBe(1.5);
    expect(SHARED_PRICE_REFERENCE_MAX_AGE_MS).toBe(72 * HOUR);
  });
});

describe("a missing price is never written as 0", () => {
  it.each([
    0,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    null,
    undefined,
    "0",
    "abc",
  ])("rejects %s as invalid", (value) => {
    const d = decideSharedPriceWrite({ nextPrice: value, nowMs: NOW });
    expect(d).toEqual({
      action: "reject",
      reason: "invalid",
      previousPrice: null,
    });
  });

  it("isValidSharedPrice only accepts finite positive numbers", () => {
    expect(isValidSharedPrice(1e-8)).toBe(true);
    expect(isValidSharedPrice(0)).toBe(false);
    expect(isValidSharedPrice("5")).toBe(false);
  });
});

describe("implausible jump against the last good value", () => {
  it("rejects a bogus jump (Bitcoin's price written into the ETH row)", () => {
    const d = decideSharedPriceWrite({
      nextPrice: 60_500,
      changePct: 1.2,
      existing: ethRow(2_480),
      expectedSource: ETH_TAG,
      nowMs: NOW,
    });
    expect(d).toEqual({
      action: "reject",
      reason: "implausible_jump",
      previousPrice: 2_480,
    });
  });

  it("rejects a bogus drop (a dust coin's price written into the BTC row)", () => {
    const d = decideSharedPriceWrite({
      nextPrice: 0.000012,
      changePct: 0,
      existing: { ...ethRow(60_500), source: "coingecko:bitcoin" },
      expectedSource: "coingecko:bitcoin",
      nowMs: NOW,
    });
    expect(d.action).toBe("reject");
  });

  it("accepts normal moves inside the 3× band", () => {
    for (const next of [2_480 * 0.4, 2_480, 2_480 * 2.9]) {
      expect(
        decideSharedPriceWrite({
          nextPrice: next,
          existing: ethRow(2_480),
          expectedSource: ETH_TAG,
          nowMs: NOW,
        }).action,
      ).toBe("write");
    }
  });

  it("accepts an out-of-band move the vendor's own 24 h change confirms", () => {
    // Real crash: −75 % in 24 h, the vendor reports −75 %.
    const d = decideSharedPriceWrite({
      nextPrice: 620,
      changePct: -75,
      existing: ethRow(2_480),
      expectedSource: ETH_TAG,
      nowMs: NOW,
    });
    expect(d).toEqual({
      action: "write",
      previousPrice: 2_480,
      confirmed: true,
    });
    expect(
      isJumpConfirmedBySource({
        nextPrice: 620,
        previousPrice: 2_480,
        changePct: 3,
      }),
    ).toBe(false);
  });
});

describe("only a trusted row is a reference (so a poisoned row can be replaced)", () => {
  it("an untagged / other-id coin row is no reference", () => {
    expect(
      trustedSharedReferencePrice(ethRow(60_500, HOUR, "coingecko"), {
        expectedSource: ETH_TAG,
        nowMs: NOW,
      }),
    ).toBeNull();
    expect(
      decideSharedPriceWrite({
        nextPrice: 2_480,
        existing: ethRow(60_500, HOUR, "coingecko:bitcoin"),
        expectedSource: ETH_TAG,
        nowMs: NOW,
      }),
    ).toEqual({ action: "write", previousPrice: null, confirmed: false });
  });

  it("legacy yfinance and e2e stub rows are no reference", () => {
    expect(
      trustedSharedReferencePrice(
        { price: "3300", source: "yfinance", fetchedAt: new Date(NOW) },
        { nowMs: NOW },
      ),
    ).toBeNull();
    expect(
      trustedSharedReferencePrice(
        { price: "100", source: "e2e_stub", fetchedAt: new Date(NOW) },
        { nowMs: NOW },
      ),
    ).toBeNull();
  });

  it("a reference older than 72 h ages out (a held-back real move then lands)", () => {
    const old = ethRow(2_480, 73 * HOUR);
    expect(
      trustedSharedReferencePrice(old, {
        expectedSource: ETH_TAG,
        nowMs: NOW,
      }),
    ).toBeNull();
    expect(
      decideSharedPriceWrite({
        nextPrice: 9_000,
        existing: old,
        expectedSource: ETH_TAG,
        nowMs: NOW,
      }).action,
    ).toBe("write");
  });
});

describe("F1: rows written before the S0 fix deploy are never a reference", () => {
  const CUTOFF = SHARED_PRICE_TRUSTED_SINCE_MS;
  // AAPL book row poisoned with Tesla's price before the fix (> 3× off).
  const poisoned = {
    price: "390",
    source: "yfinance_fx",
    fetchedAt: new Date(CUTOFF - 60_000),
  };

  it("pins the cutoff to 19:05:00Z (2f2303c5 READY 18:59:09Z + margin)", () => {
    expect(new Date(CUTOFF).toISOString()).toBe("2026-10-02T19:05:00.000Z");
    // A row written between READY and the cutoff is not trusted (F-NEW-3).
    expect(
      trustedSharedReferencePrice(
        {
          price: "205",
          source: "yfinance_fx",
          fetchedAt: new Date(Date.parse("2026-10-02T19:00:00Z")),
        },
        { nowMs: CUTOFF + 60_000 },
      ),
    ).toBeNull();
  });

  it("a poisoned pre-cutoff row + the correct quote → the quote is written", () => {
    const nowMs = CUTOFF + 15 * 60_000;
    expect(trustedSharedReferencePrice(poisoned, { nowMs })).toBeNull();
    expect(
      decideSharedPriceWrite({ nextPrice: 100, existing: poisoned, nowMs }),
    ).toEqual({ action: "write", previousPrice: null, confirmed: false });
  });

  it("the same row written after the cutoff stays a reference (bogus drop rejected)", () => {
    const after = { ...poisoned, fetchedAt: new Date(CUTOFF + 60_000) };
    const nowMs = CUTOFF + 15 * 60_000;
    expect(
      decideSharedPriceWrite({ nextPrice: 100, existing: after, nowMs }),
    ).toMatchObject({ action: "reject", reason: "implausible_jump" });
  });
});

describe("F7: no timestamp → no reference; only numbers / numeric strings", () => {
  it("a row without fetchedAt is no reference (it would never expire)", () => {
    expect(
      trustedSharedReferencePrice(
        { price: "2480", source: ETH_TAG },
        { expectedSource: ETH_TAG, nowMs: NOW },
      ),
    ).toBeNull();
    expect(
      trustedSharedReferencePrice(
        { price: "2480", source: ETH_TAG, fetchedAt: null },
        { expectedSource: ETH_TAG, nowMs: NOW },
      ),
    ).toBeNull();
  });

  it("`true` is not a price (no Number(true) = 1)", () => {
    expect(
      trustedSharedReferencePrice(
        { price: true, source: ETH_TAG, fetchedAt: new Date(NOW - HOUR) },
        { expectedSource: ETH_TAG, nowMs: NOW },
      ),
    ).toBeNull();
    expect(decideSharedPriceWrite({ nextPrice: true, nowMs: NOW })).toEqual({
      action: "reject",
      reason: "invalid",
      previousPrice: null,
    });
  });
});

describe("F-NEW-2: day change % only from a post-cutoff row < 30 min old", () => {
  const CUTOFF = SHARED_PRICE_TRUSTED_SINCE_MS;
  const MIN = 60_000;

  it("fresh post-cutoff row → its change_pct", () => {
    expect(
      sharedDayChangePct(
        { changePct: "1.2500", fetchedAt: new Date(NOW - 5 * MIN) },
        NOW,
      ),
    ).toBe(1.25);
  });

  it("pre-cutoff row → null (no data), even if just past the cutoff in age", () => {
    expect(
      sharedDayChangePct(
        { changePct: "-42.0000", fetchedAt: new Date(CUTOFF - MIN) },
        CUTOFF + MIN,
      ),
    ).toBeNull();
  });

  it("stale (>= 30 min) or untimestamped row → null", () => {
    expect(
      sharedDayChangePct(
        { changePct: "2.0000", fetchedAt: new Date(NOW - 30 * MIN) },
        NOW,
      ),
    ).toBeNull();
    expect(
      sharedDayChangePct({ changePct: "2.0000", fetchedAt: null }, NOW),
    ).toBeNull();
  });

  it("missing change_pct stays null", () => {
    expect(
      sharedDayChangePct({ changePct: null, fetchedAt: new Date(NOW) }, NOW),
    ).toBeNull();
  });
});
