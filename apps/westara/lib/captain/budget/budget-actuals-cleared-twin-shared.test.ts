/**
 * Broken hidden twins (cleared hashed rows whose reconcile partner is gone,
 * cleared, or on another account) no longer stand for a *different* bank
 * line. A sound same-account twin still does (C-1). Exact same-line hash
 * matches stay skips. Synthetic data only (2030, SYNTH, SYNTHREF).
 */
import { describe, expect, it } from "vitest";

import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactExisting,
  type BankCsvDupImpactRow,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import {
  bankCsvImportHashLookupKeys,
  bankCsvImportKeyCandidates,
  bankCsvLegacyContentHash,
  budgetActualsContentKey,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  budgetActualsClearedTwinStillCovers,
  budgetActualsDropBrokenClearedTwins,
  budgetActualsHolenDedupeIndex,
  clearedTwinPairIds,
  indexClearedTwinPartners,
} from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import {
  budgetActualsAisIdentityImportShouldSkip,
  budgetActualsSoftIdentityKey,
} from "@/lib/captain/budget/budget-actuals-identity-shared";

const CARD = "acct-card-synth";
const GIRO = "acct-giro-synth";
const DATE = "2030-03-14";
const KEEP_DATE = "2030-03-02";
const AMOUNT = 12.34;
const PAIR = "pair-synth-1";
const options = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: true,
  accountId: CARD,
  mergeMode: "add" as const,
};

function camtHash(ref: string, description = "SYNTH SHOP"): string {
  return bankCsvImportKeyCandidates({
    date: DATE,
    amount: AMOUNT,
    description,
    flow: "expense",
    ref,
    refSource: "servicer",
    accountKeyScope: CARD,
  }).primary;
}

/** Cleared CAMT row on the card account (reconcile drop). */
function drop(
  partial: Partial<BankCsvDupImpactExisting> = {},
): BankCsvDupImpactExisting {
  return {
    date: DATE,
    amount: AMOUNT,
    flow: "expense",
    accountId: CARD,
    importHash: camtHash("SYNTHREF0001"),
    cleared: true,
    transferPairId: PAIR,
    payee: "SYNTH SHOP",
    statementSource: "camt",
    ...partial,
  };
}

/** Reconcile keep carrying the same pair id, on another day and amount. */
function keep(
  accountId: string,
  partial: Partial<BankCsvDupImpactExisting> = {},
): BankCsvDupImpactExisting {
  return {
    date: KEEP_DATE,
    amount: 99.99,
    flow: "expense",
    accountId,
    importHash: null,
    cleared: false,
    transferPairId: PAIR,
    payee: "SYNTH KEEP",
    ...partial,
  };
}

function refless(description = "SYNTH SHOP"): BankCsvDupImpactRow {
  return {
    date: DATE,
    amount: AMOUNT,
    description,
    flow: "expense",
    category: "Groceries",
  };
}

const BROKEN: Array<[string, BankCsvDupImpactExisting[]]> = [
  [
    "cross-account drop (partner visible on another account)",
    [drop(), keep(GIRO)],
  ],
  ["orphan drop (partner missing)", [drop()]],
  [
    "drop whose partner is cleared too",
    [drop(), keep(CARD, { cleared: true })],
  ],
  ["cleared row without a pair id", [drop({ transferPairId: null })]],
];

