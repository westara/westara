/**
 * Deterministic synthetic statement-import fixtures (plan v2 §3 + Desk (b)).
 * Shapes are counts and multiplicities only — never real files.
 * Synthetic data only: IBANs `DEcc 0000 0000 0000 0000 NN` (bank code
 * 00000000, computed mod97 check digits `cc`, #360 S3-16/S3-20), payees
 * `SYNTH-NNN`, refs `REFnnnnnn`, dates in 2023. No randomness.
 */

import type {
  BankCsvDupImpactRow,
  CrossAccountImportExisting,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import {
  bankCsvImportHashAliases,
  generateImportHash,
} from "@/lib/captain/ai/bank-csv-types-shared";

export const FIXTURE_NOW = "2023-12-01T09:00:00.000Z";

export const SYNTH_ACCOUNTS = {
  ogGiro: {
    id: "00000000-0000-4000-8000-000000000001",
    name: "SYNTH OG Giro",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    iban: "DE09 0000 0000 0000 0000 01",
    userId: "00000000-0000-4000-8000-0000000000a1",
  },
  mgGiro: {
    id: "00000000-0000-4000-8000-000000000002",
    name: "SYNTH MG Giro",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    iban: "DE79 0000 0000 0000 0000 02",
    userId: "00000000-0000-4000-8000-0000000000a2",
  },
  vv: {
    id: "00000000-0000-4000-8000-000000000003",
    name: "SYNTH VV",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    iban: "DE52 0000 0000 0000 0000 03",
    userId: "00000000-0000-4000-8000-0000000000a1",
  },
  ogCard: {
    id: "00000000-0000-4000-8000-000000000004",
    name: "SYNTH OG Kreditkarte",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    iban: "DE25 0000 0000 0000 0000 04",
    userId: "00000000-0000-4000-8000-0000000000a1",
  },
  mgCard: {
    id: "00000000-0000-4000-8000-000000000005",
    name: "SYNTH MG Kreditkarte",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    iban: "DE95 0000 0000 0000 0000 05",
    userId: "00000000-0000-4000-8000-0000000000a2",
  },
} as const;

export type SynthAccountKey = keyof typeof SYNTH_ACCOUNTS;

/** How a stored row was written. */
export type StoredForm =
  /** CAMT servicer, `ref:servicer:` (this PR). */
  | "new"
  /** CAMT servicer saved before this PR: plain `ref:` (today's real ledger). */
  | "legacy"
  /** Holen / Open Banking. */
  | "holen"
  /** Manual booking (no hash). */
  | "manual";

export type FixtureLedgerRow = CrossAccountImportExisting & {
  payee: string;
};

export type ImportFixture = {
  id: string;
  account: SynthAccountKey;
  rows: BankCsvDupImpactRow[];
  ledger: FixtureLedgerRow[];
  /** Bargeld (H1) context for this fixture. */
  h1: {
    statementDate: string;
    closing: number;
    /** Stored opening snapshot date on the account (server guard). */
    storedOpeningAsOf: string | null;
    /** Per-account pref for this account. */
    pref: boolean | null;
  };
};

const pad = (n: number, width: number) => String(n).padStart(width, "0");

/** Shared soft key of F6/F7: one date and amount on MG Card. */
export const SHARED_KEY = { date: "2023-08-18", amount: 4.38 } as const;

/**
 * File line `n` (1-based). Unique date/amount/payee/ref per `n` unless the
 * line sits on the shared key. CAMT servicer ref by default.
 */
export function synthLine(
  n: number,
  opts?: { sharedKey?: boolean; refless?: boolean },
): BankCsvDupImpactRow {
  const shared = opts?.sharedKey === true;
  const day = 1 + (n % 28);
  return {
    date: shared ? SHARED_KEY.date : `2023-08-${pad(day, 2)}`,
    amount: shared ? SHARED_KEY.amount : Number((10 + n * 0.17).toFixed(2)),
    description: `SYNTH-${pad(n, 3)} Lastschrift`,
    flow: "expense",
    category: "Sonstiges",
    ...(opts?.refless
      ? {}
      : { ref: `REF${pad(n, 6)}`, refSource: "servicer" as const }),
  };
}

/** Hash a line would be stored under for a given form. */
export function storedHashFor(
  line: BankCsvDupImpactRow,
  accountId: string,
  form: StoredForm,
): string | null {
  if (form === "manual") return null;
  if (form === "holen") {
    return `bankais:synth:${accountId}:${line.date}:${line.ref ?? line.description}`;
  }
  const hash = generateImportHash({
    date: line.date,
    amount: line.amount,
    description: line.hashDescription || line.description,
    flow: line.flow,
    ref: line.ref,
    refSource: line.refSource,
    occurrence: line.occurrence,
    accountKeyScope: accountId,
  });
  if (form === "new") return hash;
  return bankCsvImportHashAliases(hash)[0] ?? hash;
}

export function storedRow(
  line: BankCsvDupImpactRow,
  accountId: string,
  form: StoredForm,
  extra?: Partial<FixtureLedgerRow>,
): FixtureLedgerRow {
  return {
    date: line.date,
    amount: line.amount,
    flow: line.flow,
    accountId,
    importHash: storedHashFor(line, accountId, form),
    cleared: false,
    splitRole: null,
    payee: line.description,
    ...extra,
  };
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n++) out.push(n);
  return out;
}

