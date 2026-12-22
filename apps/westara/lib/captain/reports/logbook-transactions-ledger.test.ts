import { afterAll, describe, expect, it } from "vitest";

import { createLogbookTransaction } from "@/lib/captain/reports/logbook-transactions";
import {
  createBankCashAccount,
  createBtcWalletAccount,
  createEphemeralCaptainTracker,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("createLogbookTransaction ledger accounts", () => {
  const testRunId = `ledger-${Date.now()}`;
  const tenants = createEphemeralCaptainTracker();

  afterAll(async () => {
    await tenants.cleanup();
  });

  it("creates BTC wallet opening balance without instrument payload", async () => {
    const captain = await tenants.register("ledger-btc");
    const accountId = await createBtcWalletAccount(
      captain.id,
      `btc-${testRunId}`,
    );

    const row = await createLogbookTransaction(captain.id, {
      accountId,
      symbol: "ETH",
      name: null,
      transactionType: "opening_balance",
      transactionDate: "2026-07-06",
      quantity: 0.25,
      price: null,
      amountEur: 1000,
      currency: "BTC",
      fee: 0,
      tax: 0,
      exchange: null,
      notes: "vitest btc wallet opening balance",
    });

    expect(row.symbol).toBe("BTC");
    expect(row.currency).toBe("EUR");
    expect(row.quantity).toBe(0.25);
    expect(row.transactionType).toBe("opening_balance");
    // Kurs derived as portfolio-base total ÷ BTC qty (never leave null on ledger).
    expect(row.price).toBeCloseTo(1000 / 0.25, 5);
  });

  it("creates multi-fiat cash with native qty, base amount, and FX rate", async () => {
    const captain = await tenants.register("ledger-usd-cash");
    const accountId = await createBankCashAccount(
      captain.id,
      `cash-usd-${testRunId}`,
      { nativeCurrency: "USD" },
    );

    const row = await createLogbookTransaction(captain.id, {
      accountId,
      symbol: "USD",
      name: null,
      transactionType: "opening_balance",
      transactionDate: "2026-07-06",
      quantity: 150,
      price: null,
      // Portfolio-base total (EUR); quantity is USD.
      amountEur: 130.02,
      currency: "USD",
      fee: 0,
      tax: 0,
      exchange: null,
      notes: "vitest multi-fiat cash opening",
    });

    expect(row.symbol).toBe("USD");
    expect(row.currency).toBe("USD");
    expect(row.quantity).toBe(150);
    expect(row.amountEur).toBeCloseTo(130.02, 2);
    // amount (native) stays USD; price ≈ EUR per 1 USD.
    expect(row.price).toBeCloseTo(130.02 / 150, 5);
  });
});
