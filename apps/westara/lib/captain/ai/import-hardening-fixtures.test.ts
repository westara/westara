import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import expected from "@/lib/captain/ai/__fixtures__/import-hardening/expected.json";
import {
  allImportFixtures,
  FIXTURE_NOW,
  type FixtureLedgerRow,
  fixtureF2a,
  fixtureF2b,
  fixtureF6,
  fixtureF7aNew,
  fixtureF7b,
  fixtureF7Legacy,
  fixtureF7LegacyCsv,
  fixtureF7r,
  type ImportFixture,
  ledgerAfterF6,
  ledgerBeforeF6,
  SHARED_KEY,
  type StoredForm,
  SYNTH_ACCOUNTS,
  storedRow,
  synthLine,
  withStatementSource,
} from "@/lib/captain/ai/__fixtures__/import-hardening/gen-import-fixtures";
import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactRow,
  type BankCsvImportRowMark,
  countCrossAccountImportWarning,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import { persistBankCsvToBudget } from "@/lib/captain/ai/bank-csv-persist-shared";
import type { BankCsvTransactionRow } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  resolveBankImportFleetCashEligibility,
  resolveBankImportFleetCashToggle,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import { buildBudgetReconcilePairs } from "@/lib/captain/budget/budget-reconcile-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

const { bulkCreateBudgetTransactionsClient } = vi.hoisted(() => ({
  bulkCreateBudgetTransactionsClient: vi.fn(),
}));

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  bulkCreateBudgetTransactionsClient,
}));

type Expected = { add: number; skip: number; warning: number; h1: string };
const EXPECTED = expected.fixtures as Record<string, Expected>;

const BASE_OPTIONS = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: false,
};

function accountIdOf(fixture: ImportFixture): string {
  return SYNTH_ACCOUNTS[fixture.account].id;
}

function preview(
  rows: readonly BankCsvDupImpactRow[],
  ledger: readonly FixtureLedgerRow[],
  accountId: string,
  mergeMode: "add" | "replace" = "add",
) {
  const options = { ...BASE_OPTIONS, accountId, mergeMode };
  const marks = markBankCsvImportRows(rows, ledger, options);
  const impact = analyzeBankCsvDupImpact(rows, ledger, options);
  return { marks, impact };
}

function tally(marks: readonly BankCsvImportRowMark[]) {
  const save = marks.filter((mark) => mark === "save").length;
  return { add: save, skip: marks.length - save };
}

/** What persist writes for each "save" mark (primary hash, chosen form). */
function simulatePersist(
  rows: readonly BankCsvDupImpactRow[],
  marks: readonly BankCsvImportRowMark[],
  ledger: readonly FixtureLedgerRow[],
  accountId: string,
  form: StoredForm,
): FixtureLedgerRow[] {
  const added = rows
    .filter((_, index) => marks[index] === "save")
    .map((line) => storedRow(line, accountId, form));
  return [...ledger, ...added];
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(FIXTURE_NOW));
  bulkCreateBudgetTransactionsClient.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("import-hardening fixtures: preview Hinzu / Überspringen", () => {
  for (const fixture of allImportFixtures()) {
    const want = EXPECTED[fixture.id];
    it(`${fixture.id} previews ${want?.add}/${want?.skip} and header == tags (T5)`, () => {
      expect(want).toBeDefined();
      const { marks, impact } = preview(
        fixture.rows,
        fixture.ledger,
        accountIdOf(fixture),
      );
      expect(tally(marks)).toEqual({ add: want?.add, skip: want?.skip });
      expect(impact.newCount).toBe(want?.add);
      expect(impact.dupCount).toBe(want?.skip);
      expect(impact.total).toBe(fixture.rows.length);
    });
  }

  it("F7-legacy: plain-ref rows on a camt statement are servicer slots → 15 key lines save", () => {
    const fixture = fixtureF7Legacy();
    const { marks } = preview(
      fixture.rows,
      fixture.ledger,
      accountIdOf(fixture),
    );
    expect(marks.slice(0, 15).every((mark) => mark === "save")).toBe(true);
    expect(marks.slice(60).every((mark) => mark === "skip_duplicate")).toBe(
      true,
    );
  });

  it("pin F7-legacy-csv: plain-ref rows on a csv statement stay other slots → 45/105", () => {
    const fixture = fixtureF7LegacyCsv();
    const { marks } = preview(
      fixture.rows,
      fixture.ledger,
      accountIdOf(fixture),
    );
    expect(
      marks.slice(0, 15).every((mark) => mark === "skip_visible_row"),
    ).toBe(true);
    expect(tally(marks)).toEqual({ add: 45, skip: 105 });
  });

  it("F7a-new: 15 key lines with distinct servicer refs save (H2)", () => {
    const fixture = fixtureF7aNew();
    const { marks, impact } = preview(
      fixture.rows,
      fixture.ledger,
      accountIdOf(fixture),
    );
    expect(marks.slice(0, 15).every((mark) => mark === "save")).toBe(true);
    expect(impact.softSkipCount).toBe(0);
  });

  it("F7b: 2 Holen/manual earlier rows still take 2 slots → 58/92", () => {
    const fixture = fixtureF7b();
    const { marks, impact } = preview(
      fixture.rows,
      fixture.ledger,
      accountIdOf(fixture),
    );
    expect(marks.slice(0, 15).filter((mark) => mark !== "save")).toEqual([
      "skip_open_banking",
      "skip_open_banking",
    ]);
    expect(impact.aisDupCount).toBe(2);
  });

  it("F7b with 2 manual earlier rows: same 58/92, labelled skip_visible_row (H4)", () => {
    const fixture = fixtureF7b();
    const card = accountIdOf(fixture);
    const ledger = fixture.ledger.map((row) =>
      row.importHash?.startsWith("bankais:")
        ? { ...row, importHash: null }
        : row,
    );
    const { marks, impact } = preview(fixture.rows, ledger, card);
    expect(tally(marks)).toEqual({ add: 58, skip: 92 });
    expect(impact.softSkipCount).toBe(2);
    expect(marks.filter((mark) => mark === "skip_visible_row")).toHaveLength(2);
  });
});

