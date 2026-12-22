import { afterAll, describe, expect, it } from "vitest";

import { updateLogbookTransaction } from "@/lib/captain/reports/logbook-transactions";
import { withUserDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";
import { createEphemeralCaptainTracker } from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("updateLogbookTransaction", () => {
  const tenants = createEphemeralCaptainTracker();

  afterAll(async () => {
    await tenants.cleanup();
  });

  it("updates name on ephemeral buy without re-serializing numerics with commas", async () => {
    const captain = await tenants.register("logbook-patch");
    const uid = captain.id;
    const accountId = await withUserDb(uid, async (db) => {
      const [account] = await db
        .insert(accounts)
        .values({
          userId: uid,
          name: "Vitest Broker",
          slug: `broker-${Date.now()}`,
          accountType: "bank_portfolio",
        })
        .returning({ id: accounts.id });
      return account.id;
    });

    const { createLogbookTransaction } = await import(
      "@/lib/captain/reports/logbook-transactions"
    );
    const created = await createLogbookTransaction(uid, {
      accountId,
      symbol: "DN3",
      name: "Old name",
      transactionType: "buy",
      transactionDate: "2026-01-15",
      quantity: 10,
      price: 1.88,
      amountEur: 18.8,
      currency: "EUR",
      fee: 0,
      tax: 0,
      exchange: null,
      notes: null,
      instrument: {
        assetClass: "eu_equity",
        pricingTicker: "XETR:DN3",
        verifyQuote: false,
      },
    });

    const updated = await updateLogbookTransaction(uid, created.id, {
      name: "Metaplanet",
    });
    expect(updated?.name).toBe("Metaplanet");
    expect(updated?.price).toBeCloseTo(1.88, 2);
  });

  it("locks historical FX on multi-currency edit when amount is native", async () => {
    const captain = await tenants.register("logbook-fx-lock");
    const uid = captain.id;
    const accountId = await withUserDb(uid, async (db) => {
      const [account] = await db
        .insert(accounts)
        .values({
          userId: uid,
          name: "Vitest USD Broker",
          slug: `broker-usd-${Date.now()}`,
          accountType: "bank_portfolio",
        })
        .returning({ id: accounts.id });
      return account.id;
    });

    const { createLogbookTransaction } = await import(
      "@/lib/captain/reports/logbook-transactions"
    );

    // amountEur field = native USD cash; explicit fx locks 0.92 → base 920 EUR.
    const created = await createLogbookTransaction(uid, {
      accountId,
      symbol: "AAPL",
      name: "Apple",
      transactionType: "buy",
      transactionDate: "2024-06-15",
      quantity: 10,
      price: 100,
      amountEur: 1000,
      currency: "USD",
      fxRate: 0.92,
      fee: 1,
      tax: 0,
      exchange: "NASDAQ",
      notes: null,
      instrument: {
        assetClass: "us_equity",
        pricingTicker: "AAPL",
        verifyQuote: false,
      },
      confirmDuplicate: true,
    });

    // Native amount is magnitude; amountEur is cash-flow signed (buy → outflow −).
    expect(created.amount).toBeCloseTo(1000, 2);
    expect(created.amountEur).toBeCloseTo(-920, 2);
    expect(created.fxRate).toBeCloseTo(0.92, 4);

    // Name-only edit must not re-apply FX or treat base as native.
    const updated = await updateLogbookTransaction(uid, created.id, {
      name: "Apple Inc.",
    });
    expect(updated?.name).toBe("Apple Inc.");
    expect(updated?.amount).toBeCloseTo(1000, 2);
    expect(updated?.amountEur).toBeCloseTo(-920, 2);
    expect(updated?.fxRate).toBeCloseTo(0.92, 4);

    // Native amount change keeps locked FX.
    const amountEdit = await updateLogbookTransaction(uid, created.id, {
      amountEur: 1100,
    });
    expect(amountEdit?.amount).toBeCloseTo(1100, 2);
    expect(amountEdit?.fxRate).toBeCloseTo(0.92, 4);
    expect(amountEdit?.amountEur).toBeCloseTo(-1012, 2);
  });
});
