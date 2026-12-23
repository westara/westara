/** Invented figures in the opening lines of each bank's export. */
import { describe, expect, it } from "vitest";

import { readBankCsvPrintedBalance } from "@/lib/captain/ai/bank-csv-printed-balance-shared";

const LAST = "2026-12-18";

function read(lines: string[], last: string | null = LAST) {
  return readBankCsvPrintedBalance(lines, ";", last);
}

describe("a balance the bank printed", () => {
  it.each([
    [
      "DKB, dated in the label",
      ['"Girokonto";"DE00"', '"Kontostand vom 21.12.2026:";"4.212,88 €"'],
      { amount: 4212.88, asOfDate: "2026-12-21" },
    ],
    [
      "DKB, EUR and a two-digit year",
      ['"Kontostand vom 21.12.26:";"5.000,01 EUR"'],
      { amount: 5000.01, asOfDate: "2026-12-21" },
    ],
    [
      "DKB card, date on its own line",
      ['"Saldo:";"-312,40 EUR";', '"Datum:";"20.12.2026";'],
      { amount: -312.4, asOfDate: "2026-12-20" },
    ],
    [
      "ING, as of the day the file was made",
      [
        "Umsatzanzeige;Datei erstellt am: 21.12.2026 10:00",
        "Zeitraum;28.11.2026 - 18.12.2026",
        "Saldo;4.212,88;EUR",
      ],
      { amount: 4212.88, asOfDate: "2026-12-21" },
    ],
    [
      "comdirect, no day: the last booking",
      [
        '"Umsätze Girokonto";"Zeitraum: 30 Tage";',
        '"Neuer Kontostand";"4.212,88 EUR";',
      ],
      { amount: 4212.88, asOfDate: LAST },
    ],
    [
      "an overdraft stays negative",
      ['"Kontostand vom 21.12.2026:";"-312,40 €"'],
      { amount: -312.4, asOfDate: "2026-12-21" },
    ],
    [
      "an empty account is a balance too",
      ["Saldo;0,00;EUR"],
      { amount: 0, asOfDate: LAST },
    ],
  ])("%s", (_name, lines, expected) => {
    expect(read(lines)).toEqual(expected);
  });

  it.each([
    ["no such line", ["IBAN;DE00", "Kontoname;Girokonto"]],
    ["the old balance", ['"Alter Kontostand";"3.000,00 EUR";']],
    ["the available amount", ['"Verfügbarer Saldo";"5.000,00 EUR";']],
    [
      "another currency in the cell",
      ['"Kontostand vom 21.12.2026:";"100,00 USD"'],
    ],
    ["another currency beside it", ["Saldo;100,00;CHF"]],
    ["no readable amount", ["Saldo;k.A.;EUR"]],
    [
      "two different balances",
      ['"Saldo:";"10,00 EUR";', '"Kontostand vom 21.12.2026:";"20,00 EUR"'],
    ],
  ])("none for %s", (_name, lines) => {
    expect(read(lines)).toBeNull();
  });

  it("none without any day to date it", () => {
    expect(read(["Saldo;4.212,88;EUR"], null)).toBeNull();
  });
});
