import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import {
  classifyImportFile,
  classifyImportFileFromFile,
  detectImportFileLane,
  detectImportFileLaneFromFile,
} from "@/lib/captain/import/import-lane-sniff-shared";

const depotFixture = readFileSync(
  join(import.meta.dirname, "fixtures/volksbank-depot-sample.csv"),
  "utf8",
);

describe("detectImportFileLane", () => {
  it("keeps a giro file that also has an ISIN column on the cash door", () => {
    expect(
      detectImportFileLane(
        "umsaetze.csv",
        "Buchungstag;Umsatzart;Verwendungszweck;Betrag;ISIN\n01.02.2026;Lastschrift;REWE;-12,34;",
      ),
    ).toBe("cash");
  });

  it("treats a giro export as a bank statement", () => {
    const csv = [
      "Bezeichnung Auftragskonto;IBAN Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag",
      "Giro;DE89370400440532013000;01.02.2026;REWE;Lastschrift;Einkauf;-12,34",
    ].join("\n");
    expect(detectImportFileLane("umsaetze.csv", csv)).toBe("cash");
  });

  it("treats Umsatzart without a payee column as a bank statement", () => {
    const csv = [
      "Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag",
      "01.02.2026;01.02.2026;Bargeldauszahlung;ATM;-50,00",
    ].join("\n");
    expect(detectImportFileLane("giro.csv", csv)).toBe("cash");
  });

  it("treats a comdirect giro export with opening lines as a bank statement", () => {
    const csv = [
      ";",
      '"Umsätze Girokonto";"Zeitraum: 30 Tage";',
      '"Neuer Kontostand";"4.212,88 EUR";',
      "",
      '"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";',
      '"18.12.2026";"18.12.2026";"Lastschrift";"Auftraggeber: Muster";"-54,60";',
    ].join("\n");
    expect(detectImportFileLane("umsaetze.csv", csv)).toBe("cash");
  });

  it("treats CAMT XML as a bank statement", () => {
    const xml = `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08"></Document>`;
    expect(detectImportFileLane("statement.xml", xml)).toBe("cash");
  });

  it("treats a named CAMT zip as a bank statement", () => {
    expect(detectImportFileLane("CAMT.052.zip", "")).toBe("cash");
  });

  it("treats a giro zip as a bank statement and a depot zip as broker activity", () => {
    expect(detectImportFileLane("Umsätze.zip", "")).toBe("cash");
    expect(detectImportFileLane("Umsa\u0308tze.zip", "")).toBe("cash");
    expect(detectImportFileLane("Auszüge.zip", "")).toBe("cash");
    expect(detectImportFileLane("Depotumsätze.zip", "")).toBe("portfolio");
    expect(detectImportFileLane("Wertpapierumsätze.zip", "")).toBeNull();
  });

  it("leaves a plain zip alone", () => {
    expect(detectImportFileLane("archive.zip", "")).toBeNull();
  });

  it("treats a depot export as broker activity", () => {
    expect(detectImportFileLane("Depotumsaetze.csv", depotFixture)).toBe(
      "portfolio",
    );
  });

  it("treats a Comdirect trade file as broker activity", () => {
    const csv = [
      "Datum;Vorgang;Wertpapiername;WKN;ISIN;Stück;Kurs;Betrag",
      "15.01.2026;Kauf;Apple Inc;865985;US0378331005;10;150,00;1500,00",
    ].join("\n");
    expect(detectImportFileLane("comdirect.csv", csv)).toBe("portfolio");
  });

  it("leaves a generic broker CSV on the chosen door", () => {
    const csv = [
      "Date,Type,Symbol,Name,Qty,Price,Amount",
      "2026-01-15,Buy,AAPL,Apple Inc,10,150.00,1500.00",
    ].join("\n");
    expect(detectImportFileLane("trades.csv", csv)).toBeNull();
  });

  it("treats Westara import JSON as broker activity", () => {
    const json = `{"schema":"westara.import","version":1,"sheets":{}}`;
    expect(detectImportFileLane("westara-import.json", json)).toBe("portfolio");
  });

  it("does not sniff spreadsheets", () => {
    expect(detectImportFileLane("book.xlsx", "Buchungstag;Betrag")).toBeNull();
  });

  it("detects N26, Wise, Revolut, and Soll/Haben bank CSVs as cash", () => {
    expect(
      detectImportFileLane(
        "n26.csv",
        "Booking Date,Value Date,Partner Name,Partner Iban,Type,Payment Reference,Account Name,Amount (EUR)\n2026-02-01,2026-02-01,REWE,,Debit,Groceries,Main,-24.50",
      ),
    ).toBe("cash");
    expect(
      detectImportFileLane(
        "wise.csv",
        "TransferWise ID,Date,Amount,Currency,Description,Payment Reference,Running Balance\nTRANSFER-1,01-02-2026,-15.00,EUR,Coffee,,1200.00",
      ),
    ).toBe("cash");
    expect(
      detectImportFileLane(
        "revolut.csv",
        "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,Current,2026-02-01,2026-02-01,Cafe,-4.50,0,EUR,COMPLETED,100.00",
      ),
    ).toBe("cash");
    expect(
      detectImportFileLane(
        "sparkasse.csv",
        "Wertstellung;Umsatz;Saldo\n01.02.2026;-15,00;1200,00",
      ),
    ).toBe("cash");
  });

  it("detects Robinhood EU activity CSV as portfolio", () => {
    const csv = [
      "Transaction Date,Type,Asset,Quantity,Amount,Price,Fee,Fiat Currency,Fee Currency",
      "2026-03-20 09:30:00,buy,BTC,0.02,1400,70000,1.50,EUR,EUR",
    ].join("\n");
    expect(detectImportFileLane("robinhood-eu.csv", csv)).toBe("portfolio");
  });
});

