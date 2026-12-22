import { describe, expect, it } from "vitest";

import {
  accountIdFromHoldingKey,
  accountIdsFromHoldingKeys,
  openingBalanceBookCurrency,
  openingBalanceLedgerAmounts,
  pickCanonicalOpeningBalanceId,
  shouldPruneOpeningBalance,
} from "@/lib/captain/fleet/holdings-opening-balance-shared";

describe("accountIdFromHoldingKey", () => {
  it("parses uuid account ids", () => {
    expect(
      accountIdFromHoldingKey("a1b2c3d4-e5f6-7890-abcd-ef1234567890:AAPL"),
    ).toBe("a1b2c3d4-e5f6-7890-abcd-ef1234567890");
  });

  it("returns null for malformed keys", () => {
    expect(accountIdFromHoldingKey("nosplit")).toBeNull();
    expect(accountIdFromHoldingKey(":SYM")).toBeNull();
  });
});

describe("shouldPruneOpeningBalance", () => {
  const depot = "depot-1";
  const bank = "bank-1";
  const keys = new Set([`${depot}:AAPL`, `${depot}:MSFT`]);
  const accountsInImport = accountIdsFromHoldingKeys(keys);

  it("never prunes cash symbols even when account is in import", () => {
    expect(
      shouldPruneOpeningBalance({
        accountId: depot,
        symbol: "EUR",
        keys,
        accountsInImport,
        isCashSymbol: true,
      }),
    ).toBe(false);
  });

  it("never prunes accounts not in this holdings import", () => {
    expect(
      shouldPruneOpeningBalance({
        accountId: bank,
        symbol: "TSLA",
        keys,
        accountsInImport,
        isCashSymbol: false,
      }),
    ).toBe(false);
  });

  it("prunes stale equity openings on imported accounts", () => {
    expect(
      shouldPruneOpeningBalance({
        accountId: depot,
        symbol: "TSLA",
        keys,
        accountsInImport,
        isCashSymbol: false,
      }),
    ).toBe(true);
  });

  it("keeps openings still listed in holdings keys", () => {
    expect(
      shouldPruneOpeningBalance({
        accountId: depot,
        symbol: "AAPL",
        keys,
        accountsInImport,
        isCashSymbol: false,
      }),
    ).toBe(false);
  });
});

describe("pickCanonicalOpeningBalanceId", () => {
  const hash = "abc123";

  it("prefers preferred import hash", () => {
    expect(
      pickCanonicalOpeningBalanceId(
        [
          { id: "old", importHash: null, transactionDate: "2026-03-01" },
          { id: "hashed", importHash: hash, transactionDate: "2025-01-01" },
        ],
        hash,
      ),
    ).toBe("hashed");
  });

  it("falls back to newest date when no hash match", () => {
    expect(
      pickCanonicalOpeningBalanceId(
        [
          { id: "a", importHash: null, transactionDate: "2026-01-01" },
          { id: "b", importHash: null, transactionDate: "2026-03-15" },
        ],
        hash,
      ),
    ).toBe("b");
  });

  it("returns null for empty candidates", () => {
    expect(pickCanonicalOpeningBalanceId([], hash)).toBeNull();
  });
});

describe("openingBalanceBookCurrency", () => {
  it("uses ISO-3 cash symbols as book currency", () => {
    expect(openingBalanceBookCurrency("eur", true)).toBe("EUR");
    expect(openingBalanceBookCurrency("USD", true)).toBe("USD");
  });

  it("falls back to EUR for non-ISO cash labels and equities", () => {
    expect(openingBalanceBookCurrency("CASH", true)).toBe("EUR");
    expect(openingBalanceBookCurrency("AAPL", false)).toBe("EUR");
  });
});

describe("openingBalanceLedgerAmounts", () => {
  it("defaults to qty × price and fx 1", () => {
    expect(openingBalanceLedgerAmounts({ quantity: 1000, avgCost: 1 })).toEqual(
      { amountBaseAbs: 1000, fxRate: 1 },
    );
  });

  it("stores abs of EUR×FX when converting into a non-EUR profile base", () => {
    expect(
      openingBalanceLedgerAmounts({
        quantity: 1000,
        avgCost: 1,
        fxRate: 1.08,
        amountBase: 1080,
      }),
    ).toEqual({ amountBaseAbs: 1080, fxRate: 1.08 });
  });

  it("keeps overdraft magnitude in base units", () => {
    expect(
      openingBalanceLedgerAmounts({
        quantity: -500,
        avgCost: 1,
        fxRate: 1.08,
        amountBase: -540,
      }),
    ).toEqual({ amountBaseAbs: 540, fxRate: 1.08 });
  });
});