describe("T12 idempotency: every fixture saved once, re-upload creates 0", () => {
  for (const fixture of allImportFixtures()) {
    it(`pin: ${fixture.id} twice → second preview adds 0`, () => {
      const accountId = accountIdOf(fixture);
      const first = preview(fixture.rows, fixture.ledger, accountId);
      const after = simulatePersist(
        fixture.rows,
        first.marks,
        fixture.ledger,
        accountId,
        "new",
      );
      const second = preview(fixture.rows, after, accountId);
      expect(tally(second.marks).add).toBe(0);
      expect(second.impact.newCount).toBe(0);
    });
  }
});

describe("T13 sequences on one ledger", () => {
  function runSequence(
    earlier: "camt" | "holen",
    f6Form: StoredForm,
    statementSource: "camt" | "csv" | null = null,
  ): number[] {
    const card = SYNTH_ACCOUNTS.mgCard.id;
    const f6 = fixtureF6(earlier);
    let ledger: FixtureLedgerRow[] = withStatementSource(
      ledgerBeforeF6(earlier, f6Form === "legacy" ? "legacy" : "new"),
      f6Form === "legacy" ? statementSource : null,
    );
    const out: number[] = [];
    const s1 = preview(f6.rows, ledger, card);
    out.push(tally(s1.marks).add);
    ledger = withStatementSource(
      simulatePersist(f6.rows, s1.marks, ledger, card, f6Form),
      f6Form === "legacy" ? statementSource : null,
    );
    const f7 = fixtureF7aNew().rows;
    const s2 = preview(f7, ledger, card);
    out.push(tally(s2.marks).add);
    ledger = simulatePersist(f7, s2.marks, ledger, card, "new");
    const s3 = preview(fixtureF7r().rows, ledger, card);
    out.push(tally(s3.marks).add);
    return out;
  }

  it("F6 → F7a-new → F7r = 66, 60, 0", () => {
    expect(runSequence("camt", "new")).toEqual(
      expected.sequences["F6>F7a-new>F7r"],
    );
  });

  it("F6 → F7-legacy → F7r = 66, 60, 0 (plain refs on a camt statement)", () => {
    expect(runSequence("camt", "legacy", "camt")).toEqual(
      expected.sequences["F6>F7-legacy>F7r"],
    );
  });

  it("pin: F6 → F7-legacy-csv → F7r = 66, 45, 0 (plain refs on a csv statement)", () => {
    expect(runSequence("camt", "legacy", "csv")).toEqual(
      expected.sequences["F6>F7-legacy-csv>F7r"],
    );
  });

  it("F6 → F7b → F7r = 66, 58, 0", () => {
    expect(runSequence("holen", "new")).toEqual(
      expected.sequences["F6>F7b>F7r"],
    );
  });

  /** Persist's S2-3 alias upgrade: an old plain row a line matched → new form. */
  function upgradeAliasHits(
    rows: readonly BankCsvDupImpactRow[],
    ledger: readonly FixtureLedgerRow[],
    accountId: string,
  ): FixtureLedgerRow[] {
    const upgrade = new Map<string, string>();
    for (const line of rows) {
      const next = storedRow(line, accountId, "new").importHash;
      const old = storedRow(line, accountId, "legacy").importHash;
      if (next && old && next !== old) upgrade.set(old, next);
    }
    const taken = new Set(ledger.map((row) => row.importHash));
    return ledger.map((row) => {
      const next = row.importHash ? upgrade.get(row.importHash) : undefined;
      if (!next || taken.has(next) || row.accountId !== accountId) return row;
      taken.add(next);
      return { ...row, importHash: next };
    });
  }

  function runRecovery(earlier: "camt" | "holen"): number[] {
    const card = SYNTH_ACCOUNTS.mgCard.id;
    const f6 = fixtureF6(earlier).rows;
    const f7 = fixtureF7aNew().rows;
    let ledger: FixtureLedgerRow[] = ledgerBeforeF6(earlier, "legacy");
    const out: number[] = [];
    // F6 saved before this PR (old plain form).
    const s1 = preview(f6, ledger, card);
    out.push(tally(s1.marks).add);
    ledger = simulatePersist(f6, s1.marks, ledger, card, "legacy");
    // F6 again: nothing new; persist upgrades the alias hits.
    const s2 = preview(f6, ledger, card);
    out.push(tally(s2.marks).add);
    ledger = upgradeAliasHits(f6, ledger, card);
    const s3 = preview(f7, ledger, card);
    out.push(tally(s3.marks).add);
    ledger = simulatePersist(f7, s3.marks, ledger, card, "new");
    const s4 = preview(f7, ledger, card);
    out.push(tally(s4.marks).add);
    return out;
  }

  it("S2-3 recovery: legacy ledger F6 → F6 again → F7 → F7 again = 66, 0, 60, 0", () => {
    expect(runRecovery("camt")).toEqual(
      expected.sequences["F6-legacy>F6>F7a>F7r"],
    );
  });

  it("S2-3 recovery, F7b (earlier rows Holen): 66, 0, 58, 0", () => {
    expect(runRecovery("holen")).toEqual(
      expected.sequences["F6-legacy>F6>F7b>F7r"],
    );
  });
});

