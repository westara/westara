import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseWorkbook,
  parseWorkbookPreview,
} from "@/lib/captain/import/import-parser";
import { auditTransactionRow } from "@/lib/captain/import/import-row-audit-shared";
import { detectBrokerPreset } from "@/lib/captain/import/parsers/broker-detect";
import {
  isShellBrokerPreset,
  parseBrokerPresetId,
} from "@/lib/captain/import/parsers/broker-presets-shared";
import { buildWestaraImportFromBrokerRows } from "@/lib/captain/import/parsers/broker-workbook-shared";
import { parseComdirectCsv } from "@/lib/captain/import/parsers/comdirect-parser";
import {
  etoroImportIdentity,
  formatEtoroParseMessage,
  isEtoroCsv,
  isEtoroImportExternalRef,
  parseEtoroCsvWithMeta,
  totalEtoroSkipped,
} from "@/lib/captain/import/parsers/etoro-parser";
import {
  autoDetectColumnMapping,
  parseGenericCsv,
} from "@/lib/captain/import/parsers/generic-csv-mapper";
import { prepareBrokerImportFile } from "@/lib/captain/import/parsers/prepare-broker-import";
import { parseTradeRepublicCsv } from "@/lib/captain/import/parsers/trade-republic-parser";
import {
  applyVolksbankForeignCurrencySettlement,
  isDepotbestandFilename,
  isVolksbankCsv,
  isVolksbankDepotbestandCsv,
  parseVolksbankCsv,
} from "@/lib/captain/import/parsers/volksbank-parser";

const VOLKSBANK_DEPOT_FIXTURE = join(
  import.meta.dirname,
  "../fixtures/volksbank-depot-sample.csv",
);

const VOLKSBANK_DEPOTBESTAND_FIXTURE = join(
  import.meta.dirname,
  "../fixtures/volksbank-depotbestand-sample.csv",
);

const ETORO_ACTIVITY_FIXTURE = join(
  import.meta.dirname,
  "../fixtures/etoro-account-activity.csv",
);