const STATEMENT_DATE = "2023-08-31";

function simple(input: {
  id: string;
  account: SynthAccountKey;
  missing: number;
  h1: ImportFixture["h1"];
}): ImportFixture {
  const accountId = SYNTH_ACCOUNTS[input.account].id;
  const rows = range(1, 150).map((n) => synthLine(n));
  const stored = rows.slice(input.missing);
  return {
    id: input.id,
    account: input.account,
    rows,
    ledger: stored.map((line) => storedRow(line, accountId, "new")),
    h1: input.h1,
  };
}

/** F1: OG Giro, all 150 stored. */
export function fixtureF1(): ImportFixture {
  return simple({
    id: "F1",
    account: "ogGiro",
    missing: 0,
    h1: {
      statementDate: STATEMENT_DATE,
      closing: 1200,
      storedOpeningAsOf: STATEMENT_DATE,
      pref: null,
    },
  });
}

/**
 * F2: OG Giro file, 150 lines. 129 stored on OG Giro, 2 truly new, 19 sit
 * on another own account (MG Giro) — F2a — or were moved to OG Giro — F2b.
 */
function fixtureF2(onOgGiro: boolean): ImportFixture {
  const og = SYNTH_ACCOUNTS.ogGiro.id;
  const mg = SYNTH_ACCOUNTS.mgGiro.id;
  const rows = range(1, 150).map((n) => synthLine(n));
  const ledger: FixtureLedgerRow[] = [];
  rows.forEach((line, index) => {
    if (index < 2) return; // 2 truly new
    if (index < 21) {
      // The 19: Holen rows (own refs unknown) on MG Giro or OG Giro.
      ledger.push(storedRow(line, onOgGiro ? og : mg, "holen"));
      return;
    }
    ledger.push(storedRow(line, og, "new"));
  });
  return {
    id: onOgGiro ? "F2b" : "F2a",
    account: "ogGiro",
    rows,
    ledger,
    h1: {
      statementDate: STATEMENT_DATE,
      closing: 900,
      storedOpeningAsOf: null,
      pref: null,
    },
  };
}

export const fixtureF2a = () => fixtureF2(false);
export const fixtureF2b = () => fixtureF2(true);

/** F3: VV, 1 missing; stored snapshot newer than the statement (stale). */
export function fixtureF3(): ImportFixture {
  return simple({
    id: "F3",
    account: "vv",
    missing: 1,
    h1: {
      statementDate: STATEMENT_DATE,
      closing: 16.85,
      storedOpeningAsOf: "2023-09-15",
      pref: true,
    },
  });
}

/** F4: VV, 1 missing; stored snapshot older, pref true → ON. */
export function fixtureF4(): ImportFixture {
  return simple({
    id: "F4",
    account: "vv",
    missing: 1,
    h1: {
      statementDate: STATEMENT_DATE,
      closing: 16.85,
      storedOpeningAsOf: "2023-07-31",
      pref: true,
    },
  });
}

/** F5: OG Card, 2 missing. */
export function fixtureF5(): ImportFixture {
  return simple({
    id: "F5",
    account: "ogCard",
    missing: 2,
    h1: {
      statementDate: STATEMENT_DATE,
      closing: 0,
      storedOpeningAsOf: null,
      pref: true,
    },
  });
}

/**
 * MG Card F6/F7 family.
 * F6 lines 1..45 share the key (distinct refs), 46..150 are unique.
 * Before F6: 82 of the unique lines stored + 2 earlier rows on the key.
 * F7: 15 new key lines (151..165), 45 new unique (166..210), 90 stored
 * unique lines from F6 (61..150).
 */
const F6_SHARED = range(1, 45);
const F6_UNIQUE = range(46, 150);
const F6_UNIQUE_STORED = F6_UNIQUE.slice(23); // 82 stored, 23 missing

export type EarlierRowsSource = "camt" | "holen";

function f6Rows(): BankCsvDupImpactRow[] {
  return [
    ...F6_SHARED.map((n) => synthLine(n, { sharedKey: true })),
    ...F6_UNIQUE.map((n) => synthLine(n)),
  ];
}

function f7Rows(): BankCsvDupImpactRow[] {
  return [
    ...range(151, 165).map((n) => synthLine(n, { sharedKey: true })),
    ...range(166, 210).map((n) => synthLine(n)),
    ...range(61, 150).map((n) => synthLine(n)),
  ];
}

/**
 * Ledger before F6. `earlier`: the 2 earlier rows on the shared key are
 * CAMT servicer rows of F6 lines 1–2 (stored in `form`) or Holen rows.
 */