type LinkSequence = { add: number[]; links: number[] };
const LINK_SEQUENCES = expected.linkSequences as Record<string, LinkSequence>;

/** Holen (`bankais:`) or manual (null hash), visible, not linked yet. */
function isFreeLinkableSlot(row: FixtureLedgerRow): boolean {
  if (row.linkedImportHash) return false;
  if (row.cleared === true || row.splitRole === "leg") return false;
  return row.importHash == null || row.importHash.startsWith("bankais:");
}

/**
 * Independent model of persist's link step: each soft-skipped line with a
 * bank ref takes the oldest free Holen/manual row on its key (ledger order =
 * created order) and writes its primary hash to `linkedImportHash`.
 */
function simulateLinks(
  rows: readonly BankCsvDupImpactRow[],
  marks: readonly BankCsvImportRowMark[],
  ledger: readonly FixtureLedgerRow[],
  accountId: string,
): { ledger: FixtureLedgerRow[]; links: number } {
  const next = ledger.map((row) => ({ ...row }));
  let links = 0;
  rows.forEach((line, index) => {
    const mark = marks[index];
    if (mark !== "skip_open_banking" && mark !== "skip_visible_row") return;
    if (!line.ref) return;
    const target = next.find(
      (row) =>
        row.accountId === accountId &&
        row.date === line.date &&
        Number(row.amount) === line.amount &&
        row.flow === line.flow &&
        isFreeLinkableSlot(row),
    );
    if (!target) return;
    target.linkedImportHash = storedRow(line, accountId, "new").importHash;
    links += 1;
  });
  return { ledger: next, links };
}

/** Preview, then persist (save marks + links). Preview linkCount == links. */
function saveWithLinks(
  rows: readonly BankCsvDupImpactRow[],
  ledger: readonly FixtureLedgerRow[],
  accountId: string,
) {
  const step = preview(rows, ledger, accountId);
  const linked = simulateLinks(rows, step.marks, ledger, accountId);
  return {
    add: tally(step.marks).add,
    links: linked.links,
    previewLinks: step.impact.linkCount,
    marks: step.marks,
    ledger: simulatePersist(rows, step.marks, linked.ledger, accountId, "new"),
  };
}

function asManual(ledger: readonly FixtureLedgerRow[]): FixtureLedgerRow[] {
  return ledger.map((row) =>
    row.importHash?.startsWith("bankais:") ? { ...row, importHash: null } : row,
  );
}