describe("volksbank parser", () => {
  const legacySample = [
    "Buchungstag;Geschäftsart;Wertpapierbezeichnung;ISIN;WKN;Stück/Nominal;Kurs;Kurswert;Spesen;Steuern;Währung",
    "15.01.2026;Kauf;Apple Inc;US0378331005;865985;10;150,00;1500,00;1,00;0,00;EUR",
    "20.02.2026;Dividende;Apple Inc;US0378331005;865985;0;0,00;25,00;0,00;3,75;EUR",
  ].join("\n");

  it("detects Volksbank CSV headers", () => {
    expect(isVolksbankCsv(legacySample)).toBe(true);
  });

  it("parses German depot rows", () => {
    const rows = parseVolksbankCsv(legacySample);
    expect(rows).toHaveLength(2);
    expect(rows[0].Type).toBe("Buy");
    expect(rows[0].Symbol).toBe("US0378331005");
    expect(rows[1].Type).toBe("Dividend");
  });

  it("round-trips through multi-sheet import document", () => {
    const rows = parseVolksbankCsv(legacySample);
    const buffer = buildWestaraImportFromBrokerRows(rows);
    const preview = parseWorkbookPreview(buffer);
    expect(preview.transactions).toBe(2);
  });

  it("parses Depotumsatzanzeige export with metadata preamble", () => {
    const sample = readFileSync(VOLKSBANK_DEPOT_FIXTURE, "utf-8");
    expect(isVolksbankCsv(sample)).toBe(true);

    const rows = parseVolksbankCsv(sample);
    expect(rows).toHaveLength(9);

    const sells = rows.filter((row) => row.Type === "Sell");
    const dividends = rows.filter((row) => row.Type === "Dividend");
    expect(sells).toHaveLength(7);
    expect(dividends).toHaveLength(2);

    const colaSells = sells.filter((row) => row.WKN === "850663");
    expect(colaSells).toHaveLength(5);

    const microsoftSell = rows.find((row) => row.WKN === "870747");
    expect(microsoftSell).toMatchObject({
      Type: "Sell",
      Date: "2026-06-17",
      Symbol: "870747",
      Qty: 40,
      Price: 400,
      Amount: 15_920,
      Fee: 80,
      Tax: 0,
      Currency: "EUR",
      "External Ref": "1000000001",
    });

    const aprilDividend = rows.find(
      (row) => row.WKN === "850663" && row.Date === "2026-04-01",
    );
    expect(aprilDividend).toMatchObject({
      Type: "Dividend",
      Qty: 200,
      Amount: 60,
      Fee: 0,
      Tax: 20,
    });
    // Depot dividends use "-" as order placeholder — not a real external ref.
    expect(aprilDividend?.["External Ref"]).toBeUndefined();

    const januaryDividend = rows.find(
      (row) => row.WKN === "850663" && row.Date === "2026-01-12",
    );
    expect(januaryDividend).toMatchObject({
      Type: "Dividend",
      Qty: 450,
      Amount: 136,
      Tax: 24,
    });

    const taxedSell = rows.find((row) => row.Date === "2026-02-10");
    expect(taxedSell).toMatchObject({
      Type: "Sell",
      Amount: 6_068.5,
      Fee: 31.5,
      Tax: 200,
    });

    const parsed = parseWorkbook(buildWestaraImportFromBrokerRows(rows));
    const taxedTx = parsed.transactions.find(
      (tx) => tx.transactionDate === "2026-02-10",
    );
    if (!taxedTx) throw new Error("expected taxed transaction");
    expect(taxedTx.tax).toBeCloseTo(200, 2);
    expect(taxedTx.externalRef).toBe("1000000005");
    const microsoftTx = parsed.transactions.find(
      (tx) => tx.transactionDate === "2026-06-17" && tx.symbol === "870747",
    );
    expect(microsoftTx?.externalRef).toBe("1000000001");
    const auditFlags = auditTransactionRow(
      taxedTx,
      new Set(["Volksbank Depot"]),
    );
    expect(auditFlags.some((f) => f.code.startsWith("suspicious"))).toBe(false);
  });

  it("passes through converted workbook on commit re-upload", async () => {
    const sample = readFileSync(VOLKSBANK_DEPOT_FIXTURE, "utf-8");
    const csvFile = new File([sample], "Depotumsaetze.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(csvFile, "auto");
    expect(prep.converted).toBe(true);
    expect(prep.rowCount).toBe(9);

    const commitPrep = await prepareBrokerImportFile(prep.file, "volksbank");
    expect(commitPrep.converted).toBe(false);
    expect(commitPrep.file.name).toMatch(/westara-import\.json$/);

    const preview = parseWorkbookPreview(await commitPrep.file.arrayBuffer());
    expect(preview.transactions).toBe(9);
    expect(preview.sourceAccount).toMatchObject({
      depotNumber: "12340042",
      holder: "Max Beispiel",
      ibanLast4: "0042",
      periodFrom: "2025-12-01",
      periodTo: "2026-06-30",
    });
  });

  it("derives FX for CAD-priced sells with EUR settlement columns", () => {
    // Volksbank Depotumsatz shape for a TSX listing: price CAD, cash EUR. Invented numbers.
    const sample = [
      "Bankname;VR Bank",
      "Depotumsatzanzeige",
      "",
      "Wertpapierart; Name; WKN; Geschäftsart; Datum; Auftrags-Nr.; Stück/Nominal; Ausführungskurs; Währung; Stückzinsen in EUR; Kurswert inkl. Stückzinsen in EUR; Spesen in EUR; Steuern in EUR; Abrechnungsbetrag;",
      "Aktien; SHOPIFY INC. REG. SHARES A O.N.; A14TJP; TRANSAKTIONSART_VERKAEUFE; 15.09.2025; 1000000011; 300,00; 200,0000; CAD; 0,00; 37.200,00; 186,00; 0,00; 37.014,00;",
      "Aktien; SHOPIFY INC. REG. SHARES A O.N.; A14TJP; TRANSAKTIONSART_VERKAEUFE; 14.08.2025; 1000000012; 150,00; 180,0000; CAD; 0,00; 16.875,00; 84,00; 0,00; 16.791,00;",
      "Aktien; MICROSOFT CORP. REGISTERED SHARES DL-,00000625; 870747; TRANSAKTIONSART_KAEUFE; 03.09.2025; 1000000013; 20,00; 300,0000; EUR; 0,00; 6.000,00; 30,00; 0,00; 6.030,00;",
    ].join("\n");

    const rows = parseVolksbankCsv(sample);
    expect(rows).toHaveLength(3);

    const sellSep = rows.find((row) => row.Date === "2025-09-15");
    expect(sellSep).toMatchObject({
      Type: "Sell",
      Symbol: "A14TJP",
      WKN: "A14TJP",
      Qty: 300,
      Price: 200,
      Currency: "CAD",
    });
    expect(Number(sellSep?.["FX Rate"])).toBeCloseTo(0.62, 5);
    // Native amount + fee ≈ qty × price (CAD); small drift from FX rounding OK
    expect(
      Number(sellSep?.Amount) + Number(sellSep?.Fee) + Number(sellSep?.Tax),
    ).toBeCloseTo(300 * 200, 1);
    // Native amount × FX ≈ EUR Abrechnungsbetrag (cash source of truth)
    expect(Number(sellSep?.Amount) * Number(sellSep?.["FX Rate"])).toBeCloseTo(
      37_014,
      2,
    );
    expect(Number(sellSep?.Fee) * Number(sellSep?.["FX Rate"])).toBeCloseTo(
      186,
      2,
    );

    const sellAug = rows.find((row) => row.Date === "2025-08-14");
    expect(sellAug).toMatchObject({
      Type: "Sell",
      Qty: 150,
      Price: 180,
      Currency: "CAD",
    });
    expect(Number(sellAug?.["FX Rate"])).toBeCloseTo(0.625, 5);
    expect(
      Number(sellAug?.Amount) + Number(sellAug?.Fee) + Number(sellAug?.Tax),
    ).toBeCloseTo(150 * 180, 1);
    expect(Number(sellAug?.Amount) * Number(sellAug?.["FX Rate"])).toBeCloseTo(
      16_791,
      2,
    );

    // EUR buy unchanged (no FX column when rate is 1)
    const eurBuy = rows.find((row) => row.Date === "2025-09-03");
    expect(eurBuy).toMatchObject({
      Currency: "EUR",
      Amount: 6_030,
      Fee: 30,
    });
    expect(eurBuy?.["FX Rate"]).toBeUndefined();

    // Round-trip: audit must not exclude CAD sells
    const parsed = parseWorkbook(buildWestaraImportFromBrokerRows(rows));
    const accounts = new Set(
      parsed.accounts
        .map((account) => account.name)
        .concat(["Volksbank Depot"]),
    );
    for (const tx of parsed.transactions.filter((t) => t.symbol === "A14TJP")) {
      expect(tx.currency).toBe("CAD");
      expect(tx.fxRate).toBeGreaterThan(0.5);
      expect(tx.fxRate).toBeLessThan(0.7);
      expect(Math.abs(tx.amountEur)).toBeGreaterThan(10_000);
      const flags = auditTransactionRow(tx, accounts);
      expect(flags.some((f) => f.code.startsWith("suspicious"))).toBe(false);
      expect(flags.some((f) => f.code === "info_fx_default")).toBe(false);
    }

    // September sell: EUR net settlement preserved
    const txSep = parsed.transactions.find(
      (tx) => tx.transactionDate === "2025-09-15",
    );
    expect(txSep).toBeDefined();
    expect(Math.abs(txSep?.amountEur ?? 0)).toBeCloseTo(37_014, 1);
    expect(txSep?.feeBase).toBeCloseTo(186, 1);
  });

  it("applyVolksbankForeignCurrencySettlement covers edge cases", () => {
    const eur = applyVolksbankForeignCurrencySettlement({
      currency: "EUR",
      qty: 10,
      price: 100,
      settlementEur: 999,
      grossEur: 1000,
      feeEur: 1,
      taxEur: 0,
    });
    expect(eur).toMatchObject({
      amount: 999,
      fee: 1,
      fxRate: 1,
      currency: "EUR",
    });

    // Dividend-like: non-EUR label but no price → treat cash as EUR
    const div = applyVolksbankForeignCurrencySettlement({
      currency: "CAD",
      qty: 1000,
      price: undefined,
      settlementEur: 60,
      grossEur: 80,
      feeEur: 0,
      taxEur: 20,
    });
    expect(div.currency).toBe("EUR");
    expect(div.fxRate).toBe(1);
    expect(div.amount).toBe(60);

    // Same-currency CAD (legacy) — notional ≈ gross
    const same = applyVolksbankForeignCurrencySettlement({
      currency: "CAD",
      qty: 100,
      price: 10,
      settlementEur: 990,
      grossEur: 1000,
      feeEur: 10,
      taxEur: 0,
    });
    expect(same.currency).toBe("CAD");
    expect(same.fxRate).toBe(1);
    expect(same.amount).toBe(990);

    // Cross-currency CAD price / EUR cash
    const cross = applyVolksbankForeignCurrencySettlement({
      currency: "CAD",
      qty: 300,
      price: 200,
      settlementEur: 37_014,
      grossEur: 37_200,
      feeEur: 186,
      taxEur: 0,
    });
    expect(cross.currency).toBe("CAD");
    expect(cross.fxRate).toBeCloseTo(0.62, 5);
    expect((cross.amount ?? 0) + cross.fee + cross.tax).toBeCloseTo(
      300 * 200,
      1,
    );
    expect((cross.amount ?? 0) * cross.fxRate).toBeCloseTo(37_014, 2);
    expect(cross.notes).toMatch(/CAD→EUR/);
  });
});

describe("prepare format errors", () => {
  it("rejects excel uploads with ImportFormatError", async () => {
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    const file = new File(
      [new Uint8Array([0x50, 0x4b, 0x03, 0x04])],
      "export.xlsx",
      {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    );
    await expect(prepareBrokerImportFile(file, "auto")).rejects.toBeInstanceOf(
      ImportFormatError,
    );
  });

  it("does not force CSV parsing for non-csv when broker is other", async () => {
    const file = new File([new Uint8Array([0x00, 0x01])], "blob.bin", {
      type: "application/octet-stream",
    });
    await expect(prepareBrokerImportFile(file, "other")).rejects.toThrow(
      /broker CSV|import JSON|Supported formats/i,
    );
  });

  it("rejects Volksbank Depotbestand with a specific format error", async () => {
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    const sample = readFileSync(VOLKSBANK_DEPOTBESTAND_FIXTURE, "utf-8");
    expect(isVolksbankDepotbestandCsv(sample)).toBe(true);
    expect(isVolksbankCsv(sample)).toBe(false);
    expect(isDepotbestandFilename("Depotbestand_12340042_31.08.2026.csv")).toBe(
      true,
    );

    const file = new File([sample], "Depotbestand_12340042_31.08.2026.csv", {
      type: "text/csv",
    });
    try {
      await prepareBrokerImportFile(file, "auto");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ImportFormatError);
      expect((err as InstanceType<typeof ImportFormatError>).code).toBe(
        "depotbestandNotTrades",
      );
    }
  });

  it("does not treat Depotumsatzanzeige as Depotbestand", () => {
    const sample = readFileSync(VOLKSBANK_DEPOT_FIXTURE, "utf-8");
    expect(isVolksbankDepotbestandCsv(sample)).toBe(false);
    expect(isVolksbankCsv(sample)).toBe(true);
  });

  it("rejects a giro CSV before it can become Activity rows", async () => {
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    const csv = [
      "Buchungstag;Umsatzart;Buchungstext;Verwendungszweck;Betrag",
      "01.02.2026;Bargeldauszahlung;ATM;Karte;-50,00",
    ].join("\n");
    const file = new File([csv], "giro.csv", { type: "text/csv" });
    try {
      await prepareBrokerImportFile(file, "auto");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ImportFormatError);
      expect((err as InstanceType<typeof ImportFormatError>).code).toBe(
        "bankStatementFile",
      );
    }
  });

  it("still parses a giro as cash rows when cash mode is on", async () => {
    const csv = [
      "Buchungstag;Verwendungszweck;Betrag",
      "01.02.2026;Einkauf;-12,34",
    ].join("\n");
    const file = new File([csv], "giro.csv", { type: "text/csv" });
    const prep = await prepareBrokerImportFile(file, "other", {
      cashMode: true,
    });
    expect(prep.rowCount).toBe(1);
  });

  it("names a missing trade-type column instead of an empty file", async () => {
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    const csv = ["Date,Symbol,Amount", "2026-01-15,AAPL,10"].join("\n");
    const file = new File([csv], "trades.csv", { type: "text/csv" });
    try {
      await prepareBrokerImportFile(file, "other");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ImportFormatError);
      expect((err as InstanceType<typeof ImportFormatError>).code).toBe(
        "csvNeedsTypeColumn",
      );
    }
  });

  it("maps header-only CSV to ImportFormatError csvInvalid", async () => {
    const { ImportFormatError } = await import(
      "@/lib/captain/import/import-format-error-shared"
    );
    const file = new File(
      [new TextEncoder().encode("Date,Type,Symbol\n")],
      "empty.csv",
      { type: "text/csv" },
    );
    try {
      await prepareBrokerImportFile(file, "other");
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ImportFormatError);
      expect((err as InstanceType<typeof ImportFormatError>).code).toBe(
        "csvInvalid",
      );
    }
  });
});

