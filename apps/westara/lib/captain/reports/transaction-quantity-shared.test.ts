import { describe, expect, it } from "vitest";

import { normalizeTransactionQuantity } from "@/lib/captain/reports/transaction-quantity-shared";

describe("normalizeTransactionQuantity", () => {
  it("stores sell quantities as negative", () => {
    expect(normalizeTransactionQuantity("sell", 10)).toBe(-10);
    expect(normalizeTransactionQuantity("sell", -10)).toBe(-10);
  });

  it("stores non-sell quantities as positive", () => {
    expect(normalizeTransactionQuantity("buy", 10)).toBe(10);
    expect(normalizeTransactionQuantity("buy", -10)).toBe(10);
    expect(normalizeTransactionQuantity("transfer_out", 5)).toBe(5);
    expect(normalizeTransactionQuantity("dividend", 0)).toBe(0);
    expect(normalizeTransactionQuantity("opening_balance", -40)).toBe(40);
  });

  it("keeps a signed cash opening balance", () => {
    expect(
      normalizeTransactionQuantity("opening_balance", -420.5, {
        keepOpeningSign: true,
      }),
    ).toBe(-420.5);
    expect(
      normalizeTransactionQuantity("opening_balance", 420.5, {
        keepOpeningSign: true,
      }),
    ).toBe(420.5);
  });
});
