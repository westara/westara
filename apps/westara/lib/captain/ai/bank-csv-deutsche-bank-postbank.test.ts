/**
 * Deutsche Bank / Postbank export, written from public format descriptions.
 * Unverified until tested with a real export. Names and accounts are invented.
 */
import { describe, expect, it } from "vitest";
import { BANK_CSV_UNVERIFIED_FORMATS } from "@/lib/captain/ai/bank-csv-deutsche-bank-postbank-shared";
import { normalizeHeader } from "@/lib/captain/ai/bank-csv-layout-shared";
import {
  detectBankFormat,
  parseBankCsv,
} from "@/lib/captain/ai/bank-csv-parsers";

// Public documentation example IBAN (valid checksum), not a real account.
const OWN_IBAN = "DE89370400440532013000";

const CURRENT_HEADER =
  "Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN / Kontonummer;BIC;Kundenreferenz;Mandatsreferenz;Gläubiger ID;Fremde Gebühren;Betrag;Abweichender Empfänger;Anzahl der Aufträge;Anzahl der Schecks;Soll;Haben;Währung";
const OLD_HEADER =
  "Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN;BIC;Kundenreferenz;Mandatsreferenz ;Gläubiger ID;Fremde Gebühren;Betrag;Abweichender Empfänger;Abweichender Auftraggeber;Anzahl der Aufträge;Anzahl der Schecks;Soll;Haben;Währung";

function preamble(accountName: string): string[] {
  return [
    "Umsätze",
    "Konto;Filial-/Kontonummer;IBAN;Währung",
    `${accountName};123/4567890;${OWN_IBAN};EUR`,
    "",
    "1.3.2025 - 31.3.2025",
    "Letzter Kontostand;;;;1.000,5;EUR",
    "Vorgemerkte und noch nicht gebuchte Umsätze sind nicht Bestandteil dieser Übersicht.",
  ];
}

// date, type, payee, purpose, betrag, soll, haben
function currentRow(
  date: string,
  type: string,
  payee: string,
  purpose: string,
  betrag: string,
): string {
  const soll = betrag.startsWith("-") ? betrag : "";
  const haben = betrag.startsWith("-") ? "" : betrag;
  return `${date};${date};${type};${payee};${purpose};DE00000000000000000000;BIC00000;;;;;${betrag};;;;${soll};${haben};EUR`;
}

const CURRENT_ROWS = [
  currentRow(
    "31.3.2025",
    "Gutschrift",
    "Muster Arbeitgeber AG",
    "Gehalt",
    "750",
  ),
  currentRow(
    "5.3.2025",
    "Kartenzahlung",
    "Supermarkt Muster",
    "Einkauf",
    "-12,9",
  ),
  currentRow(
    "1.3.2025",
    "Überweisung",
    "Moebelhaus Muster",
    "Rechnung 4711",
    "-1.234,56",
  ),
];
const FOOTER = "Kontostand;31.3.2025;;;-496,96;EUR";

function currentFile(accountName: string): string {
  return `﻿${[...preamble(accountName), CURRENT_HEADER, ...CURRENT_ROWS, FOOTER].join("\n")}\n`;
}

describe("Deutsche Bank / Postbank CSV (unverified)", () => {
  it("flags both profiles unverified", () => {
    expect(BANK_CSV_UNVERIFIED_FORMATS).toEqual(["deutsche-bank", "postbank"]);
  });

  it("reads the current layout with a Postbank account name", () => {
    const r = parseBankCsv(currentFile("Postbank Business Giro"));
    expect(r.format).toBe("postbank");
    expect(r.errors).toEqual([]);
    expect(r.unreadRowCount).toBeUndefined();
    expect(
      r.transactions.map((t) => [t.date, t.flow, t.amount, t.description]),
    ).toEqual([
      ["31.03.2025", "income", 750, expect.any(String)],
      ["05.03.2025", "expense", 12.9, expect.any(String)],
      ["01.03.2025", "expense", 1234.56, expect.any(String)],
    ]);
    expect(r.transactions[1]?.description).toContain("Supermarkt Muster");
  });

  it("takes the own IBAN from the preamble and the closing balance from the footer", () => {
    const r = parseBankCsv(currentFile("Postbank Business Giro"));
    expect(r.statement?.iban).toBe(OWN_IBAN);
    expect(r.statement?.accountName).toBe("Postbank Business Giro");
    // "Letzter Kontostand" (opening, 1.000,5) must not be reported.
    expect(r.printedBalance).toEqual({
      amount: -496.96,
      asOfDate: "2025-03-31",
    });
  });

  it("calls any other account name Deutsche Bank", () => {
    const r = parseBankCsv(currentFile("Giro Aktiv"));
    expect(r.format).toBe("deutsche-bank");
    expect(r.transactions).toHaveLength(3);
  });

  it("reads the older layout from Soll and Haben when Betrag is empty", () => {
    const row = (d: string, payee: string, soll: string, haben: string) =>
      `${d};${d};Überweisung;${payee};Test;DE00000000000000000000;;;;;;;;;;;${soll};${haben};EUR`;
    const text = [
      "Umsätze Girokonto;Zeitraum: 01.03.2024 - 31.03.2024;Kundennummer: 0000000",
      "",
      OLD_HEADER,
      row("28.03.2024", "Muster Arbeitgeber AG", "", "2.500,00"),
      row("12.03.2024", "Backhaus Beispiel", "-54,00", ""),
    ].join("\n");
    const r = parseBankCsv(text);
    expect(r.format).toBe("deutsche-bank");
    expect(r.transactions.map((t) => [t.flow, t.amount])).toEqual([
      ["income", 2500],
      ["expense", 54],
    ]);
    expect(r.statement).toBeNull();
  });

  it("leaves rows unreadable when Soll and Haben disagree or are missing", () => {
    const row = (betrag: string, soll: string, haben: string) =>
      `2.3.2025;2.3.2025;Überweisung;Muster;Test;DE00000000000000000000;;;;;;${betrag};;;;${soll};${haben};EUR`;
    const text = [
      ...preamble("Giro"),
      CURRENT_HEADER,
      row("", "-5,00", "5,00"), // both filled
      row("", "", ""), // nothing filled
      row("5,00", "-5,00", ""), // Betrag against split
      row("-3,00", "", ""), // Betrag only: fine
    ].join("\n");
    const r = parseBankCsv(text);
    expect(r.transactions.map((t) => [t.flow, t.amount])).toEqual([
      ["expense", 3],
    ]);
    expect(r.unreadRowCount).toBe(3);
  });

  describe("near-miss headers stay on the old behaviour", () => {
    const variants: Record<string, (h: string) => string> = {
      "missing Haben": (h) => h.replace(";Haben", ""),
      "Begünstigter alone": (h) =>
        h.replace("Begünstigter / Auftraggeber", "Begünstigter"),
      "Wertstellung instead of Wert": (h) =>
        h.replace(";Wert;", ";Wertstellung;"),
      "missing Soll": (h) => h.replace(";Soll", ""),
      "renamed Umsatzart": (h) => h.replace("Umsatzart", "Buchungsart"),
    };
    for (const [name, change] of Object.entries(variants)) {
      it(name, () => {
        const header = change(CURRENT_HEADER);
        const headers = header.split(";").map(normalizeHeader);
        expect(detectBankFormat(headers)).toBe("commerzbank");
        const r = parseBankCsv(
          [...preamble("Postbank Giro"), header, ...CURRENT_ROWS].join("\n"),
        );
        expect(r.format).toBe("commerzbank");
        expect(r.statement ?? null).toBeNull();
      });
    }
  });
});