describe("generic csv mapper", () => {
  it("parses English CSV with auto mapping", () => {
    const csv = [
      "Date,Type,Symbol,Name,Qty,Price,Amount,Fee,Currency",
      "2026-01-15,Buy,AAPL,Apple Inc,10,150.00,1500.00,1.00,USD",
    ].join("\n");
    const { rows, mapping } = parseGenericCsv(csv);
    expect(mapping.date).toBe("Date");
    expect(rows).toHaveLength(1);
    expect(rows[0].Symbol).toBe("AAPL");
  });

  it("does not treat a giro Umsatzart column as a trade type", () => {
    const headers = [
      "Buchungstag",
      "Umsatzart",
      "Bezeichnung Auftragskonto",
      "Betrag",
    ];
    const mapping = autoDetectColumnMapping(headers);
    expect(mapping.type).toBeUndefined();
    expect(mapping.name).toBeUndefined();
    expect(mapping.date).toBe("Buchungstag");
    expect(mapping.amount).toBe("Betrag");
  });

  it("still maps Wertpapierbezeichnung as the security name", () => {
    const mapping = autoDetectColumnMapping([
      "Datum",
      "Geschäftsart",
      "Wertpapierbezeichnung",
      "WKN",
      "Betrag",
    ]);
    expect(mapping.name).toBe("Wertpapierbezeichnung");
    expect(mapping.type).toBe("Geschäftsart");
  });

  it("skips rows with blank Type instead of defaulting to Buy", () => {
    const csv = [
      "Date,Type,Symbol,Name,Qty,Price,Amount,Fee,Currency",
      "2026-01-15,,AAPL,Apple Inc,10,150.00,1500.00,1.00,USD",
      "2026-01-16,Buy,MSFT,Microsoft,5,300.00,1500.00,1.00,USD",
    ].join("\n");
    const { rows } = parseGenericCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0].Symbol).toBe("MSFT");
    expect(rows[0].Type).toBe("Buy");
  });
});