export function ledgerBeforeF6(
  earlier: EarlierRowsSource,
  form: "new" | "legacy",
): FixtureLedgerRow[] {
  const card = SYNTH_ACCOUNTS.mgCard.id;
  const rows = F6_UNIQUE_STORED.map((n) => storedRow(synthLine(n), card, form));
  for (const n of [1, 2]) {
    const line = synthLine(n, { sharedKey: true });
    rows.push(storedRow(line, card, earlier === "camt" ? form : "holen"));
  }
  return rows;
}

/**
 * Ledger after the F6 save: everything F6 marked "save" is stored in `form`
 * (new = this PR, legacy = saved before this PR).
 */
export function ledgerAfterF6(
  earlier: EarlierRowsSource,
  form: "new" | "legacy",
): FixtureLedgerRow[] {
  const card = SYNTH_ACCOUNTS.mgCard.id;
  const before = ledgerBeforeF6(earlier, form);
  const added: FixtureLedgerRow[] = [];
  // F6 saved 43 key lines (3..45) when the 2 earlier rows took lines 1–2.
  for (const n of range(3, 45)) {
    added.push(storedRow(synthLine(n, { sharedKey: true }), card, form));
  }
  for (const n of F6_UNIQUE.slice(0, 23)) {
    added.push(storedRow(synthLine(n), card, form));
  }
  return [...before, ...added];
}

const CARD_H1 = {
  statementDate: STATEMENT_DATE,
  closing: 0,
  storedOpeningAsOf: null,
  pref: true,
} as const;

export function fixtureF6(earlier: EarlierRowsSource = "camt"): ImportFixture {
  return {
    id: "F6",
    account: "mgCard",
    rows: f6Rows(),
    ledger: ledgerBeforeF6(earlier, "new"),
    h1: { ...CARD_H1 },
  };
}

/** F7a-new: F6 rows stored with the new `ref:servicer:` form → 60/90. */
export function fixtureF7aNew(): ImportFixture {
  return {
    id: "F7a-new",
    account: "mgCard",
    rows: f7Rows(),
    ledger: ledgerAfterF6("camt", "new"),
    h1: { ...CARD_H1 },
  };
}

/** Plain-ref file-import rows sit on a statement of this source. Holen stays unset. */
export function withStatementSource(
  rows: readonly FixtureLedgerRow[],
  source: "camt" | "csv" | null,
): FixtureLedgerRow[] {
  if (!source) return rows.map((row) => ({ ...row }));
  return rows.map((row) =>
    row.importHash?.startsWith("bankais:")
      ? { ...row }
      : { ...row, statementSource: source },
  );
}

/**
 * F7-legacy: F6 rows stored as plain `ref:` on a CAMT statement and file 6
 * not re-uploaded. The slot tally treats those rows as servicer → 60/90.
 * Save is disabled at 0 new, so a re-upload of file 6 cannot upgrade hashes.
 */
export function fixtureF7Legacy(): ImportFixture {
  return {
    id: "F7-legacy",
    account: "mgCard",
    rows: f7Rows(),
    ledger: withStatementSource(ledgerAfterF6("camt", "legacy"), "camt"),
    h1: { ...CARD_H1 },
  };
}

/** Same plain refs on a CSV statement stay other slots → 45/105. */
export function fixtureF7LegacyCsv(): ImportFixture {
  return {
    id: "F7-legacy-csv",
    account: "mgCard",
    rows: f7Rows(),
    ledger: withStatementSource(ledgerAfterF6("camt", "legacy"), "csv"),
    h1: { ...CARD_H1 },
  };
}

/** F7b: the 2 earlier rows are Holen/manual, rest new form → 58/92. */
export function fixtureF7b(): ImportFixture {
  return {
    id: "F7b",
    account: "mgCard",
    rows: f7Rows(),
    ledger: ledgerAfterF6("holen", "new"),
    h1: { ...CARD_H1 },
  };
}

/** F7r: F7 again after it was saved (new form). */
export function fixtureF7r(): ImportFixture {
  const card = SYNTH_ACCOUNTS.mgCard.id;
  const after = ledgerAfterF6("camt", "new");
  const saved = [
    ...range(151, 165).map((n) => synthLine(n, { sharedKey: true })),
    ...range(166, 210).map((n) => synthLine(n)),
  ].map((line) => storedRow(line, card, "new"));
  return {
    id: "F7r",
    account: "mgCard",
    rows: f7Rows(),
    ledger: [...after, ...saved],
    h1: { ...CARD_H1 },
  };
}

export function allImportFixtures(): ImportFixture[] {
  return [
    fixtureF1(),
    fixtureF2a(),
    fixtureF2b(),
    fixtureF3(),
    fixtureF4(),
    fixtureF5(),
    fixtureF6(),
    fixtureF7aNew(),
    fixtureF7Legacy(),
    fixtureF7LegacyCsv(),
    fixtureF7b(),
    fixtureF7r(),
  ];
}