describe("budgetActualsClearedTwinStillCovers (rule)", () => {
  const covers = (rows: BankCsvDupImpactExisting[]) => {
    const [row] = rows;
    if (!row) throw new Error("fixture");
    return budgetActualsClearedTwinStillCovers(
      row,
      indexClearedTwinPartners(rows),
    );
  };

  it("a sound same-account twin covers", () => {
    expect(covers([drop(), keep(CARD)])).toBe(true);
  });

  for (const [label, rows] of BROKEN) {
    it(`${label} does not cover`, () => {
      expect(covers(rows)).toBe(false);
    });
  }

  it("visible rows and split identities are never filtered", () => {
    expect(covers([keep(CARD)])).toBe(true);
    expect(covers([drop({ cleared: false, transferPairId: null })])).toBe(true);
    expect(
      covers([drop({ splitRole: "identity", transferPairId: null })]),
    ).toBe(true);
    // A cleared manual row (no hash) is not a hidden twin.
    expect(covers([drop({ importHash: null, transferPairId: null })])).toBe(
      true,
    );
  });

  it("a server verdict wins over the loaded ledger", () => {
    expect(
      budgetActualsClearedTwinStillCovers(
        drop({ clearedTwinCovers: true }),
        new Map(),
      ),
    ).toBe(true);
    expect(
      budgetActualsClearedTwinStillCovers(
        drop({ clearedTwinCovers: false }),
        indexClearedTwinPartners([drop(), keep(CARD)]),
      ),
    ).toBe(false);
  });

  it("only hidden twins ask for partners", () => {
    expect(
      clearedTwinPairIds([
        drop(),
        keep(CARD, { transferPairId: "pair-visible" }),
        drop({ transferPairId: null }),
      ]),
    ).toEqual([PAIR]);
  });

  it("drops broken twins only, keeps order", () => {
    const rows = [keep(GIRO), drop(), keep(CARD, { transferPairId: "x" })];
    expect(
      budgetActualsDropBrokenClearedTwins(rows).map((row) => row.accountId),
    ).toEqual([GIRO, CARD]);
  });
});

describe("preview: refless line vs a cleared twin (A1-A3, A7)", () => {
  for (const [label, existing] of BROKEN) {
    it(`A1/A2: ${label} → save`, () => {
      expect(markBankCsvImportRows([refless()], existing, options)).toEqual([
        "save",
      ]);
      const impact = analyzeBankCsvDupImpact([refless()], existing, options);
      expect(impact.newCount).toBe(1);
      expect(impact.dupCount).toBe(0);
    });
  }

  it("A3: a sound same-account twin still takes the line (C-1 pin)", () => {
    const existing = [drop(), keep(CARD)];
    expect(markBankCsvImportRows([refless()], existing, options)).toEqual([
      "skip_visible_row",
    ]);
    expect(
      analyzeBankCsvDupImpact([refless()], existing, options).newCount,
    ).toBe(0);
  });

  it("A3: a sound twin takes one line only; the second is new", () => {
    expect(
      markBankCsvImportRows(
        [refless(), { ...refless(), occurrence: 2 }],
        [drop(), keep(CARD)],
        options,
      ),
    ).toEqual(["skip_visible_row", "save"]);
  });

  it("A7 boundary: the partner sits outside the loaded months — the server verdict decides like persist", () => {
    // Persist reads the partner from the DB: sound twin → skip.
    const full = [drop(), keep(CARD, { date: "2030-02-27" })];
    const verdict = budgetActualsClearedTwinStillCovers(
      drop(),
      indexClearedTwinPartners(full),
    );
    expect(verdict).toBe(true);
    // Preview loads only March; the import-impact read stamps the verdict.
    const loaded = [drop({ clearedTwinCovers: verdict })];
    expect(markBankCsvImportRows([refless()], loaded, options)).toEqual([
      "skip_visible_row",
    ]);
    // Same for a broken twin whose partner is out of range.
    const crossVerdict = budgetActualsClearedTwinStillCovers(
      drop(),
      indexClearedTwinPartners([drop(), keep(GIRO, { date: "2030-02-27" })]),
    );
    expect(crossVerdict).toBe(false);
    expect(
      markBankCsvImportRows(
        [refless()],
        [drop({ clearedTwinCovers: crossVerdict })],
        options,
      ),
    ).toEqual(["save"]);
  });
});

describe("exact same-line hash skips stay (A4 pin)", () => {
  const sameLine: BankCsvDupImpactRow = {
    ...refless(),
    ref: "SYNTHREF0001",
    refSource: "servicer",
  };

  for (const [label, existing] of [
    ...BROKEN,
    ["sound twin", [drop(), keep(CARD)]] as [
      string,
      BankCsvDupImpactExisting[],
    ],
  ]) {
    it(`same import hash as a cleared row (${label}) → skip_duplicate`, () => {
      expect(markBankCsvImportRows([sameLine], existing, options)).toEqual([
        "skip_duplicate",
      ]);
    });
  }

  it("old plain ref: alias of a broken cleared row → skip_duplicate", () => {
    const primary = camtHash("SYNTHREF0001");
    const alias = bankCsvImportHashLookupKeys(primary).find(
      (key) => key !== primary,
    );
    expect(alias).toBeTruthy();
    expect(
      markBankCsvImportRows([sameLine], [drop({ importHash: alias })], options),
    ).toEqual(["skip_duplicate"]);
  });

  it("legacy content hash of a broken cleared row is claimed → skip_duplicate", () => {
    const legacy = bankCsvLegacyContentHash({
      date: DATE,
      amount: AMOUNT,
      description: "SYNTH SHOP",
      flow: "expense",
    });
    expect(
      markBankCsvImportRows(
        [sameLine],
        [drop({ importHash: legacy, transferPairId: null })],
        options,
      ),
    ).toEqual(["skip_duplicate"]);
  });
});