describe("F7b link: a Holen/manual slot row stands for one bank line", () => {
  const card = SYNTH_ACCOUNTS.mgCard.id;
  const f6 = () => fixtureF6("holen").rows;
  const f7 = () => fixtureF7aNew().rows;

  for (const earlier of ["holen", "manual"] as const) {
    const start = () => {
      const ledger = ledgerAfterF6("holen", "new");
      return earlier === "manual" ? asManual(ledger) : ledger;
    };

    it(`${earlier} red-before: F6 saved (43 key lines) → F6 again links 2 → F7 = 60 → F7 again 0 → F6 again 0/0`, () => {
      const want = LINK_SEQUENCES[`${earlier}: F6-saved>F6>F7>F7r>F6`];
      let ledger = start();
      const out: LinkSequence = { add: [], links: [] };
      const previewLinks: unknown[] = [];
      for (const rows of [f6(), f7(), f7(), f6()]) {
        const step = saveWithLinks(rows, ledger, card);
        out.add.push(step.add);
        out.links.push(step.links);
        previewLinks.push(step.previewLinks);
        ledger = step.ledger;
      }
      expect(out).toEqual(want);
      expect(previewLinks).toEqual(out.links);
    });

    it(`${earlier} prod order: F7 saved first (13 key lines, no link) → F6 again links 2 → F7 again = 2 → F7 again 0`, () => {
      const want = LINK_SEQUENCES[`${earlier}: F6-saved>F7-prefix>F6>F7>F7r`];
      let ledger = start();
      // F7 saved before this fix: preview marks, no link written.
      const prefix = preview(f7(), ledger, card);
      const out: LinkSequence = {
        add: [tally(prefix.marks).add],
        links: [simulateLinks(f7(), prefix.marks, ledger, card).links],
      };
      const previewLinks: unknown[] = [prefix.impact.linkCount];
      ledger = simulatePersist(f7(), prefix.marks, ledger, card, "new");
      for (const rows of [f6(), f7(), f7()]) {
        const step = saveWithLinks(rows, ledger, card);
        out.add.push(step.add);
        out.links.push(step.links);
        previewLinks.push(step.previewLinks);
        ledger = step.ledger;
      }
      expect(out).toEqual(want);
      expect(previewLinks).toEqual(out.links);
    });

    it(`${earlier}: fresh F6 first upload stays 66/84 and links 2; then F7 = 60`, () => {
      const want = LINK_SEQUENCES[`${earlier}: F6>F7>F7r`];
      const before = ledgerBeforeF6("holen", "new");
      let ledger = earlier === "manual" ? asManual(before) : before;
      const out: LinkSequence = { add: [], links: [] };
      const previewLinks: unknown[] = [];
      for (const rows of [f6(), f7(), f7()]) {
        const step = saveWithLinks(rows, ledger, card);
        out.add.push(step.add);
        out.links.push(step.links);
        previewLinks.push(step.previewLinks);
        ledger = step.ledger;
      }
      expect(out).toEqual(want);
      expect(previewLinks).toEqual(out.links);
    });
  }

  it("linked Holen line keeps the „Schon von Holen“ label; linked manual line is a duplicate", () => {
    const holen = saveWithLinks(f6(), ledgerAfterF6("holen", "new"), card);
    const again = preview(f6(), holen.ledger, card);
    expect(again.marks.slice(0, 2)).toEqual([
      "skip_open_banking",
      "skip_open_banking",
    ]);
    expect(again.impact.linkCount).toBe(0);
    const manual = saveWithLinks(
      f6(),
      asManual(ledgerAfterF6("holen", "new")),
      card,
    );
    expect(preview(f6(), manual.ledger, card).marks.slice(0, 2)).toEqual([
      "skip_duplicate",
      "skip_duplicate",
    ]);
  });

  it("Holen import_hash is untouched by a link", () => {
    const ledger = ledgerAfterF6("holen", "new");
    const step = saveWithLinks(f6(), ledger, card);
    const hashes = (rows: readonly FixtureLedgerRow[]) =>
      rows
        .filter((row) => row.importHash?.startsWith("bankais:"))
        .map((row) => row.importHash);
    expect(hashes(step.ledger)).toEqual(hashes(ledger));
  });

  it("Replace mode: a linked line is not refreshed or saved", () => {
    const linked = saveWithLinks(f6(), ledgerAfterF6("holen", "new"), card);
    const { marks, impact } = preview(f6(), linked.ledger, card, "replace");
    expect(marks.slice(0, 2)).toEqual([
      "skip_open_banking",
      "skip_open_banking",
    ]);
    expect(impact.linkCount).toBe(0);
  });

  const key = (n: number) => synthLine(n, { sharedKey: true });
  const contentRow = (n: number): FixtureLedgerRow => ({
    ...storedRow(key(n), card, "new"),
    importHash: `bankcsv:${SHARED_KEY.date}|-${SHARED_KEY.amount}|synth content ${n}`,
  });

  it("1 Holen row + 3 skipped ref lines on one key → exactly 1 link (linkable first)", () => {
    const ledger = [
      contentRow(901),
      storedRow(key(900), card, "holen"),
      contentRow(902),
    ];
    const rows = [key(1), key(2), key(3)];
    const { marks, impact } = preview(rows, ledger, card);
    expect(tally(marks)).toEqual({ add: 0, skip: 3 });
    expect(impact.linkCount).toBe(1);
    const step = saveWithLinks(rows, ledger, card);
    expect(step.links).toBe(1);
    expect(
      step.ledger
        .filter((row) => row.linkedImportHash)
        .map((r) => r.importHash),
    ).toEqual([storedRow(key(900), card, "holen").importHash]);
  });

  it("two lines in one batch never take the same row", () => {
    const ledger = [storedRow(key(900), card, "holen")];
    const { marks, impact } = preview([key(1), key(2)], ledger, card);
    expect(marks).toEqual(["skip_open_banking", "save"]);
    expect(impact.linkCount).toBe(1);
  });

  it("an already linked row is never relinked and is no slot for another line", () => {
    const linked = {
      ...storedRow(key(900), card, "holen"),
      linkedImportHash: storedRow(key(1), card, "new").importHash,
    };
    const { marks, impact } = preview([key(1), key(2)], [linked], card);
    expect(marks).toEqual(["skip_open_banking", "save"]);
    expect(impact.linkCount).toBe(0);
    expect(impact.newCount).toBe(1);
  });

  it("a linked row on another account is not a stored match", () => {
    const linked = {
      ...storedRow(key(900), SYNTH_ACCOUNTS.ogCard.id, "holen"),
      linkedImportHash: storedRow(key(1), card, "new").importHash,
    };
    const { marks } = preview([key(1)], [linked], card);
    expect(marks).toEqual(["save"]);
  });

  it("refless lines skip but never link", () => {
    const ledger = [storedRow(key(900), card, "holen")];
    const refless = { ...key(1), ref: undefined, refSource: undefined };
    const { marks, impact } = preview([refless], ledger, card);
    expect(marks).toEqual(["skip_open_banking"]);
    expect(impact.linkCount).toBe(0);
  });

  it("rows with a content or ref hash are never linked", () => {
    const plainCsv = withStatementSource(
      [storedRow(key(903), card, "legacy")],
      "csv",
    );
    const ledger = [contentRow(901), ...plainCsv];
    const { marks, impact } = preview([key(1), key(2)], ledger, card);
    expect(tally(marks)).toEqual({ add: 0, skip: 2 });
    expect(impact.linkCount).toBe(0);
  });
});

