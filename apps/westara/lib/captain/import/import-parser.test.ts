import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";
import {
  mapTransactionType,
  parseNumber,
  parseWorkbook,
  parseWorkbookPreview,
  transactionImportHash,
} from "@/lib/captain/import/import-parser";
import { transactionNeedsHistoricalFxLookup } from "@/lib/captain/import/import-transaction-amounts-shared";
import {
  buildWestaraImportTemplate,
  TEMPLATE_AUM_EUR,
  TEMPLATE_HOLDINGS_COUNT,
  TEMPLATE_TRANSACTIONS_COUNT,
  TEMPLATE_USD_EUR_FX,
} from "@/lib/captain/import/seed-workbook";
import { encodeWestaraImportDocument } from "@/lib/captain/import/westara-import-document-shared";

describe("import-parser", () => {
  it("parses EUR numbers", () => {
    expect(parseNumber("€1.234,56")).toBeCloseTo(1234.56, 2);
    expect(parseNumber("32.500,00")).toBeCloseTo(32500, 2);
  });

  it("builds dedup hash per spec", () => {
    const hash = transactionImportHash({
      date: "2026-01-15",
      account: "Brokerage",
      symbol: "MSTR",
      type: "buy",
      qty: 100,
      price: 300,
    });
    expect(hash).toHaveLength(64);
    expect(hash).toBe(
      transactionImportHash({
        date: "2026-01-15",
        account: "Brokerage",
        symbol: "MSTR",
        type: "buy",
        qty: 100,
        price: 300,
      }),
    );
  });

  it("includes external ref in hash only when present (legacy stays stable)", () => {
    const base = transactionImportHash({
      date: "2026-01-15",
      account: "Brokerage",
      symbol: "AAPL",
      type: "buy",
      qty: 10,
      price: 150,
    });
    const withRef = transactionImportHash({
      date: "2026-01-15",
      account: "Brokerage",
      symbol: "AAPL",
      type: "buy",
      qty: 10,
      price: 150,
      externalRef: "pos-abc",
    });
    expect(withRef).not.toBe(base);
    expect(withRef).toHaveLength(64);
  });

  it("books the template AAPL buy without a stored USD rate", () => {
    const file = readFileSync(
      resolve(process.cwd(), "fixtures/Westara-Import-Template.json"),
    );
    const fromFile = file.buffer.slice(
      file.byteOffset,
      file.byteOffset + file.byteLength,
    );
    for (const buffer of [buildWestaraImportTemplate(), fromFile]) {
      const parsed = parseWorkbook(buffer);
      const holding = parsed.holdings.find((row) => row.symbol === "AAPL");
      const buy = parsed.transactions.find((row) => row.symbol === "AAPL");
      expect(holding?.assetClass).toBe("us_equity");
      expect(holding?.quantity).toBeGreaterThan(0);
      expect(buy?.currency).toBe("USD");
      expect(buy?.fxRate).toBe(TEMPLATE_USD_EUR_FX);
      expect(Math.abs(buy?.amountEur ?? 0)).toBeCloseTo(
        1500 * TEMPLATE_USD_EUR_FX,
        6,
      );
      if (!buy) throw new Error("template AAPL buy missing");
      // Sentinel fx 1 would skip the row when the only quote is the static
      // fallback, and the holdings sheet would not open a position.
      expect(transactionNeedsHistoricalFxLookup(buy)).toBe(false);
    }
  });

  it("parses template workbook tabs", () => {
    const buffer = buildWestaraImportTemplate();
    const preview = parseWorkbookPreview(buffer);
    expect(preview.accounts).toBe(2);
    expect(preview.holdings).toBe(TEMPLATE_HOLDINGS_COUNT);
    expect(preview.transactions).toBe(TEMPLATE_TRANSACTIONS_COUNT);
    expect(preview.aumSnapshots).toBe(1);
    expect(preview.totalAum).toBe(TEMPLATE_AUM_EUR);
    expect(preview.sheets.length).toBeGreaterThan(0);
    expect(preview.summary.health).not.toBe("blocked");
  });

  it("maps template workbook accounts", () => {
    const parsed = parseWorkbook(buildWestaraImportTemplate());
    const brokerage = parsed.accounts.find((a) => a.name === "Brokerage");
    expect(brokerage?.accountType).toBe("bank_portfolio");
    expect(brokerage?.ownerLabel).toBe("Primary");
    const bankCash = parsed.accounts.find((a) => a.name === "Bank Cash");
    expect(bankCash?.accountType).toBe("bank_cash");
  });

  it("maps German transaction type labels", () => {
    expect(mapTransactionType("Kauf")).toBe("buy");
    expect(mapTransactionType("Verkauf")).toBe("sell");
    expect(mapTransactionType("Dividende")).toBe("dividend");
    expect(mapTransactionType("Einzahlung")).toBe("transfer_in");
    expect(mapTransactionType("Auszahlung")).toBe("transfer_out");
    expect(mapTransactionType("Überweisung Eingang")).toBe("transfer_in");
    expect(mapTransactionType("Überweisung Ausgang")).toBe("transfer_out");
    expect(mapTransactionType("Gebühr")).toBe("fee");
    expect(mapTransactionType("Opening Balance")).toBe("opening_balance");
    expect(mapTransactionType("Einlieferung")).toBe("transfer_in");
    expect(mapTransactionType("Auslieferung")).toBe("transfer_out");
    expect(mapTransactionType("Aktiensplit")).toBe("stock_split");
    expect(mapTransactionType("Stock Split")).toBe("stock_split");
  });

  it("infers transaction ticker from security name via Holdings tab", () => {
    const buffer = encodeWestaraImportDocument({
      Accounts: [{ Name: "Brokerage", Type: "broker", Currency: "EUR" }],
      Holdings: [
        {
          Account: "Brokerage",
          Symbol: "MSTR",
          Name: "MicroStrategy Inc.",
          Qty: 10,
          "Market Value": 3000,
        },
      ],
      Transactions: [
        {
          Date: "2026-02-01",
          Account: "Brokerage",
          Name: "MicroStrategy Inc.",
          Type: "Buy",
          Qty: 5,
          Price: 300,
          Amount: 1500,
          Currency: "EUR",
        },
      ],
    });
    const parsed = parseWorkbook(buffer);
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0]?.symbol).toBe("MSTR");
    expect(parsed.transactions[0]?.symbolInferredFrom).toBe(
      "MicroStrategy Inc.",
    );
    expect(parsed.transactions[0]?.name).toBe("MicroStrategy Inc.");
    expect(parsed.warnings.some((w) => w.includes("inferred"))).toBe(true);
    expect(parsed.errors).toHaveLength(0);
  });

  it("parses transaction name when symbol and name columns are both set", () => {
    const buffer = encodeWestaraImportDocument({
      Accounts: [{ Name: "Brokerage", Type: "broker", Currency: "EUR" }],
      Transactions: [
        {
          Date: "2026-02-01",
          Account: "Brokerage",
          Symbol: "AAPL",
          Name: "Apple Inc.",
          Type: "Buy",
          Qty: 10,
          Price: 150,
          Amount: 1500,
          Currency: "EUR",
        },
      ],
    });
    const parsed = parseWorkbook(buffer);
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0]?.symbol).toBe("AAPL");
    expect(parsed.transactions[0]?.name).toBe("Apple Inc.");
  });

  it("parses optional transaction exchange column", () => {
    const buffer = encodeWestaraImportDocument({
      Accounts: [{ Name: "Brokerage", Type: "broker", Currency: "EUR" }],
      Transactions: [
        {
          Date: "2026-02-01",
          Account: "Brokerage",
          Symbol: "AAPL",
          Type: "Buy",
          Qty: 10,
          Price: 150,
          Amount: 1500,
          Exchange: "NASDAQ",
          Currency: "EUR",
        },
      ],
    });
    const parsed = parseWorkbook(buffer);
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0]?.exchange).toBe("NASDAQ");
  });

  it("parses transaction tax column", () => {
    const buffer = encodeWestaraImportDocument({
      Accounts: [{ Name: "Brokerage", Type: "broker", Currency: "EUR" }],
      Transactions: [
        {
          Date: "2026-02-01",
          Account: "Brokerage",
          Symbol: "AAPL",
          Typ: "Verkauf",
          Qty: 10,
          Price: 150,
          Amount: 1500,
          Quellensteuer: 45.5,
          Currency: "EUR",
        },
      ],
    });
    const parsed = parseWorkbook(buffer);
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0]?.transactionType).toBe("sell");
    // Cash-flow sign: sell is inflow (+); see normalizeTransactionAmountEur.
    expect(parsed.transactions[0]?.amountEur).toBe(1500);
    expect(parsed.transactions[0]?.amount).toBe(1500);
    expect(parsed.transactions[0]?.tax).toBeCloseTo(45.5, 2);
  });
});