describe("classifyImportFile / classifyImportFileFromFile", () => {
  it("routes generic broker trade CSVs to portfolio automatically", () => {
    const csv = [
      "Date,Type,Symbol,Name,Qty,Price,Amount,Fee,Currency,External Ref",
      "2026-01-15,Buy,E2ECSV,E2E Generic Co,4,25.00,100.00,0.00,EUR,e2e-csv-1",
    ].join("\n");
    expect(classifyImportFile("trades.csv", csv)).toEqual({
      kind: "lane",
      lane: "portfolio",
    });
  });

  it("marks minimal ambiguous CSVs as ambiguous so the UI can ask cleanly", () => {
    const csv = "Date,Description,Amount\n2026-01-15,Transfer,-50.00";
    expect(classifyImportFile("export.csv", csv)).toEqual({
      kind: "ambiguous",
    });
  });

  it("returns tailored unsupported guidance for PDF, spreadsheets, and images", () => {
    expect(classifyImportFile("Kontoauszug.pdf", "")).toEqual({
      kind: "unsupported",
      reason: "pdf",
    });
    expect(classifyImportFile("statement.csv", "%PDF-1.7\n...")).toEqual({
      kind: "unsupported",
      reason: "pdf",
    });
    expect(classifyImportFile("portfolio.xlsx", "")).toEqual({
      kind: "unsupported",
      reason: "spreadsheet",
    });
    expect(classifyImportFile("budget.numbers", "")).toEqual({
      kind: "unsupported",
      reason: "spreadsheet",
    });
    expect(classifyImportFile("receipt.png", "")).toEqual({
      kind: "unsupported",
      reason: "other",
    });
    expect(classifyImportFile("random.xml", "<root><item /></root>")).toEqual({
      kind: "unsupported",
      reason: "other",
    });
    expect(classifyImportFile("notes.txt", "hello world\njust notes")).toEqual({
      kind: "unsupported",
      reason: "other",
    });
  });

  it("sniffs generically named ZIP archives by inspecting their entries", async () => {
    const camtBytes = zipSync({
      "statement-01.xml": strToU8(
        '<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"></Document>',
      ),
    });
    const camtZip = new File([Uint8Array.from(camtBytes)], "download.zip", {
      type: "application/zip",
    });
    expect(await classifyImportFileFromFile(camtZip)).toEqual({
      kind: "lane",
      lane: "cash",
    });
    expect(await detectImportFileLaneFromFile(camtZip)).toBe("cash");

    const fakeXlsxBytes = zipSync({
      "[Content_Types].xml": strToU8("<Types />"),
      "xl/workbook.xml": strToU8("<workbook />"),
    });
    const fakeXlsxZip = new File(
      [Uint8Array.from(fakeXlsxBytes)],
      "renamed.zip",
      { type: "application/zip" },
    );
    expect(await classifyImportFileFromFile(fakeXlsxZip)).toEqual({
      kind: "unsupported",
      reason: "spreadsheet",
    });

    const zippedBrokerCsvBytes = zipSync({
      "comdirect.csv": strToU8(
        "Datum;Vorgang;Wertpapiername;WKN;ISIN;Stück;Kurs;Betrag\n15.01.2026;Kauf;Apple;865985;US0378331005;10;150,00;1500,00",
      ),
    });
    const zippedBrokerCsv = new File(
      [Uint8Array.from(zippedBrokerCsvBytes)],
      "Depotumsätze.zip",
      { type: "application/zip" },
    );
    expect(await classifyImportFileFromFile(zippedBrokerCsv)).toEqual({
      kind: "unsupported",
      reason: "other",
    });
  });
});