describe("S1-1 Replace never skips against a row it deletes (preview)", () => {
  const accountId = SYNTH_ACCOUNTS.ogGiro.id;
  const lines = [1, 2, 3].map((n) => synthLine(n));
  const camtLedger = lines.map((line) => storedRow(line, accountId, "new"));
  const refless = [1, 2, 3].map((n) => synthLine(n, { refless: true }));
  const grok = [1, 2, 3].map((n) => ({
    ...synthLine(n, { refless: true }),
    ref: `REF${900000 + n}`,
  }));

  for (const [label, rows] of [
    ["refless CSV", refless],
    ["Grok plain refs", grok],
  ] as const) {
    it(`red-before: CAMT stored + Replace with ${label} → every line saves, CAMT rows replaced`, () => {
      const { marks, impact } = preview(rows, camtLedger, accountId, "replace");
      expect(marks).toEqual(["save", "save", "save"]);
      expect(impact.newCount).toBe(3);
      expect(impact.softSkipCount).toBe(0);
      expect(impact.replaceRemoveCount).toBe(3);
    });
  }

  it("pin: Add mode with the same refless CSV still skips as visible rows", () => {
    const { marks, impact } = preview(refless, camtLedger, accountId, "add");
    expect(marks).toEqual([
      "skip_visible_row",
      "skip_visible_row",
      "skip_visible_row",
    ]);
    expect(impact.newCount).toBe(0);
  });

  it("pin: Replace keeps soft slots that Replace does not delete (manual, Holen)", () => {
    const ledger: FixtureLedgerRow[] = [
      storedRow(lines[0] as BankCsvDupImpactRow, accountId, "manual"),
      storedRow(lines[1] as BankCsvDupImpactRow, accountId, "holen"),
      // A stored CAMT row elsewhere in the month so Replace is active.
      storedRow(synthLine(40), accountId, "new"),
    ];
    const rows = [
      refless[0] as BankCsvDupImpactRow,
      refless[1] as BankCsvDupImpactRow,
    ];
    const { marks, impact } = preview(rows, ledger, accountId, "replace");
    expect(marks).toEqual(["skip_visible_row", "skip_open_banking"]);
    expect(impact.replaceRemoveCount).toBe(1);
  });
});

