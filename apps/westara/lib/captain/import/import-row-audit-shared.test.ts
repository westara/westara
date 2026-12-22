import { describe, expect, it } from "vitest";
import type { ParsedWorkbook } from "@/lib/captain/core/types";
import { buildSheetMap } from "@/lib/captain/import/import-preview-shared";
import {
  auditHoldingRow,
  auditTransactionRow,
  buildRowManifest,
  excludeNonImportableRows,
} from "@/lib/captain/import/import-row-audit-shared";

describe("import row audit", () => {
  it("stamps WKN/ISIN onto row-review columns when only Symbol holds the id", () => {
    const parsed = {
      sheetNames: ["Transactions"],
      accounts: [
        {
          name: "Depot",
          slug: "depot",
          accountType: "bank_portfolio" as const,
          nativeCurrency: "EUR",
          sortOrder: 1,
        },
      ],
      holdings: [],
      transactions: [
        {
          accountName: "Depot",
          // Bank put ISIN only in Symbol — dedicated fields empty.
          symbol: "DE0007164600",
          name: "SAP SE",
          transactionType: "buy" as const,
          quantity: 10,
          price: 100,
          amount: 1000,
          fee: 0,
          tax: 0,
          currency: "EUR",
          fxRate: 1,
          amountEur: 1000,
          transactionDate: "2024-01-15",
          importHash: "isin-only-symbol",
          row: 2,
        },
        {
          accountName: "Depot",
          symbol: "722713",
          wkn: "722713",
          name: "Strategy",
          transactionType: "buy" as const,
          quantity: 5,
          price: 200,
          amount: 1000,
          fee: 0,
          tax: 0,
          currency: "EUR",
          fxRate: 1,
          amountEur: 1000,
          transactionDate: "2024-02-01",
          importHash: "wkn-symbol",
          row: 3,
        },
      ],
      closedPositions: [],
      dividends: [],
      budgetEntries: [],
      aumSnapshots: [],
      momentumSignals: [],
      warnings: [],
      errors: [],
    } satisfies ParsedWorkbook;

    const sheets = buildSheetMap(["Transactions"], {
      accounts: 1,
      holdings: 0,
      transactions: 2,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const entries = buildRowManifest(parsed, sheets);

    const isinRow = entries.find(
      (e) => e.sheet === "transactions" && e.row === 2,
    );
    expect(isinRow?.isin).toBe("DE0007164600");
    expect(isinRow?.identityKey).toBe("isin:DE0007164600");
    expect(isinRow?.ticker).toBe("DE0007164600");

    const wknRow = entries.find(
      (e) => e.sheet === "transactions" && e.row === 3,
    );
    expect(wknRow?.wkn).toBe("722713");
    expect(wknRow?.identityKey).toBe("isin:US5949724083");
  });

  it("accepts volksbank sell with steuern against net abrechnungsbetrag", () => {
    const flags = auditTransactionRow(
      {
        accountName: "Volksbank Depot",
        symbol: "851921",
        transactionType: "sell",
        quantity: 200,
        price: 39.56,
        amount: -6979.12,
        fee: 44.43,
        tax: 888.45,
        currency: "EUR",
        fxRate: 1,
        amountEur: -6979.12,
        transactionDate: "2026-02-04",
        importHash: "volksbank-taxed-sell",
        row: 6,
      },
      new Set(["Volksbank Depot"]),
    );
    expect(flags.some((f) => f.code.startsWith("suspicious"))).toBe(false);
  });

  it("accepts volksbank dividend with steuern on net payout", () => {
    const flags = auditTransactionRow(
      {
        accountName: "Volksbank Depot",
        symbol: "851921",
        transactionType: "dividend",
        quantity: 400,
        price: undefined,
        amount: 65.46,
        fee: 0,
        tax: 22.46,
        currency: "EUR",
        fxRate: 1,
        amountEur: 65.46,
        transactionDate: "2026-04-15",
        importHash: "volksbank-dividend",
        row: 4,
      },
      new Set(["Volksbank Depot"]),
    );
    expect(flags.some((f) => f.code === "suspicious_tax_exceeds_amount")).toBe(
      false,
    );
  });

  it("flags amount mismatch on sell transactions with positive inflow amount", () => {
    const flags = auditTransactionRow(
      {
        accountName: "Brokerage",
        symbol: "AAPL",
        transactionType: "sell",
        quantity: 10,
        price: 100,
        amount: 500,
        fee: 0,
        tax: 0,
        currency: "EUR",
        fxRate: 1,
        amountEur: 500,
        transactionDate: "2026-01-01",
        importHash: "x",
        row: 5,
      },
      new Set(["Brokerage"]),
    );
    expect(flags.some((f) => f.code === "suspicious_amount_mismatch")).toBe(
      true,
    );
  });

  it("flags amount mismatch on transactions", () => {
    const flags = auditTransactionRow(
      {
        accountName: "Brokerage",
        symbol: "AAPL",
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amount: 500,
        fee: 0,
        tax: 0,
        currency: "EUR",
        fxRate: 1,
        amountEur: 500,
        transactionDate: "2026-01-01",
        importHash: "x",
        row: 5,
      },
      new Set(["Brokerage"]),
    );
    expect(flags.some((f) => f.code === "suspicious_amount_mismatch")).toBe(
      true,
    );
  });

  it("excludes suspicious rows from parsed workbook", () => {
    const tx = {
      accountName: "Brokerage",
      symbol: "AAPL",
      transactionType: "buy" as const,
      quantity: 10,
      price: 100,
      amount: 500,
      fee: 0,
      tax: 0,
      currency: "EUR",
      fxRate: 1,
      amountEur: 500,
      transactionDate: "2026-01-01",
      importHash: "x",
      row: 5,
    };
    const parsed = {
      sheetNames: ["Transactions"],
      accounts: [
        {
          name: "Brokerage",
          slug: "brokerage",
          accountType: "bank_portfolio" as const,
          nativeCurrency: "EUR",
          sortOrder: 1,
        },
      ],
      holdings: [],
      transactions: [tx],
      closedPositions: [],
      dividends: [],
      budgetEntries: [],
      aumSnapshots: [],
      momentumSignals: [],
      warnings: [],
      errors: [],
    };
    const sheets = buildSheetMap(["Transactions"], {
      accounts: 1,
      holdings: 0,
      transactions: 1,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const manifest = buildRowManifest(parsed, sheets);
    const suspicious = manifest.find((e) => e.row === 5);
    expect(suspicious?.status).toBe("suspicious");
    expect(suspicious?.willImport).toBe(false);

    const filtered = excludeNonImportableRows(parsed, manifest);
    expect(filtered.transactions).toHaveLength(0);
  });

  it("skips duplicate transactions in workbook and existing logbook", () => {
    const tx = {
      accountName: "Brokerage",
      symbol: "AAPL",
      transactionType: "buy" as const,
      quantity: 10,
      price: 100,
      amount: 1000,
      fee: 0,
      tax: 0,
      currency: "EUR",
      fxRate: 1,
      amountEur: 1000,
      transactionDate: "2026-01-01",
      importHash: "dup-hash",
      row: 5,
    };
    const txDup = { ...tx, row: 6 };
    const parsed = {
      sheetNames: ["Transactions"],
      accounts: [
        {
          name: "Brokerage",
          slug: "brokerage",
          accountType: "bank_portfolio" as const,
          nativeCurrency: "EUR",
          sortOrder: 1,
        },
      ],
      holdings: [],
      transactions: [tx, txDup],
      closedPositions: [],
      dividends: [],
      budgetEntries: [],
      aumSnapshots: [],
      momentumSignals: [],
      warnings: [],
      errors: [],
    };
    const sheets = buildSheetMap(["Transactions"], {
      accounts: 1,
      holdings: 0,
      transactions: 2,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const manifest = buildRowManifest(parsed, sheets);
    const first = manifest.find((e) => e.row === 5);
    const second = manifest.find((e) => e.row === 6);
    expect(first?.willImport).toBe(true);
    expect(second?.willImport).toBe(false);
    expect(second?.flags.some((f) => f.code === "duplicate_workbook")).toBe(
      true,
    );

    const withExisting = buildRowManifest(parsed, sheets, {
      existingTransactionHashes: new Set(["dup-hash"]),
    });
    const txEntries = withExisting.filter((e) => e.sheet === "transactions");
    expect(txEntries.every((e) => e.willImport === false)).toBe(true);
    expect(
      txEntries.every((e) =>
        e.flags.some((f) => f.code === "duplicate_existing"),
      ),
    ).toBe(true);
  });

  it("includes skipped parser errors in manifest", () => {
    const parsed: ParsedWorkbook = {
      sheetNames: ["Transactions"],
      accounts: [
        {
          name: "Brokerage",
          slug: "brokerage",
          accountType: "bank_portfolio",
          nativeCurrency: "EUR",
          sortOrder: 1,
        },
      ],
      holdings: [],
      transactions: [],
      closedPositions: [],
      dividends: [],
      budgetEntries: [],
      aumSnapshots: [],
      momentumSignals: [],
      warnings: [],
      errors: [
        {
          tab: "Transactions",
          row: 469,
          message: "Missing Symbol, Date",
          detail: "Found: Account “Brokerage”",
        },
      ],
    };
    const sheets = buildSheetMap(["Transactions"], {
      accounts: 1,
      holdings: 0,
      transactions: 0,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const manifest = buildRowManifest(parsed, sheets);
    const skipped = manifest.find((e) => e.row === 469);
    expect(skipped?.status).toBe("skipped");
    expect(skipped?.willImport).toBe(false);
  });
});

describe("auditHoldingRow cost basis", () => {
  it("flags EUR qty×avgCost vs costBasis mismatch", () => {
    const flags = auditHoldingRow({
      symbol: "SAP",
      accountName: "VR",
      assetClass: "eu_equity",
      currency: "EUR",
      quantity: 10,
      avgCost: 100,
      costBasis: 1500,
      row: 1,
    });
    expect(flags.some((f) => f.code === "suspicious_cost_basis_mismatch")).toBe(
      true,
    );
  });

  it("skips costBasis check when holding currency is not EUR (FX native avg)", () => {
    const flags = auditHoldingRow({
      symbol: "TOI",
      accountName: "VR",
      assetClass: "us_equity",
      currency: "CAD",
      quantity: 600,
      avgCost: 113.34,
      costBasis: 44_566,
      row: 1,
    });
    expect(flags.some((f) => f.code === "suspicious_cost_basis_mismatch")).toBe(
      false,
    );
  });

  it("allows a negative cash saldo and still flags a short share count", () => {
    const cash = auditHoldingRow({
      symbol: "EUR",
      accountName: "Giro",
      assetClass: "cash",
      currency: "EUR",
      quantity: -40,
      row: 1,
    });
    expect(cash.some((f) => f.code === "suspicious_negative_qty")).toBe(false);

    const shares = auditHoldingRow({
      symbol: "SAP",
      accountName: "Depot",
      assetClass: "eu_equity",
      currency: "EUR",
      quantity: -2,
      row: 2,
    });
    expect(shares.some((f) => f.code === "suspicious_negative_qty")).toBe(true);
  });
});
