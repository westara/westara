/**
 * One invented month, written in the export layout of each bank.
 * Names, amounts and accounts are made up. The IBAN is an all-zero dummy.
 */
import { describe, expect, it } from "vitest";
import { parseBankCsvAmount } from "@/lib/captain/ai/bank-csv-layout-shared";
import {
  type ParseBankCsvResult,
  parseBankCsv,
} from "@/lib/captain/ai/bank-csv-parsers";
import { bankStatementIsoDay } from "@/lib/captain/ai/bank-csv-shared";
import { analyzeCsvRequestSchema } from "@/lib/validations/captain";

type Booking = {
  iso: string;
  payee: string;
  purpose: string;
  /** Signed cents, so the expected sums stay exact. */
  cents: number;
};

const HOLDER = "Alex Beispiel";
const DUMMY_IBAN = "DE00000000000000000000";

const BOOKINGS: readonly Booking[] = [
  ["2026-12-18", "Supermarkt Muster", "Einkauf", -5460],
  ["2026-12-17", "Backhaus Beispiel", "Einkauf", -475],
  ["2026-12-15", "Stadtwerke Musterstadt", "Abschlag Strom", -8900],
  ["2026-12-15", "Nina Muster", "Anteil Urlaub", 12000],
  ["2026-12-03", "Hausverwaltung Muster", "Miete Dezember", -118000],
  ["2026-12-01", "Musik Beispiel", "Abo", -1099],
  ["2026-11-30", "Muster Arbeitgeber AG", "Gehalt November", 315000],
  ["2026-11-28", "Moebelhaus Muster", "Rechnung 4711", -123456],
].map(([iso, payee, purpose, cents]) => ({
  iso: String(iso),
  payee: String(payee),
  purpose: String(purpose),
  cents: Number(cents),
}));

function dateLong(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}