describe("T5 client marks vs persist-shared mapping", () => {
  for (const fixture of [fixtureF2a(), fixtureF6(), fixtureF7aNew()]) {
    it(`${fixture.id}: every line persist sends carries the hash preview keyed`, async () => {
      const accountId = accountIdOf(fixture);
      bulkCreateBudgetTransactionsClient.mockResolvedValue({
        created: 0,
        skipped: 0,
        replaced: 0,
        refreshed: 0,
        failed: 0,
        rows: [],
        statement: null,
        starterRulesCreated: 0,
      });
      const rows: BankCsvTransactionRow[] = fixture.rows.map((row, index) => ({
        ...row,
        id: `row-${index}`,
        currency: "EUR",
        flags: [],
      }));
      await persistBankCsvToBudget(
        rows,
        { ...BASE_OPTIONS, mergeMode: "add" },
        null,
        { importNote: "SYNTH", accountId },
      );
      const sent = bulkCreateBudgetTransactionsClient.mock.calls[0]?.[0] as {
        importHash: string;
      }[];
      expect(sent).toHaveLength(fixture.rows.length);
      const previewHashes = fixture.rows.map(
        (line) => storedRow(line, accountId, "new").importHash,
      );
      expect(sent.map((tx) => tx.importHash)).toEqual(previewHashes);
    });
  }
});

describe("header == tags (H3)", () => {
  const accountId = SYNTH_ACCOUNTS.ogGiro.id;

  it("bad date and amount ≤ 0 lines count as skipped in the header", () => {
    const rows: BankCsvDupImpactRow[] = [
      synthLine(1),
      { ...synthLine(2), date: "not a date" },
      { ...synthLine(3), amount: 0 },
      { ...synthLine(4), amount: -3 },
    ];
    const { marks, impact } = preview(rows, [], accountId);
    expect(marks).toEqual(["save", "skip_date", "skip_amount", "skip_amount"]);
    expect(impact.total).toBe(4);
    expect(impact.newCount).toBe(1);
    expect(impact.dupCount).toBe(3);
  });

  it("Replace mode: header uses the marks (stored lines refresh = save)", () => {
    const rows = [synthLine(1), synthLine(2), synthLine(3)];
    const ledger = [
      storedRow(rows[0] as BankCsvDupImpactRow, accountId, "new"),
      storedRow(synthLine(99), accountId, "new"),
    ];
    const { marks, impact } = preview(rows, ledger, accountId, "replace");
    expect(marks).toEqual(["save", "save", "save"]);
    expect(impact.newCount).toBe(3);
    expect(impact.dupCount).toBe(0);
    expect(impact.replaceRemoveCount).toBe(1);
  });
});

describe("H1 Bargeld per fixture", () => {
  for (const fixture of allImportFixtures()) {
    const want = EXPECTED[fixture.id]?.h1;
    it(`${fixture.id}: ${want}`, () => {
      const account = SYNTH_ACCOUNTS[fixture.account];
      const accountId = account.id;
      let latestBookingDate: string | null = null;
      for (const row of fixture.ledger) {
        if (row.accountId !== accountId) continue;
        if (latestBookingDate == null || row.date > latestBookingDate) {
          latestBookingDate = row.date;
        }
      }
      const eligibility = resolveBankImportFleetCashEligibility({
        accountId,
        account,
        closing: fixture.h1.closing,
        currency: "EUR",
        integrityStatus: "balanced",
        periodEnd: fixture.h1.statementDate,
        ledgerDatesKnown: true,
        latestBookingDate,
        storedOpeningAsOf: fixture.h1.storedOpeningAsOf,
      });
      const on = resolveBankImportFleetCashToggle({
        eligibility,
        userEdited: false,
        userValue: false,
        rememberedPref: fixture.h1.pref,
      });
      if (want === "card") {
        expect(eligibility.reason).toBe("card_account");
        expect(on).toBe(false);
      } else if (want === "stale") {
        expect(eligibility.reason).toBe("stale_statement");
        expect(on).toBe(false);
      } else if (want === "eligible_on") {
        expect(eligibility.eligible).toBe(true);
        expect(on).toBe(true);
      } else {
        expect(eligibility.eligible).toBe(true);
        expect(on).toBe(false);
      }
    });
  }
});