describe("trade republic parser", () => {
  it("parses activity CSV", () => {
    const csv = [
      "Date,Time,Type,Value,Currency,FX rate,Number of shares,Asset name,ISIN,Position ID",
      "2026-01-15,10:00:00,Buy,1500.00,EUR,1.0000,10,Apple Inc,US0378331005,abc-123",
    ].join("\n");
    const rows = parseTradeRepublicCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0].Type).toBe("Buy");
    expect(rows[0].ISIN).toBe("US0378331005");
  });
});

describe("comdirect parser", () => {
  it("parses German depot CSV", () => {
    const csv = [
      "Datum;Vorgang;Wertpapiername;WKN;ISIN;Stück;Kurs;Betrag;Gebühr;Steuer;Währung",
      "15.01.2026;Kauf;Apple Inc;865985;US0378331005;10;150,00;1500,00;1,00;0,00;EUR",
    ].join("\n");
    const rows = parseComdirectCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0].Type).toBe("Buy");
    expect(rows[0].WKN).toBe("865985");
  });
});

describe("broker detect", () => {
  it("detects Volksbank CSV by filename and content", () => {
    const text =
      "Buchungstag;Geschäftsart;Wertpapierbezeichnung;ISIN\n15.01.2026;Kauf;Apple;US0378331005";
    const buffer = new TextEncoder().encode(text).buffer;
    expect(detectBrokerPreset("depot.csv", buffer)).toBe("volksbank");
  });

  it("detects Depotumsatzanzeige export", () => {
    const sample = readFileSync(VOLKSBANK_DEPOT_FIXTURE, "utf-8");
    const buffer = new TextEncoder().encode(sample).buffer;
    expect(
      detectBrokerPreset("Depotumsaetze_12340042_6.07.2026.csv", buffer),
    ).toBe("volksbank");
  });

  it("detects eToro activity CSV and does not steal Trade Republic", () => {
    const sample = readFileSync(ETORO_ACTIVITY_FIXTURE, "utf-8");
    expect(isEtoroCsv(sample)).toBe(true);
    const buffer = new TextEncoder().encode(sample).buffer;
    expect(detectBrokerPreset("etoro-account-activity.csv", buffer)).toBe(
      "etoro",
    );

    const tr = [
      "Date,Time,Type,Value,Currency,FX rate,Number of shares,Asset name,ISIN,Position ID",
      "2026-01-15,10:00:00,Buy,1500.00,EUR,1.0000,10,Apple Inc,US0378331005,abc-123",
    ].join("\n");
    expect(isEtoroCsv(tr)).toBe(false);
    expect(
      detectBrokerPreset("tr.csv", new TextEncoder().encode(tr).buffer),
    ).toBe("trade_republic");
  });
});