function dateShort(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year?.slice(2)}`;
}

function german(cents: number): string {
  const abs = Math.abs(cents);
  const euros = String(Math.floor(abs / 100)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ".",
  );
  return `${cents < 0 ? "-" : ""}${euros},${String(abs % 100).padStart(2, "0")}`;
}

function plain(cents: number): string {
  return String(cents / 100);
}

function quoted(cells: readonly string[], delimiter = ";"): string {
  return cells.map((cell) => `"${cell}"`).join(delimiter);
}

const LAYOUTS: Record<string, { format: string; text: string }> = {
  N26: {
    format: "n26",
    text: [
      '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"',
      ...BOOKINGS.map(
        (b) =>
          `${b.iso},${b.iso},"${b.payee}",,Presentment,"${b.purpose}","Hauptkonto",${plain(b.cents)},,,`,
      ),
    ].join("\n"),
  },
  "N26 before 2024": {
    format: "n26",
    text: [
      '"Date","Payee","Account number","Transaction type","Payment reference","Amount (EUR)","Amount (Foreign Currency)","Type Foreign Currency","Exchange Rate"',
      ...BOOKINGS.map(
        (b) =>
          `"${b.iso}","${b.payee}","","MasterCard Payment","${b.purpose}","${plain(b.cents)}","","",""`,
      ),
    ].join("\n"),
  },
  Commerzbank: {
    format: "commerzbank",
    text: [
      "Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag;Währung;IBAN Kontoinhaber;Kategorie",
      ...BOOKINGS.map(
        (b) =>
          `${dateLong(b.iso)};${dateLong(b.iso)};${b.cents < 0 ? "Lastschrift" : "Gutschrift"};${b.payee} ${b.purpose};${german(b.cents)};EUR;${DUMMY_IBAN};`,
      ),
    ].join("\n"),
  },
  "Sparkasse CSV-MT940": {
    format: "sparkasse",
    text: [
      quoted([
        "Auftragskonto",
        "Buchungstag",
        "Valutadatum",
        "Buchungstext",
        "Verwendungszweck",
        "Beguenstigter/Zahlungspflichtiger",
        "Kontonummer",
        "BLZ",
        "Betrag",
        "Waehrung",
        "Info",
      ]),
      ...BOOKINGS.map((b) =>
        quoted([
          DUMMY_IBAN,
          dateShort(b.iso),
          dateShort(b.iso),
          "FOLGELASTSCHRIFT",
          b.purpose,
          b.payee,
          "",
          "",
          german(b.cents),
          "EUR",
          "Umsatz gebucht",
        ]),
      ),
    ].join("\r\n"),
  },
  "Sparkasse CSV-CAMT": {
    format: "sparkasse",
    text: [
      quoted([
        "Auftragskonto",
        "Buchungstag",
        "Valutadatum",
        "Buchungstext",
        "Verwendungszweck",
        "Glaeubiger ID",
        "Mandatsreferenz",
        "Kundenreferenz (End-to-End)",
        "Sammlerreferenz",
        "Lastschrift Ursprungsbetrag",
        "Auslagenersatz Ruecklastschrift",
        "Beguenstigter/Zahlungspflichtiger",
        "Kontonummer/IBAN",
        "BIC (SWIFT-Code)",
        "Betrag",
        "Waehrung",
        "Info",
      ]),
      ...BOOKINGS.map((b) =>
        quoted([
          DUMMY_IBAN,
          dateShort(b.iso),
          dateShort(b.iso),
          "FOLGELASTSCHRIFT",
          b.purpose,
          "",
          "",
          "",
          "",
          "",
          "",
          b.payee,
          "",
          "",
          german(b.cents),
          "EUR",
          "Umsatz gebucht",
        ]),
      ),
    ].join("\r\n"),
  },
  DKB: {
    format: "dkb",
    text: [
      quoted(["Girokonto", DUMMY_IBAN]),
      '""',
      quoted(["Kontostand vom 21.12.2026:", "4.212,88 €"]),
      '""',
      quoted([
        "Buchungsdatum",
        "Wertstellung",
        "Status",
        "Zahlungspflichtige*r",
        "Zahlungsempfänger*in",
        "Verwendungszweck",
        "Umsatztyp",
        "IBAN",
        "Betrag (€)",
        "Gläubiger-ID",
        "Mandatsreferenz",
        "Kundenreferenz",
      ]),
      ...BOOKINGS.map((b) =>
        quoted([
          dateShort(b.iso),
          dateShort(b.iso),
          "Gebucht",
          b.cents < 0 ? HOLDER : b.payee,
          b.cents < 0 ? b.payee : HOLDER,
          b.purpose,
          b.cents < 0 ? "Ausgang" : "Eingang",
          "",
          german(b.cents),
          "",
          "",
          "",
        ]),
      ),
    ].join("\n"),
  },
  ING: {
    format: "ing",
    text: [
      "Umsatzanzeige;Datei erstellt am: 21.12.2026 10:00",
      "",
      `IBAN;${DUMMY_IBAN}`,
      "Kontoname;Girokonto",
      "Bank;ING",
      `Kunde;${HOLDER}`,
      "Zeitraum;28.11.2026 - 18.12.2026",
      "Saldo;4.212,88;EUR",
      "",
      "Sortierung;Datum absteigend",
      "",
      "In der CSV-Datei finden Sie alle bereits gebuchten Umsätze.",
      "",
      "Buchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung",
      ...BOOKINGS.map(
        (b) =>
          `${dateLong(b.iso)};31.12.2026;${b.payee};Lastschrift;${b.purpose};4.212,88;EUR;${german(b.cents)};EUR`,
      ),
    ].join("\r\n"),
  },
  comdirect: {
    format: "comdirect",
    text: [
      ";",
      '"Umsätze Girokonto";"Zeitraum: 30 Tage";',
      '"Neuer Kontostand";"4.212,88 EUR";',
      "",
      '"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";',
      ...BOOKINGS.map(
        (b) =>
          `"${dateLong(b.iso)}";"${dateLong(b.iso)}";"Lastschrift / Belastung";"Auftraggeber: ${b.payee} Buchungstext: ${b.purpose}";"${german(b.cents)}";`,
      ),
      "",
      '"Alter Kontostand";"3.000,00 EUR";',
    ].join("\n"),
  },
};

function signedCents(result: ParseBankCsvResult): number[] {
  return result.transactions.map((tx) =>
    Math.round((tx.flow === "expense" ? -tx.amount : tx.amount) * 100),
  );
}

describe.each(Object.entries(LAYOUTS))("%s export", (_bank, layout) => {
  const result = parseBankCsv(layout.text);

  it("names the bank", () => {
    expect(result.format).toBe(layout.format);
  });

  it("reads every booking with its exact signed amount", () => {
    expect(signedCents(result)).toEqual(BOOKINGS.map((b) => b.cents));
    expect(result.issue).toBeUndefined();
    expect(result.unreadRowCount ?? 0).toBe(0);
  });

  it("reads the booking day of every line", () => {
    expect(
      result.transactions.map((tx) => bankStatementIsoDay(tx.date)),
    ).toEqual(BOOKINGS.map((b) => b.iso));
  });

  it("names the other party on both sides, never the account holder", () => {
    result.transactions.forEach((tx, i) => {
      expect(tx.description).toContain(BOOKINGS[i]?.payee);
      expect(tx.description).not.toContain(HOLDER);
    });
  });
});

describe("a file that needs care", () => {
  const dkb = LAYOUTS.DKB?.text ?? "";

  it("leaves out bookings the bank has only announced", () => {
    const pending = quoted([
      "21.12.26",
      "",
      "Vorgemerkt",
      HOLDER,
      "Tankstelle Muster",
      "",
      "Ausgang",
      "",
      "-60,00",
      "",
      "",
      "",
    ]);
    const result = parseBankCsv(`${dkb}\n${pending}`);
    expect(signedCents(result)).toEqual(BOOKINGS.map((b) => b.cents));
    expect(result.pendingRowCount).toBe(1);
    expect(result.unreadRowCount ?? 0).toBe(0);
  });

  it("counts a dated line without a readable amount", () => {
    const broken = quoted([
      "21.12.26",
      "21.12.26",
      "Gebucht",
      HOLDER,
      "Tankstelle Muster",
      "",
      "Ausgang",
      "",
      "",
      "",
      "",
      "",
    ]);
    const result = parseBankCsv(`${dkb}\n${broken}`);
    expect(result.transactions).toHaveLength(BOOKINGS.length);
    expect(result.unreadRowCount).toBe(1);
  });

  it("does not mix a second account's list into the first", () => {
    const card = [
      '"Umsätze Visa-Karte (Kreditkarte)";"Zeitraum: 30 Tage";',
      '"Buchungstag";"Umsatztag";"Vorgang";"Referenz";"Buchungstext";"Umsatz in EUR";',
      '"10.12.2026";"09.12.2026";"Visa-Umsatz";"000";"Kino Beispiel";"-18,00";',
      '"11.12.2026";"10.12.2026";"Visa-Umsatz";"001";"Hotel Beispiel";"-99,00";',
    ].join("\n");
    const result = parseBankCsv(`${LAYOUTS.comdirect?.text}\n${card}`);
    expect(signedCents(result)).toEqual(BOOKINGS.map((b) => b.cents));
    expect(result.otherListRowCount).toBe(2);
  });
});

describe("a file that cannot be read says why", () => {
  it.each([
    ["", "empty"],
    ["Hallo Welt\nkein Kontoauszug", "no_table"],
    [
      "Buchungstag;Empfänger;Verwendungszweck\n18.12.2026;Supermarkt Muster;Einkauf",
      "no_amount",
    ],
    [
      "Empfänger;Verwendungszweck;Betrag\nSupermarkt Muster;Einkauf;-54,60",
      "no_date",
    ],
    ["Buchungstag;Empfänger;Betrag", "no_rows"],
    [
      "Buchungstag;Empfänger;Betrag\n18.12.2026;Supermarkt Muster;k.A.",
      "no_amount_values",
    ],
  ] as const)("%j → %s", (text, code) => {
    const result = parseBankCsv(text);
    expect(result.transactions).toEqual([]);
    expect(result.issue?.code).toBe(code);
  });

  it("offers the column names only, never a booking or an account number", () => {
    const missing = parseBankCsv(
      `Girokonto;${DUMMY_IBAN}\nBuchungstag;Empfänger;Verwendungszweck\n18.12.2026;Supermarkt Muster;Einkauf`,
    );
    expect(missing.issue?.columns).toEqual([
      "Buchungstag",
      "Empfänger",
      "Verwendungszweck",
    ]);

    const headerless = parseBankCsv(
      `18.12.2026;Supermarkt Muster;${DUMMY_IBAN};-54,60\n17.12.2026;Backhaus Beispiel;${DUMMY_IBAN};-4,75`,
    );
    expect(headerless.issue?.code).toBe("no_table");
    expect(headerless.issue?.columns).toEqual([]);
  });
});

describe("amounts", () => {
  it.each([
    ["-54,60", -54.6],
    ["1.234,56", 1234.56],
    ["-1.234.567,89 €", -1234567.89],
    ["1.234", 1234],
    ["54.60", 54.6],
    ["-1,234.56", -1234.56],
    ["54,60-", -54.6],
    ["\u221254,60", -54.6],
    ["(54,60)", -54.6],
    ["0,00", 0],
    ["+12", 12],
  ])("German export %s", (raw, value) => {
    expect(parseBankCsvAmount(raw, "grouping")).toBe(value);
  });

  it.each([
    ["-54.6", -54.6],
    ["1.234", 1.234],
    ["1,234.56", 1234.56],
    ["1.234,56", 1234.56],
    ["-54,60", -54.6],
    ["1234567.89", 1234567.89],
  ])("other export %s", (raw, value) => {
    expect(parseBankCsvAmount(raw, "decimal")).toBe(value);
  });

  it.each(["", "k.A.", "EUR", "-"])("no amount in %j", (raw) => {
    expect(parseBankCsvAmount(raw, "grouping")).toBeNull();
  });
});

it("the analyze request accepts every bank by name", () => {
  const formats = [
    ...Object.values(LAYOUTS).map((layout) => layout.format),
    "deutsche-bank",
    "postbank",
  ];
  for (const format of formats) {
    const parsed = analyzeCsvRequestSchema.safeParse({
      year: 2026,
      month: 12,
      format,
      transactions: [
        {
          id: "a",
          date: "18.12.2026",
          description: "Muster",
          amount: 1,
          currency: "EUR",
          flow: "expense",
        },
      ],
    });
    expect(parsed.success, format).toBe(true);
  }
});

it("the analyze request still rejects an unknown format", () => {
  const parsed = analyzeCsvRequestSchema.safeParse({
    year: 2026,
    month: 12,
    format: "deutsche-postbank",
    transactions: [
      {
        id: "a",
        date: "18.12.2026",
        description: "Muster",
        amount: 1,
        currency: "EUR",
        flow: "expense",
      },
    ],
  });
  expect(parsed.success).toBe(false);
});

it("carries the balance only where the bank prints one", () => {
  const balances = Object.fromEntries(
    Object.entries(LAYOUTS).map(([bank, { text }]) => [
      bank,
      parseBankCsv(text).printedBalance ?? null,
    ]),
  );
  expect(balances).toMatchObject({
    DKB: { amount: 4212.88, asOfDate: "2026-12-21" },
    ING: { amount: 4212.88, asOfDate: "2026-12-21" },
    comdirect: { amount: 4212.88, asOfDate: "2026-12-18" },
    N26: null,
  });
  const without = Object.entries(balances).filter(([, value]) => !value);
  expect(without.map(([bank]) => bank)).not.toContain("DKB");
  expect(Object.values(balances).filter(Boolean)).toHaveLength(3);
});