describe("T7 H5 cross-account warning (warn-only)", () => {
  const og = SYNTH_ACCOUNTS.ogGiro.id;
  const mg = SYNTH_ACCOUNTS.mgGiro.id;
  const allAccounts = new Set(
    Object.values(SYNTH_ACCOUNTS).map((account) => account.id),
  );
  const names = new Map(
    Object.values(SYNTH_ACCOUNTS).map((account) => [account.id, account.name]),
  );

  function warning(
    fixture: ImportFixture,
    extra?: {
      personFilter?: "me" | "all" | "person";
      visibleAccountIds?: ReadonlySet<string>;
      viewerUserId?: string;
    },
  ) {
    return countCrossAccountImportWarning({
      rows: fixture.rows,
      existing: fixture.ledger,
      importAccountId: accountIdOf(fixture),
      accountNames: names,
      visibleAccountIds: extra?.visibleAccountIds ?? allAccounts,
      personFilter: extra?.personFilter ?? "all",
      viewerUserId: extra?.viewerUserId,
    });
  }

  it("F2a: warning 19 on SYNTH MG Giro, Hinzu stays 21", () => {
    const fixture = fixtureF2a();
    expect(warning(fixture)).toEqual({
      count: 19,
      accountName: "SYNTH MG Giro",
      meExcludesOthers: false,
    });
    const { marks } = preview(fixture.rows, fixture.ledger, og);
    expect(tally(marks)).toEqual({ add: 21, skip: 129 });
  });

  it("pin: F2b: warning 0", () => {
    expect(warning(fixtureF2b()).count).toBe(0);
  });

  it("hidden twins (cleared hashed, split identity) are not counted", () => {
    const fixture = fixtureF2a();
    const ledger = fixture.ledger.map((row, index) =>
      row.accountId === mg
        ? index % 2 === 0
          ? { ...row, cleared: true }
          : { ...row, splitRole: "identity" as const }
        : row,
    );
    expect(
      countCrossAccountImportWarning({
        rows: fixture.rows,
        existing: ledger,
        importAccountId: og,
        visibleAccountIds: allAccounts,
      }).count,
    ).toBe(0);
  });

  it("Me filter: another member's account is not counted and the hint says so", () => {
    const fixture = fixtureF2a();
    // Under Me the picker only lists the viewer's own accounts.
    const own = new Set(
      Object.values(SYNTH_ACCOUNTS)
        .filter((account) => account.userId === SYNTH_ACCOUNTS.ogGiro.userId)
        .map((account) => account.id),
    );
    expect(
      warning(fixture, { personFilter: "me", visibleAccountIds: own }),
    ).toEqual({ count: 0, accountName: null, meExcludesOthers: true });
    // Same answer from the row owner when the account list is wider.
    const ledger = fixture.ledger.map((row) =>
      row.accountId === mg
        ? { ...row, userId: SYNTH_ACCOUNTS.mgGiro.userId }
        : row,
    );
    expect(
      countCrossAccountImportWarning({
        rows: fixture.rows,
        existing: ledger,
        importAccountId: og,
        visibleAccountIds: allAccounts,
        personFilter: "me",
        viewerUserId: SYNTH_ACCOUNTS.ogGiro.userId,
      }).count,
    ).toBe(0);
  });

  it("two Giros, same-day generic ABSCHLUSS PER fee: Hinzu and reconcile pairs unchanged", () => {
    const fee: BankCsvDupImpactRow = {
      date: "2023-06-30",
      amount: 9.5,
      description: "ABSCHLUSS PER 30.06.2023",
      flow: "expense",
      category: "Gebühren",
      ref: "REF000901",
      refSource: "servicer",
    };
    const otherGiroFee = storedRow({ ...fee, ref: "REF000902" }, mg, "new");
    const withOther = preview([fee], [otherGiroFee], og);
    const without = preview([fee], [], og);
    expect(withOther.marks).toEqual(["save"]);
    expect(without.marks).toEqual(withOther.marks);
    expect(withOther.impact.newCount).toBe(without.impact.newCount);
    // Warning may show — that is all H5 does.
    expect(
      countCrossAccountImportWarning({
        rows: [fee],
        existing: [otherGiroFee],
        importAccountId: og,
        visibleAccountIds: allAccounts,
      }).count,
    ).toBe(1);

    const asRow = (
      id: string,
      accountId: string,
      importHash: string | null,
    ): BudgetTransactionRow => ({
      id,
      date: fee.date,
      payee: fee.description,
      amount: fee.amount,
      flow: "expense",
      category: fee.category,
      notes: null,
      accountId,
      statementId: null,
      importHash,
      importNote: null,
      cleared: false,
      transferPairId: null,
      createdAt: FIXTURE_NOW,
      updatedAt: FIXTURE_NOW,
    });
    const ledgerRows = [
      asRow("fee-mg", mg, otherGiroFee.importHash),
      asRow("fee-og", og, storedRow(fee, og, "new").importHash),
    ];
    const before = buildBudgetReconcilePairs(ledgerRows);
    countCrossAccountImportWarning({
      rows: [fee],
      existing: [otherGiroFee],
      importAccountId: og,
      visibleAccountIds: allAccounts,
    });
    expect(buildBudgetReconcilePairs(ledgerRows)).toEqual(before);
    expect(before).toEqual([]);
  });

  it("key lines on the shared key never warn across cards without a payee match", () => {
    const line = synthLine(500, { sharedKey: true });
    const stranger = storedRow(
      { ...line, description: "Kiosk Hafenstrasse" },
      SYNTH_ACCOUNTS.ogCard.id,
      "new",
      { payee: "Kiosk Hafenstrasse" },
    );
    expect(line.date).toBe(SHARED_KEY.date);
    expect(
      countCrossAccountImportWarning({
        rows: [line],
        existing: [stranger],
        importAccountId: SYNTH_ACCOUNTS.mgCard.id,
        visibleAccountIds: allAccounts,
      }).count,
    ).toBe(0);
  });
});

