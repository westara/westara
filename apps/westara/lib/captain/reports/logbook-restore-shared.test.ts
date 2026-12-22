import { describe, expect, it } from "vitest";

import { buildLogbookExportDocument } from "@/lib/captain/reports/logbook-export-shared";
import {
  assertLogbookRestoreWithinLimits,
  buildLogbookRestoreSoftKey,
  LOGBOOK_RESTORE_MAX_TRANSACTIONS,
  normalizeRestoreAccountType,
  parseLogbookRestoreSource,
  planLogbookRestore,
} from "@/lib/captain/reports/logbook-restore-shared";

describe("logbook-restore-shared", () => {
  it("parses versioned logbook export JSON", () => {
    const document = buildLogbookExportDocument({
      scope: "all",
      baseCurrency: "EUR",
      rows: [
        {
          id: "tx-1",
          transactionDate: "2024-06-15",
          transactionType: "buy",
          symbol: "AAPL",
          name: "Apple",
          accountName: "Brokerage",
          quantity: 10,
          price: 100,
          amount: 1000,
          amountEur: 920,
          fxRate: 0.92,
          fee: 1,
          tax: 0,
          currency: "USD",
          exchange: "NASDAQ",
          externalRef: "ORD-1",
          notes: null,
        },
      ],
    });

    const source = parseLogbookRestoreSource(document);
    expect(source?.kind).toBe("logbook_export");
    if (source?.kind !== "logbook_export") return;
    expect(source.document.transactions).toHaveLength(1);
    expect(source.document.transactions[0]?.amountEur).toBe(920);
  });

  it("parses full captain data export shape", () => {
    const source = parseLogbookRestoreSource({
      exportedAt: "2026-07-29T00:00:00.000Z",
      accounts: [
        { id: "a1", name: "Brokerage", accountType: "bank_portfolio" },
      ],
      transactions: [
        {
          id: "t1",
          accountId: "a1",
          symbol: "BTC",
          transactionType: "buy",
          transactionDate: "2025-01-01",
          quantity: "0.5",
          price: "40000",
          amount: "20000",
          amountEur: "20000",
          currency: "EUR",
          fxRate: "1",
        },
      ],
    });
    expect(source?.kind).toBe("captain_data_export");
    if (source?.kind !== "captain_data_export") return;
    expect(source.transactions[0]?.accountName).toBe("Brokerage");
    expect(source.transactions[0]?.symbol).toBe("BTC");
  });

  it("plans merge with missing accounts and duplicate skip", () => {
    const document = buildLogbookExportDocument({
      scope: "all",
      rows: [
        {
          id: "tx-1",
          transactionDate: "2024-01-01",
          transactionType: "buy",
          symbol: "AAPL",
          name: null,
          accountName: "New Depot",
          quantity: 1,
          price: 10,
          amount: 10,
          amountEur: 10,
          fxRate: 1,
          fee: 0,
          tax: 0,
          currency: "EUR",
          exchange: null,
          notes: null,
        },
        {
          id: "tx-2",
          transactionDate: "2024-01-02",
          transactionType: "buy",
          symbol: "MSFT",
          name: null,
          accountName: "Brokerage",
          quantity: 2,
          price: 20,
          amount: 40,
          amountEur: 40,
          fxRate: 1,
          fee: 0,
          tax: 0,
          currency: "EUR",
          exchange: null,
          notes: null,
        },
      ],
    });
    const source = parseLogbookRestoreSource(document);
    expect(source).not.toBeNull();
    if (!source) return;

    const dupKey = buildLogbookRestoreSoftKey({
      transactionDate: "2024-01-02",
      accountName: "Brokerage",
      symbol: "MSFT",
      transactionType: "buy",
      quantity: 2,
      price: 20,
    });

    const plan = planLogbookRestore({
      source,
      existingAccountNames: ["Brokerage"],
      existingSoftKeys: new Set([dupKey]),
    });

    expect(plan.accountsMissing).toEqual(["New Depot"]);
    expect(plan.missingAccountSeeds).toEqual([
      {
        name: "New Depot",
        accountType: null,
        nativeCurrency: "EUR",
      },
    ]);
    expect(plan.accountsExisting).toEqual(["Brokerage"]);
    expect(plan.importable).toBe(1);
    expect(plan.skipDuplicate).toBe(1);
    expect(plan.truncated).toBe(false);
  });

  it("preserves account type and currency from full export seeds", () => {
    const source = parseLogbookRestoreSource({
      exportedAt: "2026-07-29T00:00:00.000Z",
      accounts: [
        {
          id: "a1",
          name: "Kraken",
          accountType: "btc_exchange",
          baseCurrency: "USD",
        },
      ],
      transactions: [
        {
          accountId: "a1",
          symbol: "BTC",
          transactionType: "buy",
          transactionDate: "2025-01-01",
          quantity: 1,
          amount: 50000,
          amountEur: 46000,
          currency: "USD",
          fxRate: 0.92,
        },
      ],
    });
    expect(source).not.toBeNull();
    if (!source) return;
    const plan = planLogbookRestore({
      source,
      existingAccountNames: [],
      existingSoftKeys: new Set(),
    });
    expect(plan.missingAccountSeeds[0]).toMatchObject({
      name: "Kraken",
      accountType: "btc_exchange",
      nativeCurrency: "USD",
    });
  });

  it("rejects oversized restore payloads", () => {
    expect(() =>
      assertLogbookRestoreWithinLimits(LOGBOOK_RESTORE_MAX_TRANSACTIONS + 1),
    ).toThrow("RESTORE_TOO_LARGE");
    expect(() =>
      assertLogbookRestoreWithinLimits(LOGBOOK_RESTORE_MAX_TRANSACTIONS),
    ).not.toThrow();
  });

  it("normalizes account types for create", () => {
    expect(normalizeRestoreAccountType("btc_exchange")).toBe("btc_exchange");
    expect(normalizeRestoreAccountType("Bank Cash")).toBe("bank_cash");
    expect(normalizeRestoreAccountType("Brokerage")).toBe("bank_portfolio");
    expect(normalizeRestoreAccountType(null)).toBe("bank_portfolio");
  });
});
