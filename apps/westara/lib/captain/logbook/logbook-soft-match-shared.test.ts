import { describe, expect, it } from "vitest";

import {
  addEconomicMatchRow,
  consumeEconomicMatchKeys,
  createEconomicMatchIndex,
  economicMatchAmountCandidates,
  isNearDuplicateLogbookPair,
  logbookEconomicMatchKeysForRow,
  logbookSoftMatchKey,
  normalizeExternalRef,
} from "@/lib/captain/logbook/logbook-soft-match-shared";

describe("logbook-soft-match-shared", () => {
  it("builds stable soft-match keys", () => {
    const key = logbookSoftMatchKey({
      date: "2026-01-15",
      accountKey: "Brokerage",
      symbol: "aapl",
      type: "buy",
      qty: 10,
      price: 150,
    });
    expect(key).toBe("2026-01-15|brokerage|AAPL|buy|10|150");
    expect(
      logbookSoftMatchKey({
        date: "2026-01-15",
        accountKey: " brokerage ",
        symbol: "AAPL",
        type: "buy",
        qty: 10,
        price: 150,
      }),
    ).toBe(key);
  });

  it("detects near-duplicates with close prices", () => {
    expect(
      isNearDuplicateLogbookPair(
        {
          date: "2026-01-15",
          accountKey: "acc-1",
          symbol: "MSTR",
          type: "buy",
          qty: 1,
          price: 300.0,
        },
        {
          date: "2026-01-15",
          accountKey: "acc-1",
          symbol: "MSTR",
          type: "buy",
          qty: 1,
          price: 300.005,
        },
      ),
    ).toBe(true);
  });

  it("rejects different symbols or dates", () => {
    expect(
      isNearDuplicateLogbookPair(
        {
          date: "2026-01-15",
          accountKey: "acc-1",
          symbol: "AAPL",
          type: "buy",
          qty: 1,
          price: 100,
        },
        {
          date: "2026-01-16",
          accountKey: "acc-1",
          symbol: "AAPL",
          type: "buy",
          qty: 1,
          price: 100,
        },
      ),
    ).toBe(false);
  });

  it("normalizes external refs", () => {
    expect(normalizeExternalRef("  ABC-123 ")).toBe("abc-123");
    expect(normalizeExternalRef("")).toBeUndefined();
    expect(normalizeExternalRef(null)).toBeUndefined();
  });

  it("includes settlement and qty×price notional amount candidates", () => {
    expect(
      economicMatchAmountCandidates({
        amount: 10_050.5,
        qty: 5000,
        price: 2,
      }),
    ).toEqual([10_050.5, 10_000]);
  });

  it("builds economic keys across account aliases", () => {
    const keys = logbookEconomicMatchKeysForRow({
      date: "2025-11-11",
      accountKey: "Volksbank Depot",
      type: "buy",
      qty: 5000,
      amount: 10_050.5,
      currency: "EUR",
      price: 2,
      accountAliases: ["VR Port NB"],
    });
    expect(keys.some((k) => k.includes("volksbank depot"))).toBe(true);
    expect(keys.some((k) => k.includes("vr port nb"))).toBe(true);
    expect(keys.some((k) => k.endsWith("|10000.00|EUR"))).toBe(true);
  });

  it("consumes one slot for multiple keys on the same row", () => {
    const index = createEconomicMatchIndex();
    addEconomicMatchRow(index, ["k-settle", "k-notional"]);
    expect(consumeEconomicMatchKeys(index, ["k-settle"])).toBe(true);
    expect(consumeEconomicMatchKeys(index, ["k-notional"])).toBe(false);
  });
});