describe("etoro parser", () => {
  it("promotes eToro off the shell-preset fallback", () => {
    expect(isShellBrokerPreset("etoro")).toBe(false);
    expect(parseBrokerPresetId("etoro")).toBe("etoro");
    expect(isShellBrokerPreset("degiro")).toBe(true);
    expect(isShellBrokerPreset("interactive_brokers")).toBe(false);
    expect(parseBrokerPresetId("interactive_brokers")).toBe(
      "interactive_brokers",
    );
  });

  it("recognises etoro: external refs for wipe/skip", () => {
    expect(isEtoroImportExternalRef("etoro:pos:1001:open")).toBe(true);
    expect(isEtoroImportExternalRef("btc:abc:in")).toBe(false);
  });

  it("maps activity rows, keeps lev-1 crypto, and skips leverage and copy", () => {
    const sample = readFileSync(ETORO_ACTIVITY_FIXTURE, "utf-8");
    const parsed = parseEtoroCsvWithMeta(sample);
    expect(parsed.rows).toHaveLength(6);
    expect(parsed.skipped).toEqual({
      cfd: 0,
      leverage: 3,
      copy: 1,
      unmapped: 0,
    });
    expect(totalEtoroSkipped(parsed.skipped)).toBe(4);
    expect(formatEtoroParseMessage(parsed)).toMatch(/6 transactions mapped/);
    expect(formatEtoroParseMessage(parsed)).toMatch(/4 CFD\/leverage\/copy/);
    expect(parsed.rows.find((row) => row.Symbol === "BTC")).toMatchObject({
      Type: "Buy",
      Qty: 0.02,
      "External Ref": "etoro:pos:5005:open",
    });

    const byType = Object.fromEntries(
      parsed.rows.map((row) => [row.Type, row]),
    );
    expect(byType["Transfer In"]).toMatchObject({
      Date: "2026-01-02",
      Symbol: "CASH",
      Amount: 2000,
      "External Ref": etoroImportIdentity({
        kind: "cash",
        id: "2026-01-02-deposit",
        cashKind: "deposit",
        date: "2026-01-02",
        amountMinor: 200_000,
      }),
    });
    expect(
      parsed.rows.find((row) => row["External Ref"] === "etoro:pos:1001:open"),
    ).toMatchObject({
      Date: "2026-01-15",
      Symbol: "AAPL",
      Qty: 10,
      Price: 150,
      Amount: 1500,
      ISIN: "US0378331005",
    });
    expect(byType.Sell).toMatchObject({
      Date: "2026-02-20",
      Symbol: "AAPL",
      Qty: 10,
      Price: 162,
      Amount: 1620,
      "External Ref": "etoro:pos:1001:close",
    });
    expect(byType.Dividend).toMatchObject({
      Date: "2026-02-20",
      Symbol: "AAPL",
      Amount: 25,
      "External Ref": "etoro:div:1001:2026-02-20",
    });
    expect(byType["Transfer Out"]).toMatchObject({
      Date: "2026-03-01",
      Symbol: "CASH",
      Amount: 500,
      "External Ref": etoroImportIdentity({
        kind: "cash",
        id: "2026-03-01-withdrawal",
        cashKind: "withdrawal",
        date: "2026-03-01",
        amountMinor: 50_000,
      }),
    });
  });

  it("splits Closed Positions into buy + sell and skips leveraged rows", () => {
    const csv = [
      "Action,Position ID,Amount,Units,Open Date,Close Date,Leverage,Spread,Profit,Open Rate,Close Rate,Copied From,Type of Trade,Instrument,ISIN,Currency",
      "Buy,8801,2000,20,2026-01-10 09:00:00,2026-03-10 16:00:00,1,0,400,100,120,,Stocks,AAPL,US0378331005,USD",
      "Buy,8802,500,1,2026-01-11 09:00:00,2026-03-11 16:00:00,10,0,50,500,550,,CFD,GOLD,,USD",
      "Buy,8803,400,2,2026-01-12 09:00:00,2026-03-12 16:00:00,1,0,40,200,220,,CFD,GOLD,,USD",
    ].join("\n");
    const parsed = parseEtoroCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.skipped.leverage).toBe(1);
    expect(parsed.skipped.cfd).toBe(0);
    expect(parsed.rows[2]).toMatchObject({
      Type: "Buy",
      Symbol: "GOLD.CFD",
      "External Ref": "etoro:pos:8803:open",
    });
    expect(parsed.rows[0]).toMatchObject({
      Type: "Buy",
      Date: "2026-01-10",
      Symbol: "AAPL",
      Qty: 20,
      Price: 100,
      "External Ref": "etoro:pos:8801:open",
    });
    expect(parsed.rows[1]).toMatchObject({
      Type: "Sell",
      Date: "2026-03-10",
      Qty: 20,
      Price: 120,
      "External Ref": "etoro:pos:8801:close",
    });
  });

  it("round-trips through prepare and the multi-sheet import document", async () => {
    const sample = readFileSync(ETORO_ACTIVITY_FIXTURE, "utf-8");
    const csvFile = new File([sample], "etoro-account-activity.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(csvFile, "auto");
    expect(prep.broker).toBe("etoro");
    expect(prep.converted).toBe(true);
    expect(prep.rowCount).toBe(6);
    expect(prep.notice).toEqual({
      key: "etoroMappedSkipped",
      params: { count: 6, skipped: 4 },
    });

    const buffer = buildWestaraImportFromBrokerRows(
      parseEtoroCsvWithMeta(sample).rows,
    );
    const parsed = parseWorkbook(buffer);
    expect(parsed.transactions).toHaveLength(6);
    const sell = parsed.transactions.find(
      (tx) => tx.transactionType === "sell",
    );
    expect(sell?.externalRef).toBe("etoro:pos:1001:close");
    expect(sell?.importHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("throws when every row is out of scope", () => {
    const csv = [
      "Date,Type,Details,Amount,Units,Open Rate,Close Rate,Position ID,Asset type,ISIN,Leverage,Copied From",
      "2026-01-18,Open Position,GOLD,400,2,200,0,2002,CFD,,5,",
    ].join("\n");
    expect(() => parseEtoroCsvWithMeta(csv)).toThrow(/No importable eToro/);
  });
});