/** a linked row must still protect other formats of its booking. */
describe("F7b R2 S2-1: linked rows stay slots for other line kinds", () => {
  const card = SYNTH_ACCOUNTS.mgCard.id;
  const f6 = () => fixtureF6("holen").rows;
  const f7 = () => fixtureF7aNew().rows;
  const onKey = (rows: readonly BankCsvDupImpactRow[]) =>
    rows.filter(
      (row) => row.date === SHARED_KEY.date && row.amount === SHARED_KEY.amount,
    );
  /** A CSV export of the same bookings: other text, CSV ref or no ref. */
  const csvOf = (
    rows: readonly BankCsvDupImpactRow[],
    withRef: boolean,
  ): BankCsvDupImpactRow[] =>
    rows.map((row, index) => {
      const { ref: _ref, refSource: _kind, ...rest } = row;
      return {
        ...rest,
        description: `CSV ${row.description}`,
        hashDescription: undefined,
        ...(withRef ? { ref: `CSV${String(index + 1).padStart(6, "0")}` } : {}),
      };
    });

  for (const earlier of ["holen", "manual"] as const) {
    const start = () => {
      const ledger = ledgerAfterF6("holen", "new");
      return earlier === "manual" ? asManual(ledger) : ledger;
    };
    for (const withRef of [false, true]) {
      const label = withRef ? "CSV export with CSV refs" : "refless CSV export";
      it(`${earlier} red-before: F6 again links 2 → ${label} of 18.08 → 0 new, 0 links → F7 = 60 → ${label} of all 60 → 0`, () => {
        let ledger = start();
        const linked = saveWithLinks(f6(), ledger, card);
        expect([linked.add, linked.links]).toEqual([0, 2]);
        ledger = linked.ledger;

        const csv = saveWithLinks(csvOf(onKey(f6()), withRef), ledger, card);
        expect([csv.add, csv.links, csv.previewLinks]).toEqual([0, 0, 0]);
        ledger = csv.ledger;

        const seven = saveWithLinks(f7(), ledger, card);
        expect(seven.add).toBe(60);
        ledger = seven.ledger;

        const all = saveWithLinks(
          csvOf([...onKey(f6()), ...onKey(f7())], withRef),
          ledger,
          card,
        );
        expect([all.add, all.links]).toEqual([0, 0]);
      });
    }

    it(`${earlier} red-before (decision 3 mirror): CSV-ref export links 2 → CAMT F6 again → 0 new; pin: F7 = 58 (CSV-linked rows stay "other")`, () => {
      let ledger = start();
      const csv = saveWithLinks(csvOf(onKey(f6()), true), ledger, card);
      expect([csv.add, csv.links, csv.previewLinks]).toEqual([0, 2, 2]);
      ledger = csv.ledger;
      const camt = saveWithLinks(f6(), ledger, card);
      expect([camt.add, camt.links]).toEqual([0, 0]);
      ledger = camt.ledger;
      // Safe direction: a CSV-linked row keeps blocking 2 CAMT lines (no double).
      expect(saveWithLinks(f7(), ledger, card).add).toBe(58);
    });
  }

  it("a linked row whose line is in this batch is claimed, not a slot for another line", () => {
    const line1 = synthLine(1, { sharedKey: true });
    const linked = {
      ...storedRow(synthLine(900, { sharedKey: true }), card, "holen"),
      linkedImportHash: storedRow(line1, card, "new").importHash,
    };
    const refless = csvOf([synthLine(2, { sharedKey: true })], false);
    const { marks, impact } = preview([line1, ...refless], [linked], card);
    expect(marks).toEqual(["skip_open_banking", "save"]);
    expect(impact.newCount).toBe(1);
  });

  it("F7 after the link stays 60 (linked servicer rows are servicer slots)", () => {
    const linked = saveWithLinks(f6(), ledgerAfterF6("holen", "new"), card);
    const { marks, impact } = preview(f7(), linked.ledger, card);
    expect(tally(marks).add).toBe(60);
    expect(impact.newCount).toBe(60);
  });
});
