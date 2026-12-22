import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buildImportInstrumentSetup } from "@/lib/captain/import/import-instruments-shared";
import { parseWorkbook } from "@/lib/captain/import/import-parser";
import { auditTransactionRow } from "@/lib/captain/import/import-row-audit-shared";
import { detectBrokerPreset } from "@/lib/captain/import/parsers/broker-detect";
import { parseBrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import { buildWestaraImportFromBrokerRows } from "@/lib/captain/import/parsers/broker-workbook-shared";
import { prepareBrokerImportFile } from "@/lib/captain/import/parsers/prepare-broker-import";
import {
  formatRobinhoodParseMessage,
  isRobinhoodCsv,
  isRobinhoodImportExternalRef,
  parseRobinhoodCsvWithMeta,
  ROBINHOOD_EU_QUANTITY_ERROR,
  ROBINHOOD_NO_ROWS_ERROR,
  robinhoodImportIdentity,
  totalRobinhoodSkipped,
} from "@/lib/captain/import/parsers/robinhood-parser";

const activityPath = join(
  import.meta.dirname,
  "../fixtures/robinhood-us-activity.csv",
);
const cryptoPath = join(
  import.meta.dirname,
  "../fixtures/robinhood-us-crypto.csv",
);
const euPath = join(
  import.meta.dirname,
  "../fixtures/robinhood-eu-transactions.csv",
);

function ref(input: {
  book: "us" | "crypto" | "eu";
  account: string;
  date: string;
  code: string;
  symbol: string;
  qty: string;
  amountMinor: string;
  occurrence?: number;
}): string {
  return robinhoodImportIdentity({
    occurrence: 1,
    ...input,
  });
}

describe("robinhood parser", () => {
  it("parses US activity, parentheses, thousands, empties, and unknown codes", () => {
    const sample = readFileSync(activityPath, "utf8");
    const parsed = parseRobinhoodCsvWithMeta(sample);
    expect(parsed.format).toBe("us_activity");
    expect(parsed.rows).toHaveLength(12);
    expect(parsed.skipped).toEqual({ empty: 2, unknown: 2, unmapped: 0 });
    expect(formatRobinhoodParseMessage(parsed)).toMatch(
      /12 transactions mapped/,
    );
    expect(formatRobinhoodParseMessage(parsed)).toMatch(/4 rows skipped/);
    expect(
      parsed.rows.some((row) => row.Type === "Buy" && row.Price === 1),
    ).toBe(false);

    const brokerageBuy = parsed.rows.find(
      (row) => row.Symbol === "FAKEO" && row.Type === "Buy" && row.Qty === 10,
    );
    expect(brokerageBuy).toMatchObject({
      Date: "2026-03-02",
      Account: "Robinhood Brokerage",
      Price: 30,
      Amount: 300,
      Currency: "USD",
      "External Ref": ref({
        book: "us",
        account: "Robinhood Brokerage",
        date: "2026-03-02",
        code: "buy",
        symbol: "FAKEO",
        qty: "10",
        amountMinor: "30000",
      }),
    });
    expect(brokerageBuy?.["FX Rate"]).toBeUndefined();

    expect(parsed.rows.find((row) => row.Symbol === "WIDE")).toMatchObject({
      Type: "Buy",
      Qty: 2,
      Price: 617.28,
      Amount: 1234.56,
      Account: "Robinhood Brokerage",
    });

    expect(parsed.rows.find((row) => row.Type === "Sell")).toMatchObject({
      Date: "2026-03-16",
      Symbol: "FAKEO",
      Qty: 4,
      Price: 32,
      Amount: 128,
    });

    const dividends = parsed.rows.filter((row) => row.Type === "Dividend");
    expect(dividends.map((row) => [row.Symbol, row.Amount])).toEqual([
      ["FAKEO", 2.1],
      ["FAKEO", 0.4],
      ["CASH", 1.25],
    ]);

    expect(parsed.rows.find((row) => row.Type === "Fee")).toMatchObject({
      Symbol: "CASH",
      Amount: 5,
    });
    expect(
      parsed.rows.filter(
        (row) => row.Symbol === "CASH" && row.Type.startsWith("Transfer"),
      ),
    ).toEqual([
      expect.objectContaining({ Type: "Transfer In", Amount: 500 }),
      expect.objectContaining({ Type: "Transfer Out", Amount: 50 }),
    ]);

    expect(parsed.rows.find((row) => row.Type === "Stock Split")).toMatchObject(
      {
        Symbol: "FAKEO",
        Qty: 20,
        Amount: 0,
        Notes: "stock_split:10:20",
      },
    );
    expect(parsed.rows.find((row) => row.Symbol === "DEMO1")).toMatchObject({
      Type: "Transfer In",
      Qty: 3,
      Amount: 0,
      Notes: "MRGS",
    });
    expect(
      parsed.rows.find((row) => row.Symbol === "DEMO1")?.Price,
    ).toBeUndefined();

    expect(
      parsed.rows.find((row) => row.Account === "Robinhood IRA"),
    ).toMatchObject({
      Type: "Buy",
      Qty: 1,
      Price: 10,
      Amount: 10,
      Date: "2026-06-10",
    });

    const again = parseRobinhoodCsvWithMeta(sample);
    expect(again.rows.map((row) => row["External Ref"])).toEqual(
      parsed.rows.map((row) => row["External Ref"]),
    );
    expect(isRobinhoodImportExternalRef(brokerageBuy?.["External Ref"])).toBe(
      true,
    );
  });

  it("disambiguates identical fills and keeps the suffix stable", () => {
    const csv = [
      "Activity Date,Process Date,Settle Date,Instrument,Description,Trans Code,Quantity,Price,Amount",
      "03/02/2026,03/02/2026,03/04/2026,FAKEO,FAKEO market buy,Buy,1,10,($10.00)",
      "03/02/2026,03/02/2026,03/04/2026,FAKEO,FAKEO market buy,Buy,1,10,($10.00)",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    const refs = parsed.rows.map((row) => row["External Ref"]);
    expect(refs[1]).toBe(`${refs[0]}#2`);
    expect(
      parseRobinhoodCsvWithMeta(csv).rows.map((row) => row["External Ref"]),
    ).toEqual(refs);
  });

  it("parses the US crypto export when the file name says crypto", () => {
    const sample = readFileSync(cryptoPath, "utf8");
    expect(isRobinhoodCsv(sample)).toBe(true);
    const parsed = parseRobinhoodCsvWithMeta(sample, "Robinhood", {
      filename: "robinhood-us-crypto.csv",
    });
    expect(parsed.format).toBe("us_crypto");
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.skipped).toEqual({ empty: 1, unknown: 1, unmapped: 0 });
    expect(parsed.rows.every((row) => row.Account === "Robinhood Crypto")).toBe(
      true,
    );
    expect(parsed.rows.every((row) => row.Currency === "USD")).toBe(true);
    expect(parsed.rows.every((row) => row["Asset Type"] === "Crypto")).toBe(
      true,
    );
    expect(parsed.rows.every((row) => row["FX Rate"] == null)).toBe(true);
    expect(parsed.rows[0]).toMatchObject({
      Date: "2026-03-11",
      Symbol: "BTC",
      Type: "Buy",
      Qty: 0.01,
      Price: 60000,
      Amount: 600,
      Fee: 0.5,
    });
    expect(parsed.rows[1]).toMatchObject({
      Symbol: "ETH",
      Type: "Sell",
      Qty: 0.2,
      Price: 3000,
      Fee: 0.1,
    });
    expect(parsed.rows[2]).toMatchObject({
      Symbol: "DOGE",
      Type: "Buy",
      Qty: 1000,
      Price: 0.15,
      Amount: 150,
    });
    expect(parsed.rows[2]?.Fee).toBeUndefined();

    const withoutName = parseRobinhoodCsvWithMeta(sample);
    expect(withoutName.rows.every((row) => row.Account === "Robinhood")).toBe(
      true,
    );
  });

  it("books an all-coin order file as Robinhood Crypto without a file name", () => {
    const csv = [
      "symbol,date,side,quantity,average_price",
      "BTC,2026-03-11,buy,0.01,60000",
      "ETH,2026-04-02,sell,0.2,3000",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows.every((row) => row.Account === "Robinhood Crypto")).toBe(
      true,
    );
  });

  it("keeps unofficial equity fills on the brokerage account", () => {
    const csv = [
      "symbol,date,side,quantity,average_price",
      "AAPL,2026-03-11,buy,1,10",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows[0]).toMatchObject({
      Account: "Robinhood",
      Symbol: "AAPL",
      "Asset Type": "Stock",
      Currency: "USD",
    });
  });

  it("parses the Europe file and skips stock tokens", () => {
    const sample = readFileSync(euPath, "utf8");
    const parsed = parseRobinhoodCsvWithMeta(sample, "Robinhood", {
      filename: "robinhood-eu-transactions.csv",
    });
    expect(parsed.format).toBe("eu");
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.skipped).toEqual({ empty: 1, unknown: 1, unmapped: 1 });
    expect(parsed.rows.every((row) => row.Account === "Robinhood Europe")).toBe(
      true,
    );
    expect(parsed.rows.every((row) => row.Currency === "EUR")).toBe(true);
    expect(parsed.rows.some((row) => row.Symbol === "AAPL")).toBe(false);
    expect(parsed.rows[0]).toMatchObject({
      Date: "2026-03-20",
      Symbol: "BTC",
      Type: "Buy",
      Qty: 0.02,
      Price: 70000,
      Amount: 1400,
      Fee: 1.5,
      "Asset Type": "Crypto",
    });
    expect(parsed.rows[1]).toMatchObject({
      Symbol: "ETH",
      Type: "Sell",
      Qty: 0.1,
      Price: 2500,
      Amount: 250,
      Fee: 0.8,
    });
    expect(parsed.rows[2]).toMatchObject({
      Symbol: "BTC",
      Type: "Transfer In",
      Qty: 0.005,
      Amount: 0,
    });
    expect(parsed.rows[3]).toMatchObject({
      Symbol: "ETH",
      Type: "Transfer In",
      Qty: 0.001,
      Amount: 0,
      Notes: "staking",
    });
    expect(parsed.rows.every((row) => row["FX Rate"] == null)).toBe(true);
  });

  it("does not book a crypto-denominated fee as euros", () => {
    const csv = [
      "Transaction Date,Type,Asset,Quantity,Amount,Price,Fee,Fiat Currency,Fee Currency",
      "2026-03-20,buy,BTC,0.02,1400,70000,0.0001,EUR,BTC",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows[0]?.Fee).toBeUndefined();
    expect(parsed.rows[0]?.Notes).toBe("Fee 0.0001 BTC left in the coin");
    expect(parsed.rows[0]?.Currency).toBe("EUR");
  });

  it("reads a day-first slash date on the Europe file", () => {
    const csv = [
      "Transaction Date,Type,Asset,Quantity,Amount,Price,Fee,Fiat Currency,Fee Currency",
      "20/03/2026,buy,BTC,0.01,700,70000,0,EUR,EUR",
      "03/04/2026,buy,ETH,0.1,250,2500,0,EUR,EUR",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows[0]?.Date).toBe("2026-03-20");
    expect(parsed.rows[1]?.Date).toBe("2026-04-03");
  });

  it("does not treat Trade Republic as Robinhood", () => {
    const tr = [
      "Date,Time,Type,Value,Currency,FX rate,Number of shares,Asset name,ISIN,Position ID",
      "2026-01-15,10:00:00,Buy,1500.00,EUR,1.0000,10,Apple Inc,US0378331005,abc-123",
    ].join("\n");
    expect(isRobinhoodCsv(tr)).toBe(false);
    expect(
      detectBrokerPreset("tr.csv", new TextEncoder().encode(tr).buffer),
    ).toBe("trade_republic");
  });

  it("auto-detects each Robinhood layout", () => {
    const activity = readFileSync(activityPath, "utf8");
    const crypto = readFileSync(cryptoPath, "utf8");
    const eu = readFileSync(euPath, "utf8");
    expect(
      detectBrokerPreset(
        "robinhood-account-activity.csv",
        new TextEncoder().encode(activity).buffer,
      ),
    ).toBe("robinhood");
    expect(
      detectBrokerPreset(
        "robinhood-us-crypto.csv",
        new TextEncoder().encode(crypto).buffer,
      ),
    ).toBe("robinhood");
    expect(
      detectBrokerPreset(
        "robinhood-eu.csv",
        new TextEncoder().encode(eu).buffer,
      ),
    ).toBe("robinhood");
    expect(parseBrokerPresetId("robinhood")).toBe("robinhood");
  });

  it("leaves USD on historical FX and does not invent a euro rate", async () => {
    const sample = readFileSync(activityPath, "utf8");
    const csvFile = new File([sample], "robinhood-account-activity.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(csvFile, "auto");
    expect(prep.broker).toBe("robinhood");
    expect(prep.rowCount).toBe(12);
    expect(prep.notice).toEqual({
      key: "robinhoodMappedSkipped",
      params: { count: 12, skipped: 4 },
    });

    const parsed = parseRobinhoodCsvWithMeta(sample);
    const workbook = parseWorkbook(
      buildWestaraImportFromBrokerRows(parsed.rows),
    );
    const usd = workbook.transactions.find((tx) => tx.symbol === "WIDE");
    if (!usd) throw new Error("missing USD row");
    expect(usd.currency).toBe("USD");
    expect(usd.fxRate).toBe(1);
    expect(
      auditTransactionRow(usd, new Set([usd.accountName])).some(
        (flag) => flag.code === "info_fx_default",
      ),
    ).toBe(true);

    const eu = parseRobinhoodCsvWithMeta(readFileSync(euPath, "utf8"));
    const euBook = parseWorkbook(buildWestaraImportFromBrokerRows(eu.rows));
    const btc = euBook.transactions.find((tx) => tx.transactionType === "buy");
    if (!btc) throw new Error("missing EUR row");
    expect(btc.currency).toBe("EUR");
    expect(btc.fxRate).toBe(1);
    expect(
      auditTransactionRow(btc, new Set([btc.accountName])).some(
        (flag) => flag.code === "info_fx_default",
      ),
    ).toBe(false);
  });

  it("throws when every row is out of scope", () => {
    const csv = [
      "Activity Date,Process Date,Settle Date,Instrument,Description,Trans Code,Quantity,Price,Amount",
      "06/03/2026,06/03/2026,06/03/2026,Brokerage,FAKEO,FAKEO call,BTO,1,1,($1.00)",
    ].join("\n");
    expect(() => parseRobinhoodCsvWithMeta(csv)).toThrow(
      ROBINHOOD_NO_ROWS_ERROR,
    );
  });

  it("rejects an EU file with no quantity column and does not book 98,000,000", async () => {
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    const probe = [
      "Transaction Date,Type,Asset,Amount,Price,Fiat Currency",
      "2026-03-20,buy,BTC,1400,70000,EUR",
    ].join("\n");
    expect(() => parseRobinhoodCsvWithMeta(probe)).toThrow(
      ROBINHOOD_EU_QUANTITY_ERROR,
    );
    const german = [
      "Datum,Typ,Asset,Betrag,Preis,Waehrung",
      "20.03.2026,Kauf,BTC,1400,70000,EUR",
    ].join("\n");
    expect(() => parseRobinhoodCsvWithMeta(german)).toThrow(
      ROBINHOOD_EU_QUANTITY_ERROR,
    );

    const file = new File([probe], "robinhood-eu-cash-amount.csv", {
      type: "text/csv",
    });
    try {
      await prepareBrokerImportFile(file, "auto");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ImportFormatError);
      expect((err as InstanceType<typeof ImportFormatError>).code).toBe(
        "robinhoodEuQuantity",
      );
    }

    const withMenge = [
      "Datum,Typ,Asset,Menge,Betrag,Preis,Waehrung",
      "20.03.2026,Kauf,BTC,0.02,1400,70000,EUR",
    ].join("\n");
    const booked = parseRobinhoodCsvWithMeta(withMenge);
    expect(booked.rows[0]).toMatchObject({
      Symbol: "BTC",
      Qty: 0.02,
      Price: 70000,
      Amount: 1400,
      Currency: "EUR",
    });
    expect(booked.rows.some((row) => row.Amount === 98_000_000)).toBe(false);

    const blankQty = [
      "Transaction Date,Type,Asset,Quantity,Amount,Price,Fiat Currency",
      "2026-03-20,buy,BTC,,1400,70000,EUR",
      "2026-03-21,buy,ETH,0.1,250,2500,EUR",
    ].join("\n");
    const partial = parseRobinhoodCsvWithMeta(blankQty);
    expect(partial.rows).toHaveLength(1);
    expect(partial.rows[0]).toMatchObject({ Symbol: "ETH", Amount: 250 });
    expect(partial.skipped.unmapped).toBe(1);
    expect(partial.rows.some((row) => row.Amount === 98_000_000)).toBe(false);
  });

  it("parses Chrome history rows whose action is Filled", async () => {
    const csv = [
      "action,type,details,symbol,quantity,price,fees,date",
      "Filled,Buy,BTC market,BTC,0.01,60000,0.50,2026-03-11",
      "Filled,Sell,ETH market,ETH,0.2,3000,0.10,2026-04-02",
    ].join("\n");
    expect(isRobinhoodCsv(csv)).toBe(true);
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.format).toBe("us_crypto");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      Symbol: "BTC",
      Type: "Buy",
      Qty: 0.01,
      Price: 60000,
      Amount: 600,
      Currency: "USD",
    });
    expect(parsed.rows[1]).toMatchObject({
      Symbol: "ETH",
      Type: "Sell",
      Qty: 0.2,
      Amount: 600,
    });
    const file = new File([csv], "robinhood-crypto-history.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(file, "auto");
    expect(prep.broker).toBe("robinhood");
    expect(prep.rowCount).toBe(2);
  });

  it("books one filled Chrome row and skips canceled, rejected, and pending", async () => {
    const csv = [
      "action,type,details,symbol,quantity,price,fees,date",
      "Filled,Buy,BTC market,BTC,0.01,60000,0.50,2026-03-11",
      "Canceled,Buy,BTC market,BTC,0.01,60000,0.50,2026-03-12",
      "Rejected,Sell,ETH market,ETH,0.2,3000,0.10,2026-04-02",
      "Pending,Buy,SOL market,SOL,1000,0.15,0,2026-05-06",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      Symbol: "BTC",
      Type: "Buy",
      Qty: 0.01,
      Price: 60000,
      Amount: 600,
    });
    expect(totalRobinhoodSkipped(parsed.skipped)).toBe(3);
    expect(parsed.skipped.unknown).toBe(3);
    expect(formatRobinhoodParseMessage(parsed)).toBe(
      "Robinhood CSV — 1 transactions mapped, 3 rows skipped",
    );
    const file = new File([csv], "robinhood-crypto-history.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(file, "auto");
    expect(prep.notice).toEqual({
      key: "robinhoodMappedSkipped",
      params: { count: 1, skipped: 3 },
    });
  });

  it("books a Chrome row when the status cell is empty", () => {
    const csv = [
      "action,type,details,symbol,quantity,price,fees,date",
      ",Buy,BTC market,BTC,0.01,60000,0.50,2026-03-11",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({ Type: "Buy", Amount: 600 });
    expect(totalRobinhoodSkipped(parsed.skipped)).toBe(0);
  });

  it("says no Robinhood rows were mapped instead of a missing header", async () => {
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    const csv = [
      "Activity Date,Process Date,Settle Date,Instrument,Description,Trans Code,Quantity,Price,Amount",
      "06/03/2026,06/03/2026,06/03/2026,Brokerage,FAKEO,FAKEO call,BTO,1,1,($1.00)",
    ].join("\n");
    const file = new File([csv], "robinhood-options.csv", {
      type: "text/csv",
    });
    try {
      await prepareBrokerImportFile(file, "robinhood");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ImportFormatError);
      expect((err as InstanceType<typeof ImportFormatError>).code).toBe(
        "robinhoodNoRows",
      );
    }
  });

  it("does not claim a Coinbase CSV as Robinhood", async () => {
    const csv = [
      "Transaction Type,Asset,Quantity Transacted,Spot Price at Transaction,Subtotal,Total,Fees,Notes",
      "Buy,BTC,0.01,60000,600,600,0,synthetic",
    ].join("\n");
    expect(isRobinhoodCsv(csv)).toBe(false);
    expect(
      detectBrokerPreset("coinbase.csv", new TextEncoder().encode(csv).buffer),
    ).toBe("other");
    const file = new File([csv], "coinbase.csv", { type: "text/csv" });
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    try {
      await prepareBrokerImportFile(file, "auto");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ImportFormatError);
      expect((err as InstanceType<typeof ImportFormatError>).code).toBe(
        "notRobinhoodFile",
      );
    }
  });

  it("skips a robin_stocks row with a blank or zero price", () => {
    const csv = [
      "symbol,date,side,quantity,average_price",
      "BTC,2026-03-11,buy,0.01,",
      "ETH,2026-04-02,buy,0.2,0",
      "DOGE,2026-05-06,buy,1000,0.15",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      Symbol: "DOGE",
      Type: "Buy",
      Qty: 1000,
      Price: 0.15,
      Amount: 150,
    });
    expect(parsed.skipped.unmapped).toBe(2);
    expect(parsed.rows.some((row) => row.Amount === 0 || row.Price === 0)).toBe(
      false,
    );
  });

  it("skips an EU buy whose price is 0", () => {
    const csv = [
      "Transaction Date,Type,Asset,Quantity,Amount,Price,Fiat Currency",
      "2026-03-20,buy,BTC,0.02,1400,0,EUR",
      "2026-03-21,buy,ETH,0.1,250,2500,EUR",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({ Symbol: "ETH", Amount: 250 });
    expect(parsed.skipped.unmapped).toBe(1);
    expect(parsed.rows.some((row) => row.Amount === 0)).toBe(false);

    const blankPrice = [
      "Transaction Date,Type,Asset,Quantity,Amount,Price,Fiat Currency",
      "2026-03-20,buy,BTC,0.02,1400,,EUR",
    ].join("\n");
    expect(parseRobinhoodCsvWithMeta(blankPrice).rows[0]).toMatchObject({
      Symbol: "BTC",
      Qty: 0.02,
      Amount: 1400,
    });
  });

  it("skips an unrecognized fiat code instead of storing EUR", () => {
    const csv = [
      "Transaction Date,Type,Asset,Quantity,Amount,Price,Fiat Currency",
      "2026-03-20,buy,BTC,0.02,1400,70000,USDT",
      "2026-03-21,buy,ETH,0.1,250,2500,",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      Symbol: "ETH",
      Currency: "EUR",
      Amount: 250,
    });
    expect(parsed.skipped.unmapped).toBe(1);
    expect(parsed.rows.some((row) => row.Symbol === "BTC")).toBe(false);
  });

  it("reads a hyphenated N-for-M split", () => {
    const csv = [
      "Activity Date,Process Date,Settle Date,Instrument,Description,Trans Code,Quantity,Price,Amount",
      "06/01/2026,06/01/2026,06/01/2026,FAKEO,FAKEO 4-for-1 split,SPL,40,,",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      Type: "Stock Split",
      Symbol: "FAKEO",
      Qty: 40,
      Amount: 0,
      Notes: "stock_split:10:40",
    });
  });

  it("strips a trailing fiat code from a known coin before classification", () => {
    const csv = [
      "symbol,date,side,quantity,average_price",
      "BTCUSD,2026-03-11,buy,0.01,60000",
      "ETH-USD,2026-04-02,sell,0.2,3000",
    ].join("\n");
    const parsed = parseRobinhoodCsvWithMeta(csv);
    expect(parsed.rows[0]).toMatchObject({
      Symbol: "BTC",
      Type: "Buy",
      Qty: 0.01,
      Amount: 600,
      Currency: "USD",
      "Asset Type": "Crypto",
    });
    expect(parsed.rows[1]?.Symbol).toBe("ETH");
    expect(buildImportInstrumentSetup({ symbol: "BTC" })).toMatchObject({
      symbol: "BTC",
      assetClass: "bitcoin",
      coingeckoId: "bitcoin",
      wkn: null,
    });
    expect(buildImportInstrumentSetup({ symbol: "ETH" })).toMatchObject({
      symbol: "ETH",
      assetClass: "us_equity",
      wkn: null,
    });
    expect(
      buildImportInstrumentSetup({ symbol: parsed.rows[0]?.Symbol ?? "" })
        ?.assetClass,
    ).toBe("bitcoin");
  });
});