describe("re-import safety (A6)", () => {
  it("the same file twice: second run saves nothing", () => {
    const existing = [drop(), keep(GIRO)];
    const line = refless();
    expect(markBankCsvImportRows([line], existing, options)).toEqual(["save"]);
    // First save stored the line under its own hash (visible).
    const storedHash = bankCsvImportKeyCandidates({
      date: line.date,
      amount: line.amount,
      description: line.description,
      flow: line.flow,
      accountKeyScope: CARD,
    }).primary;
    const after = [
      ...existing,
      {
        date: DATE,
        amount: AMOUNT,
        flow: "expense" as const,
        accountId: CARD,
        importHash: storedHash,
        cleared: false,
        transferPairId: null,
        payee: "SYNTH SHOP",
      },
    ];
    expect(markBankCsvImportRows([line], after, options)).toEqual([
      "skip_duplicate",
    ]);
    expect(analyzeBankCsvDupImpact([line], after, options).newCount).toBe(0);
  });
});

describe("Holen paths (A5): content hash and remint identity", () => {
  const PAYEE =
    "SYNTH STEUERAMT ERSTATT.00000000042 EST-VERANL. 30 EREF: 00000000042 EST-";
  const holenRow = (partial: Partial<BankCsvDupImpactExisting> = {}) =>
    drop({
      importHash: "bankais:finapi:PA:1000001:2000001",
      payee: PAYEE,
      statementSource: "ais",
      ...partial,
    });
  const contentKey = budgetActualsContentKey({
    date: DATE,
    amount: AMOUNT,
    description: PAYEE,
    flow: "expense",
  });
  const ident = budgetActualsSoftIdentityKey({
    accountId: CARD,
    date: DATE,
    amount: AMOUNT,
    flow: "expense",
  });
  const index = (rows: BankCsvDupImpactExisting[]) =>
    budgetActualsHolenDedupeIndex(
      budgetActualsDropBrokenClearedTwins(rows, indexClearedTwinPartners(rows)),
    );
  const remintSkips = (rows: BankCsvDupImpactExisting[]) =>
    budgetActualsAisIdentityImportShouldSkip({
      incomingHash: "bankais:finapi:PA:1000002:2000002",
      incomingPayee: PAYEE,
      incomingAccountId: CARD,
      existing: (ident && index(rows).aisIdentityRows.get(ident)) || [],
      matchedInBatch: 0,
    });

  it("a sound twin still blocks the content hash and the remint", () => {
    const rows = [holenRow(), keep(CARD)];
    expect(index(rows).contentSeen.get(CARD)?.has(contentKey)).toBe(true);
    expect(remintSkips(rows)).toBe(true);
  });

  it("a visible Holen row blocks both (control)", () => {
    const rows = [holenRow({ cleared: false, transferPairId: null })];
    expect(index(rows).contentSeen.get(CARD)?.has(contentKey)).toBe(true);
    expect(remintSkips(rows)).toBe(true);
  });

  for (const [label, rows] of [
    ["cross-account drop", [holenRow(), keep(GIRO)]],
    ["orphan drop", [holenRow()]],
    ["cleared row without a pair id", [holenRow({ transferPairId: null })]],
  ] as Array<[string, BankCsvDupImpactExisting[]]>) {
    it(`${label} blocks neither`, () => {
      expect(index(rows).contentSeen.get(CARD)?.has(contentKey) ?? false).toBe(
        false,
      );
      expect(remintSkips(rows)).toBe(false);
    });
  }
});
