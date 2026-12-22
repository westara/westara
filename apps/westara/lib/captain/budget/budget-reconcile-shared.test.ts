import { describe, expect, it } from "vitest";
import {
  budgetActualsClearedTwinStillCovers,
  indexClearedTwinPartners,
} from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import { buildReconcileDropImportHash } from "@/lib/captain/budget/budget-import-source-display-shared";
import {
  budgetReconcileContextFromHints,
  buildBudgetReconcilePairs,
  buildBudgetReconcileRestoreUpdates,
  collectBudgetReconcilePairIds,
  collectBudgetReconcilePairLineIds,
  hasDuplicateIds,
  importHashesAreRelated,
  importImportMatchScore,
  isImportedBudgetTransaction,
  isOrphanBudgetTransaction,
  isValidBudgetReconcileAcceptPair,
  isValidImportImportAcceptPair,
  isValidReconcileRestoreGroup,
  levenshteinDistance,
  listOrphanBudgetTransactions,
  orientedBudgetReconcilePair,
  payeeSimilarity,
  preferImportedTwin,
  reconcileMatchScore,
  reconcileRestoreKeepRevert,
  resolveBudgetReconcileAcceptKind,
  resolveReconcileAcceptPairId,
  resolveReconcileDropRehome,
  shouldFlipPairToKeepAccount,
  uniqueReconcilePairAccountIds,
} from "@/lib/captain/budget/budget-reconcile-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

function tx(
  partial: Partial<BudgetTransactionRow> & Pick<BudgetTransactionRow, "id">,
): BudgetTransactionRow {
  return {
    date: "2026-07-05",
    payee: "REWE",
    amount: 42.5,
    flow: "expense",
    category: "Groceries",
    notes: null,
    accountId: null,
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-07-05T10:00:00.000Z",
    updatedAt: "2026-07-05T10:00:00.000Z",
    ...partial,
  };
}

describe("budget reconcile matching", () => {
  it("scores similar payee and amount", () => {
    const score = reconcileMatchScore(
      tx({
        id: "i1",
        importHash: "bankcsv:1",
        payee: "REWE Markt",
        date: "2026-07-05",
      }),
      tx({ id: "m1", payee: "REWE", date: "2026-07-06" }),
    );
    expect(score).toBeGreaterThan(0.55);
  });

  it("does not treat a split leg as a manual twin", () => {
    const pairs = buildBudgetReconcilePairs([
      tx({
        id: "csv-coffee",
        importHash: "bankcsv:coffee",
        payee: "Cafe",
        amount: 40,
      }),
      tx({
        id: "amazon-leg",
        payee: "Amazon",
        amount: 40,
        splitRole: "leg",
        splitParentId: "amazon",
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("pairs imported and manual rows", () => {
    const pairs = buildBudgetReconcilePairs([
      tx({
        id: "i1",
        importHash: "bankcsv:1",
        payee: "REWE Markt",
        amount: 10,
      }),
      tx({ id: "m1", payee: "REWE", amount: 10, date: "2026-07-05" }),
      tx({
        id: "i2",
        importHash: "bankcsv:2",
        payee: "Salary",
        amount: 99,
        flow: "income",
      }),
    ]);

    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-manual");
    expect(pairs[0]?.importedId).toBe("i1");
    expect(pairs[0]?.manualId).toBe("m1");
  });

  it("pairs CSV and Open Banking twins of the same spend", () => {
    const pairs = buildBudgetReconcilePairs(
      [
        tx({
          id: "csv1",
          importHash: "bankcsv:rewe-1",
          payee: "REWE Markt",
          amount: 12.4,
          accountId: "acc-csv",
        }),
        tx({
          id: "ais1",
          importHash: "bankais:finapi:PA:99:tx-rewe",
          payee: "REWE",
          amount: 12.4,
          accountId: "acc-live",
          createdAt: "2026-07-06T10:00:00.000Z",
        }),
      ],
      {
        accountIbanLast4ById: new Map([
          ["acc-csv", "3000"],
          ["acc-live", "3000"],
        ]),
      },
    );
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-import");
    expect(pairs[0]?.importedId).toBe("ais1");
    expect(pairs[0]?.manualId).toBe("csv1");
  });

  it("pairs reconnect hash cousins even when payee text drifted", () => {
    const pairs = buildBudgetReconcilePairs([
      tx({
        id: "legacy",
        importHash: "bankais:finapi:tx-fin-1",
        payee: "PAYPAL *OLD",
        amount: 8,
      }),
      tx({
        id: "scoped",
        importHash: "bankais:finapi:0043:tx-fin-1",
        payee: "PAYPAL *NEW",
        amount: 8,
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-import");
    expect(
      importHashesAreRelated(
        "bankais:finapi:tx-fin-1",
        "bankais:finapi:0043:tx-fin-1",
      ),
    ).toBe(true);
  });

  it("pairs PA-scoped Holen cousins with last-4 hashes even when payee and short ids differ", () => {
    const pairs = buildBudgetReconcilePairs([
      tx({
        id: "old",
        importHash: "bankais:finapi:0043:99",
        payee: "Kartenzahlung\nREWE SAGT DANKE Neustadt",
        amount: 4.63,
        accountId: "giro",
      }),
      tx({
        id: "pa",
        importHash: "bankais:finapi:PA:991234:99",
        payee: "REWE Markt GmbH\nREWE SAGT DANKE Neustadt",
        amount: 4.63,
        accountId: "giro",
        createdAt: "2026-08-20T10:00:00.000Z",
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-import");
    expect(pairs[0]?.importedId).toBe("pa");
    expect(pairs[0]?.manualId).toBe("old");
    expect(
      importHashesAreRelated(
        "bankais:finapi:PA:991234:99",
        "bankais:finapi:0043:99",
      ),
    ).toBe(true);
  });

  it("pairs a CSV Girocard slip with the Holen merchant line", () => {
    const csv = tx({
      id: "csv",
      importHash:
        "bankcsv:2026-09-18|-3.43|rewe sagt danke. 40000001/musterweg/musterstadt nord/d17.09.2026 um 12:00:00 uhr 40000002/000001/ect",
      payee: "REWE SAGT DANKE",
      amount: 3.43,
      date: "2026-09-18",
      accountId: "giro",
    });
    const bank = tx({
      id: "ais",
      importHash:
        "bankais:banksapi:PA:0000BEEF:DE89370400440532013000:00c0ffee",
      payee:
        "REWE Markt GmbH\nREWE SAGT DANKE. 40000001/Musterweg/Musterstadt Nord/D17.09.2026 um 12:00:00 Uhr 40000002/000001/ECTL",
      amount: 3.43,
      date: "2026-09-18",
      accountId: "giro",
      createdAt: "2026-09-18T12:00:00.000Z",
    });
    expect(importImportMatchScore(csv, bank)).toBe(1);
    const pairs = buildBudgetReconcilePairs([csv, bank]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-import");
    expect(pairs[0]?.importedId).toBe("ais");
    expect(pairs[0]?.manualId).toBe("csv");
  });

  it("pairs a ref-keyed file row with the Holen merchant line", () => {
    const csv = tx({
      id: "csv",
      importHash:
        "bankcsv:11111111-1111-4111-8111-111111111111:ref:FAKESLIPREF00000001:-3.43",
      payee:
        "REWE SAGT DANKE. 40000001/Musterweg/Musterstadt Nord/D17.09.2026 um 12:00:00 Uhr 40000002/000001/ECT",
      amount: 3.43,
      date: "2026-09-18",
      accountId: "giro",
    });
    const bank = tx({
      id: "ais",
      importHash:
        "bankais:banksapi:PA:0000BEEF:DE89370400440532013000:00c0ffee",
      payee:
        "REWE Markt GmbH\nREWE SAGT DANKE. 40000001/Musterweg/Musterstadt Nord/D17.09.2026 um 12:00:00 Uhr 40000002/000001/ECTL",
      amount: 3.43,
      date: "2026-09-18",
      accountId: "giro",
      createdAt: "2026-09-18T12:00:00.000Z",
    });
    expect(importImportMatchScore(csv, bank)).toBe(1);
    const pairs = buildBudgetReconcilePairs([csv, bank]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-import");
    expect(pairs[0]?.importedId).toBe("ais");
    expect(pairs[0]?.manualId).toBe("csv");
  });

  it("does not pair two REWE slips that share a terminal but not the clock time", () => {
    expect(
      importImportMatchScore(
        tx({
          id: "csv",
          importHash:
            "bankcsv:2026-09-18|-3.43|rewe sagt danke. 40000001/musterweg/musterstadt nord/d17.09.2026 um 10:30:00 uhr 40000002/000002/ect",
          payee: "REWE SAGT DANKE",
          amount: 3.43,
          date: "2026-09-18",
          accountId: "giro",
        }),
        tx({
          id: "ais",
          importHash: "bankais:banksapi:PA:1:2",
          payee:
            "REWE Markt GmbH\nREWE SAGT DANKE. 40000001/Musterweg/Musterstadt Nord/D17.09.2026 um 12:00:00 Uhr 40000002/000001/ECTL",
          amount: 3.43,
          date: "2026-09-18",
          accountId: "giro",
        }),
      ),
    ).toBe(0);
  });

  it("does not pair two same-day CSV lines with different hashes", () => {
    expect(
      buildBudgetReconcilePairs([
        tx({ id: "c1", importHash: "bankcsv:1", payee: "REWE", amount: 42.5 }),
        tx({ id: "c2", importHash: "bankcsv:2", payee: "REWE", amount: 42.5 }),
      ]),
    ).toHaveLength(0);
  });

  it("does not pair two unrelated Open Banking lines", () => {
    expect(
      importImportMatchScore(
        tx({
          id: "a",
          importHash: "bankais:finapi:tx-a",
          payee: "Netflix",
          amount: 13.99,
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:tx-b",
          payee: "Spotify",
          amount: 13.99,
        }),
      ),
    ).toBe(0);
  });

  it("does not pair same-account Netflix vs Spotify at the same amount", () => {
    expect(
      importImportMatchScore(
        tx({
          id: "a",
          importHash: "bankais:finapi:tx-a",
          payee: "SEPA LASTSCHRIFT NETFLIX",
          amount: 13.99,
          accountId: "cash-giro",
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:tx-b",
          payee: "SEPA LASTSCHRIFT SPOTIFY",
          amount: 13.99,
          accountId: "cash-giro",
        }),
      ),
    ).toBe(0);
  });

  it("still pairs identical Grok card replay with the same Umsatz vom day", () => {
    const payee =
      "GROK XAI\nUS WWW.GROK.COM USD 5,00 Umsatz vom 15.08.2026 Visa Hauptkarte";
    expect(
      importImportMatchScore(
        tx({
          id: "a",
          importHash: "bankais:finapi:PA:1:1",
          payee,
          amount: 4.38,
          date: "2026-08-18",
          accountId: "card",
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:PA:1:2",
          payee,
          amount: 4.38,
          date: "2026-08-18",
          accountId: "card",
        }),
      ),
    ).toBe(1);
  });

  it("does not pair two Holen card slips with different REF numbers", () => {
    expect(
      importImportMatchScore(
        tx({
          id: "a",
          importHash: "bankais:finapi:PA:1:1",
          payee: "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
          amount: 50,
          accountId: "giro",
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:PA:1:2",
          payee: "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518/250101",
          amount: 50,
          accountId: "giro",
        }),
      ),
    ).toBe(0);
  });

  it("still pairs Holen twins that share the same REF", () => {
    const payee = "CTL/NPIN 37040044/0532013000/1/1230 REF 435518/250101";
    expect(
      importImportMatchScore(
        tx({
          id: "a",
          importHash: "bankais:finapi:PA:1:1",
          payee,
          amount: 50,
          accountId: "giro",
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:PA:1:2",
          payee,
          amount: 50,
          accountId: "giro",
        }),
      ),
    ).toBe(1);
  });

  it("still pairs Holen with a REF against a shorter CSV without one", () => {
    const holen = tx({
      id: "ais",
      importHash: "bankais:finapi:PA:1:1",
      payee: "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
      amount: 50,
      accountId: "giro",
    });
    const csv = tx({
      id: "csv",
      importHash: "bankcsv:card-1",
      payee: "TL/ 37040044/0532013000/1/1230",
      amount: 50,
      accountId: "giro",
    });
    expect(importImportMatchScore(holen, csv)).toBeGreaterThanOrEqual(0.62);
    const pairs = buildBudgetReconcilePairs([holen, csv]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-import");
    expect(pairs[0]?.importedId).toBe("ais");
    expect(pairs[0]?.manualId).toBe("csv");
  });

  it("still pairs a renamed Holen title when only bankPayee has the REF", () => {
    expect(
      importImportMatchScore(
        tx({
          id: "ais",
          importHash: "bankais:finapi:PA:1:1",
          payee: "Card 37040044",
          bankPayee: "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
          amount: 50,
          accountId: "giro",
        }),
        tx({
          id: "csv",
          importHash: "bankcsv:card-1",
          payee: "Card 37040044",
          amount: 50,
          accountId: "giro",
        }),
      ),
    ).toBeGreaterThanOrEqual(0.62);
  });

  it("does not pair import and manual when REF numbers differ", () => {
    expect(
      reconcileMatchScore(
        tx({
          id: "i1",
          importHash: "bankcsv:1",
          payee: "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
          amount: 50,
        }),
        tx({
          id: "m1",
          payee: "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518/250101",
          amount: 50,
        }),
      ),
    ).toBe(0);
  });

  it("does not pair two same-day Grok card charges with different Umsatz vom dates", () => {
    expect(
      importImportMatchScore(
        tx({
          id: "a",
          importHash: "bankais:finapi:PA:1:1800001009",
          payee:
            "GROK XAI\nUS WWW.GROK.COM USD 5,00 KURS: 1,152074 Umsatz vom 15.08.2026 Visa Hauptkarte",
          amount: 4.38,
          date: "2026-08-18",
          accountId: "card",
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:PA:1:1800001010",
          payee:
            "GROK XAI\nUS WWW.GROK.COM USD 5,00 KURS: 1,152074 Umsatz vom 14.08.2026 Visa Hauptkarte",
          amount: 4.38,
          date: "2026-08-18",
          accountId: "card",
        }),
      ),
    ).toBe(0);
  });

  it("pairs a renamed bank line with the original bank text on the same account", () => {
    const pairs = buildBudgetReconcilePairs([
      tx({
        id: "named",
        importHash: "bankais:finapi:tx-old",
        payee: "FINANZAMT MUSTER-STADT ERSTATT",
        amount: 1250.55,
        flow: "income",
        date: "2026-08-11",
        accountId: "cash-vr",
      }),
      tx({
        id: "bank",
        importHash: "bankais:finapi:tx-new",
        payee: "ERSTATT.00123456705 EST-VERANL. 24",
        amount: 1250.55,
        flow: "income",
        date: "2026-08-11",
        accountId: "cash-vr",
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("import-import");
  });

  it("does not pair different payees on the same day without a shared account", () => {
    expect(
      importImportMatchScore(
        tx({
          id: "a",
          importHash: "bankais:finapi:tx-a",
          payee: "Netflix",
          amount: 13.99,
          accountId: "cash-1",
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:tx-b",
          payee: "Spotify",
          amount: 13.99,
          accountId: "cash-2",
        }),
      ),
    ).toBe(0);
  });

  it("prefers Open Banking over CSV and validates import twins", () => {
    const csv = tx({
      id: "csv",
      importHash: "bankcsv:1",
      payee: "REWE",
      amount: 10,
    });
    const bank = tx({
      id: "bank",
      importHash: "bankais:finapi:tx-1",
      payee: "REWE",
      amount: 10,
    });
    expect(preferImportedTwin(csv, bank).keep.id).toBe("bank");
    expect(isValidImportImportAcceptPair(bank, csv)).toBe(true);
    expect(isValidBudgetReconcileAcceptPair(bank, csv)).toBe(false);
  });

  it("computes levenshtein distance", () => {
    expect(levenshteinDistance("kitten", "sitting")).toBe(3);
    expect(payeeSimilarity("REWE", "REWE")).toBe(1);
  });

  it("validates accept pairs for server guard", () => {
    const imported = tx({
      id: "i1",
      importHash: "bankcsv:1",
      payee: "REWE Markt",
      amount: 10,
    });
    const manual = tx({ id: "m1", payee: "REWE", amount: 10 });
    expect(isValidBudgetReconcileAcceptPair(imported, manual)).toBe(true);
    expect(isValidBudgetReconcileAcceptPair(manual, imported)).toBe(false);
    expect(isValidBudgetReconcileAcceptPair(imported, imported)).toBe(false);
    expect(
      isImportedBudgetTransaction(
        tx({
          id: "drop",
          importHash: "reconcile:drop:pair-1",
          cleared: false,
        }),
      ),
    ).toBe(false);
    expect(
      isValidReconcileRestoreGroup([{ cleared: true }, { cleared: false }]),
    ).toBe(true);
    expect(isValidReconcileRestoreGroup([{ cleared: true }])).toBe(false);
    expect(hasDuplicateIds(["a", "b"])).toBe(false);
    expect(hasDuplicateIds(["a", "a", "b"])).toBe(true);
    expect(
      collectBudgetReconcilePairIds([
        { transferPairId: "p1" },
        { transferPairId: "p1" },
        { transferPairId: "p2" },
        { transferPairId: null },
      ]),
    ).toEqual(["p1", "p2"]);
    expect(
      collectBudgetReconcilePairLineIds([
        { importedId: "a", manualId: "b" },
        { importedId: "b", manualId: "c" },
        { importedId: " ", manualId: "d" },
      ]),
    ).toEqual(["a", "b", "c", "d"]);
    expect(
      buildBudgetReconcileRestoreUpdates({
        cleared: true,
        importHash: "reconcile:drop:pair-1",
      }),
    ).toEqual({
      cleared: false,
      transferPairId: null,
      importHash: null,
    });
    expect(
      buildBudgetReconcileRestoreUpdates({
        cleared: true,
        importHash: "bankcsv:1",
      }).importHash,
    ).toBe("bankcsv:1");
    expect(
      buildBudgetReconcileRestoreUpdates({
        cleared: false,
        importHash: "bankais:1",
      }),
    ).toEqual({
      cleared: false,
      transferPairId: null,
    });
    expect(
      isValidBudgetReconcileAcceptPair(imported, {
        ...manual,
        amount: 99,
      }),
    ).toBe(false);
  });
});

describe("orphan budget transactions", () => {
  it("flags missing and deleted account ids", () => {
    const live = new Set(["acc-live"]);
    const missing = tx({ id: "o1", accountId: null });
    const deleted = tx({ id: "o2", accountId: "acc-gone" });
    const ok = tx({ id: "ok", accountId: "acc-live" });
    expect(isOrphanBudgetTransaction(missing, live)).toBe(true);
    expect(isOrphanBudgetTransaction(deleted, live)).toBe(true);
    expect(isOrphanBudgetTransaction(ok, live)).toBe(false);
    expect(listOrphanBudgetTransactions([missing, deleted, ok], live)).toEqual([
      missing,
      deleted,
    ]);
  });

  it("lists missing-account rows before live accounts are known", () => {
    const missing = tx({ id: "o1", accountId: null });
    const stale = tx({ id: "o2", accountId: "acc-gone" });
    expect(listOrphanBudgetTransactions([missing, stale], null)).toEqual([
      missing,
    ]);
  });
});

describe("reconcile keep orientation", () => {
  it("swaps keep and drop when flipped", () => {
    const keep = tx({ id: "ais", importHash: "bankais:1", accountId: "acc-a" });
    const drop = tx({ id: "csv", importHash: "bankcsv:1", accountId: "acc-b" });
    const pair = {
      kind: "import-import" as const,
      importedId: keep.id,
      manualId: drop.id,
      score: 0.9,
      imported: keep,
      manual: drop,
    };
    expect(orientedBudgetReconcilePair(pair, false).keepId).toBe("ais");
    expect(orientedBudgetReconcilePair(pair, true).keepId).toBe("csv");
  });

  it("flips only when the drop side is on the chosen account", () => {
    const keep = tx({ id: "ais", importHash: "bankais:1", accountId: "acc-a" });
    const drop = tx({ id: "csv", importHash: "bankcsv:1", accountId: "acc-b" });
    const pair = {
      kind: "import-import" as const,
      importedId: keep.id,
      manualId: drop.id,
      score: 0.9,
      imported: keep,
      manual: drop,
    };
    expect(shouldFlipPairToKeepAccount(pair, "acc-b")).toBe(true);
    expect(shouldFlipPairToKeepAccount(pair, "acc-a")).toBe(false);
    expect(uniqueReconcilePairAccountIds([pair])).toEqual(["acc-a", "acc-b"]);
  });
});

describe("cross-account Abschluss fees", () => {
  const differentLast4 = {
    accountIbanLast4ById: new Map<string, string | null>([
      ["card-6620", "6620"],
      ["card-6621", "6621"],
    ]),
  };

  function fee(
    partial: Partial<BudgetTransactionRow> & Pick<BudgetTransactionRow, "id">,
  ): BudgetTransactionRow {
    return tx({
      payee: "ABSCHLUSS PER",
      amount: 9.5,
      date: "2026-12-02",
      flow: "expense",
      ...partial,
    });
  }

  function ogAndMg(partial?: {
    payee?: string;
    ogHash?: string;
    mgHash?: string;
  }) {
    const payee = partial?.payee ? { payee: partial.payee } : {};
    return [
      fee({
        id: "og",
        importHash: partial?.ogHash ?? "bankais:finapi:tx-og-abschluss",
        accountId: "card-6620",
        ...payee,
      }),
      fee({
        id: "mg",
        importHash: partial?.mgHash ?? "bankais:finapi:tx-mg-abschluss",
        accountId: "card-6621",
        ...payee,
      }),
    ] as const;
  }

  it("02.12 Abschluss fixture does not pair two Holen fees on different last-4", () => {
    const [og, mg] = ogAndMg();
    expect(importImportMatchScore(og, mg, differentLast4)).toBe(0);
    expect(importImportMatchScore(og, mg)).toBe(0);
    expect(
      importImportMatchScore(og, mg, {
        accountIbanLast4ById: new Map<string, string | null>([
          ["card-6620", null],
          ["card-6621", "6621"],
        ]),
      }),
    ).toBe(0);
    expect(buildBudgetReconcilePairs([og, mg], differentLast4)).toEqual([]);
    expect(buildBudgetReconcilePairs([og, mg])).toEqual([]);
    expect(resolveBudgetReconcileAcceptKind(og, mg, differentLast4)).toBeNull();
    expect(resolveBudgetReconcileAcceptKind(og, mg)).toBeNull();
  });

  it("still pairs related AIS hashes across different last-4", () => {
    const [og, mg] = ogAndMg({
      ogHash: "bankais:finapi:0043:99",
      mgHash: "bankais:finapi:PA:991234:99",
    });
    expect(importHashesAreRelated(og.importHash, mg.importHash)).toBe(true);
    expect(importImportMatchScore(og, mg, differentLast4)).toBe(1);
    expect(buildBudgetReconcilePairs([og, mg], differentLast4)).toHaveLength(1);
    expect(resolveBudgetReconcileAcceptKind(og, mg, differentLast4)).toBe(
      "import-import",
    );
  });

  it("still pairs different last-4 rows that share a specific booking ref", () => {
    const payee = "ABSCHLUSS PER EREF: SYNTHREF01";
    const [og, mg] = ogAndMg({
      payee,
      ogHash: "bankais:finapi:tx-og-ref",
      mgHash: "bankais:finapi:tx-mg-ref",
    });
    expect(importHashesAreRelated(og.importHash, mg.importHash)).toBe(false);
    expect(importImportMatchScore(og, mg, differentLast4)).toBe(1);
    expect(buildBudgetReconcilePairs([og, mg], differentLast4)).toHaveLength(1);
    expect(resolveBudgetReconcileAcceptKind(og, mg, differentLast4)).toBe(
      "import-import",
    );
  });

  it("still scores same-account bank soft-identity twins with token overlap as 1", () => {
    const left = fee({
      id: "a",
      importHash: "bankais:finapi:tx-same-a",
      accountId: "card-6620",
    });
    const right = fee({
      id: "b",
      importHash: "bankais:finapi:tx-same-b",
      accountId: "card-6620",
    });
    expect(importImportMatchScore(left, right, differentLast4)).toBe(1);
    expect(
      buildBudgetReconcilePairs([left, right], differentLast4),
    ).toHaveLength(1);
  });

  it("still pairs the same last-4 copied onto two account records", () => {
    const context = {
      accountIbanLast4ById: new Map<string, string | null>([
        ["card-6620-a", "6620"],
        ["card-6620-b", "6620"],
      ]),
    };
    const left = fee({
      id: "copy-a",
      importHash: "bankais:finapi:tx-copy-a",
      accountId: "card-6620-a",
    });
    const right = fee({
      id: "copy-b",
      importHash: "bankais:finapi:tx-copy-b",
      accountId: "card-6620-b",
    });
    expect(importImportMatchScore(left, right, context)).toBe(1);
    expect(buildBudgetReconcilePairs([left, right], context)).toHaveLength(1);
    expect(resolveBudgetReconcileAcceptKind(left, right, context)).toBe(
      "import-import",
    );
  });

  it("scores generic Abschluss fees on different last-4 as 0 for mixed and bank channels", () => {
    const csv = fee({
      id: "mg-csv",
      importHash: "bankcsv:mg-abschluss",
      accountId: "card-6621",
    });
    const og = fee({
      id: "og-ais",
      importHash: "bankais:finapi:tx-og-abschluss",
      accountId: "card-6620",
    });
    const mg = fee({
      id: "mg-ais",
      importHash: "bankais:finapi:tx-mg-abschluss",
      accountId: "card-6621",
    });
    expect(importImportMatchScore(csv, og, differentLast4)).toBe(0);
    expect(importImportMatchScore(og, mg, differentLast4)).toBe(0);
    expect(buildBudgetReconcilePairs([csv, og], differentLast4)).toEqual([]);
    expect(buildBudgetReconcilePairs([og, mg], differentLast4)).toEqual([]);
  });
});

describe("one keep, several reconcile drops", () => {
  const P1 = "00000000-0000-4000-8000-0000000000a1";
  const P2 = "00000000-0000-4000-8000-0000000000a2";
  const P3 = "00000000-0000-4000-8000-0000000000a3";
  const CARD = "acct-card";
  const GIRO = "acct-giro";
  const mintFrom = (ids: string[]) => {
    const queue = [...ids];
    return () => queue.shift() as string;
  };

  it("a keep without a pair id mints one id for pair and drop hash", () => {
    expect(
      resolveReconcileAcceptPairId({
        keepId: "keep",
        keepPairId: null,
        pairRows: [],
        mint: mintFrom([P1, P2]),
      }),
    ).toEqual({ pairId: P1, dropHashId: P1 });
  });

  it("a keep that already heads a reconcile group keeps its pair id", () => {
    const out = resolveReconcileAcceptPairId({
      keepId: "keep",
      keepPairId: P1,
      pairRows: [
        { id: "keep", cleared: false },
        { id: "drop-1", cleared: true },
      ],
      mint: mintFrom([P2, P3]),
    });
    // Same group id; a fresh hash id so two synthetic drop hashes never clash.
    expect(out).toEqual({ pairId: P1, dropHashId: P2 });
  });

  it("a pair id shared with a visible row (transfer leg) is not reused", () => {
    expect(
      resolveReconcileAcceptPairId({
        keepId: "keep",
        keepPairId: P1,
        pairRows: [
          { id: "keep", cleared: false },
          { id: "leg", cleared: false },
        ],
        mint: mintFrom([P2]),
      }),
    ).toEqual({ pairId: P2, dropHashId: P2 });
  });

  it("a keep whose pair id has no drop left gets a fresh id", () => {
    expect(
      resolveReconcileAcceptPairId({
        keepId: "keep",
        keepPairId: P1,
        pairRows: [{ id: "keep", cleared: false }],
        mint: mintFrom([P2]),
      }),
    ).toEqual({ pairId: P2, dropHashId: P2 });
  });

  it("after a second reconcile both drops are still sound twins", () => {
    const first = resolveReconcileAcceptPairId({
      keepId: "keep",
      keepPairId: null,
      pairRows: [],
      mint: mintFrom([P1]),
    });
    const keep = { id: "keep", accountId: CARD, cleared: false };
    const drop1 = {
      id: "drop-1",
      accountId: CARD,
      cleared: true,
      importHash: "bankcsv:synth-1",
      transferPairId: first.pairId,
    };
    const second = resolveReconcileAcceptPairId({
      keepId: "keep",
      keepPairId: first.pairId,
      pairRows: [
        { id: keep.id, cleared: keep.cleared },
        { id: drop1.id, cleared: true },
      ],
      mint: mintFrom([P2]),
    });
    const drop2 = {
      id: "drop-2",
      accountId: CARD,
      cleared: true,
      importHash: buildReconcileDropImportHash(second.dropHashId),
      transferPairId: second.pairId,
    };
    const ledger = [{ ...keep, transferPairId: second.pairId }, drop1, drop2];
    const partners = indexClearedTwinPartners(ledger);
    expect(budgetActualsClearedTwinStillCovers(drop1, partners)).toBe(true);
    expect(budgetActualsClearedTwinStillCovers(drop2, partners)).toBe(true);
    expect(drop2.importHash).not.toBe(buildReconcileDropImportHash(P1));
    // A cross-account keep still leaves its drops broken.
    const cross = indexClearedTwinPartners([
      { ...keep, accountId: GIRO, transferPairId: second.pairId },
      drop1,
      drop2,
    ]);
    expect(budgetActualsClearedTwinStillCovers(drop1, cross)).toBe(false);
  });

  it("restore accepts 1 keep + N drops; 1 + 1 is unchanged", () => {
    expect(
      isValidReconcileRestoreGroup([{ cleared: false }, { cleared: true }]),
    ).toBe(true);
    expect(
      isValidReconcileRestoreGroup([
        { cleared: true },
        { cleared: false },
        { cleared: true },
      ]),
    ).toBe(true);
    expect(
      isValidReconcileRestoreGroup([
        { cleared: false },
        { cleared: false },
        { cleared: true },
      ]),
    ).toBe(false);
    expect(
      isValidReconcileRestoreGroup([{ cleared: true }, { cleared: true }]),
    ).toBe(false);
    expect(
      isValidReconcileRestoreGroup([{ cleared: false }, { cleared: false }]),
    ).toBe(false);
    expect(isValidReconcileRestoreGroup([{ cleared: false }])).toBe(false);
    expect(isValidReconcileRestoreGroup([])).toBe(false);
  });

  it("restore reverts the keep category from the earliest drop that recorded one", () => {
    const at = (iso: string) => new Date(iso);
    expect(
      reconcileRestoreKeepRevert([
        {
          id: "keep",
          cleared: false,
          importHash: "bankcsv:k",
          // Written by the last accept, together with its newest drop.
          updatedAt: at("2030-01-02T00:00:00Z"),
        },
        {
          id: "drop-2",
          cleared: true,
          importHash: buildReconcileDropImportHash(P2, {
            category: "Dining",
            flow: "expense",
          }),
          updatedAt: at("2030-01-02T00:00:00Z"),
        },
        {
          id: "drop-0",
          cleared: true,
          importHash: buildReconcileDropImportHash(P3),
          updatedAt: at("2029-12-31T00:00:00Z"),
        },
        {
          id: "drop-1",
          cleared: true,
          importHash: buildReconcileDropImportHash(P1, {
            category: "Groceries",
            flow: "expense",
          }),
          updatedAt: at("2030-01-01T00:00:00Z"),
        },
      ]),
    ).toEqual({ category: "Groceries", flow: "expense" });
    expect(
      reconcileRestoreKeepRevert([
        {
          id: "keep",
          cleared: false,
          importHash: "bankcsv:k",
          updatedAt: null,
        },
        { id: "drop", cleared: true, importHash: "bankcsv:d", updatedAt: null },
      ]),
    ).toBeNull();
    // 1 + 1 as before.
    expect(
      reconcileRestoreKeepRevert([
        {
          id: "keep",
          cleared: false,
          importHash: "bankcsv:k",
          updatedAt: null,
        },
        {
          id: "drop",
          cleared: true,
          importHash: buildReconcileDropImportHash(P1, {
            category: "Groceries",
            flow: "expense",
          }),
          updatedAt: null,
        },
      ]),
    ).toEqual({ category: "Groceries", flow: "expense" });
  });
});

describe("card and Giro sharing a last-4 are two accounts (S2-8)", () => {
  const sharedTail = new Map<string, string | null>([
    ["card", "5790"],
    ["giro", "5790"],
  ]);
  const csvOnCard = tx({
    id: "csv-card",
    importHash: "bankcsv:synth-card-1",
    payee: "SYNTH SHOP",
    amount: 18.4,
    accountId: "card",
  });
  const aisOnGiro = tx({
    id: "ais-giro",
    importHash: "bankais:finapi:PA:77:tx-synth",
    payee: "SYNTH SHOP",
    amount: 18.4,
    accountId: "giro",
    createdAt: "2026-07-06T10:00:00.000Z",
  });

  it("does not pair or accept a card line against a Giro line on a shared tail", () => {
    const context = {
      accountIbanLast4ById: sharedTail,
      accountProductKindById: new Map([
        ["card", "card" as const],
        ["giro", "giro" as const],
      ]),
    };
    expect(buildBudgetReconcilePairs([csvOnCard, aisOnGiro], context)).toEqual(
      [],
    );
    expect(
      resolveBudgetReconcileAcceptKind(aisOnGiro, csvOnCard, context),
    ).toBeNull();
  });

  it("same or unknown kinds keep the shared-tail match", () => {
    for (const kinds of [
      new Map([
        ["card", "giro" as const],
        ["giro", "giro" as const],
      ]),
      new Map([
        ["card", null],
        ["giro", "giro" as const],
      ]),
      undefined,
    ]) {
      const context = {
        accountIbanLast4ById: sharedTail,
        accountProductKindById: kinds,
      };
      expect(
        buildBudgetReconcilePairs([csvOnCard, aisOnGiro], context),
      ).toHaveLength(1);
    }
  });

  it("badge hints carry tails and kinds into the same context as the sheet", () => {
    const context = budgetReconcileContextFromHints({
      ibanLast4ById: { card: "5790", giro: "5790" },
      productKindById: { card: "card", giro: "giro" },
    });
    expect(context?.accountIbanLast4ById?.get("giro")).toBe("5790");
    expect(context?.accountProductKindById?.get("card")).toBe("card");
    expect(buildBudgetReconcilePairs([csvOnCard, aisOnGiro], context)).toEqual(
      [],
    );
    expect(budgetReconcileContextFromHints(null)).toBeUndefined();
  });
});

describe("undo keeps a later manual edit on the keep (#392 S3-6)", () => {
  const P1 = "00000000-0000-4000-8000-0000000000d1";
  const at = (iso: string) => new Date(iso);
  const autopilotDrop = {
    id: "drop",
    cleared: true,
    importHash: buildReconcileDropImportHash(P1, {
      category: "Groceries",
      flow: "expense",
    }),
    updatedAt: at("2030-01-01T10:00:00.000Z"),
  };

  it("reverts when the keep was last written by the accept", () => {
    expect(
      reconcileRestoreKeepRevert([
        {
          id: "keep",
          cleared: false,
          importHash: "bankcsv:k",
          updatedAt: at("2030-01-01T10:00:00.000Z"),
        },
        autopilotDrop,
      ]),
    ).toEqual({ category: "Groceries", flow: "expense" });
  });

  it("does not revert when the keep was edited after its last drop", () => {
    expect(
      reconcileRestoreKeepRevert([
        {
          id: "keep",
          cleared: false,
          importHash: "bankcsv:k",
          updatedAt: at("2030-01-02T09:00:00.000Z"),
        },
        autopilotDrop,
      ]),
    ).toBeNull();
  });
});

describe("a dropped keep brings its earlier drops along (#392 S2-5)", () => {
  const at = (iso: string) => new Date(iso);
  const NEW = "00000000-0000-4000-8000-0000000000c1";
  const OLD = "00000000-0000-4000-8000-0000000000c2";

  it("re-homes the earlier drops and strips the old keep's Autopilot note", () => {
    const out = resolveReconcileDropRehome({
      dropId: "old-keep",
      dropPairId: OLD,
      newPairId: NEW,
      pairRows: [
        {
          id: "old-keep",
          cleared: false,
          importHash: "bankcsv:old-keep",
          updatedAt: at("2030-01-01T10:00:00.000Z"),
        },
        {
          id: "old-drop-1",
          cleared: true,
          importHash: buildReconcileDropImportHash(OLD, {
            category: "Groceries",
            flow: "expense",
          }),
          updatedAt: at("2030-01-01T10:00:00.000Z"),
        },
        {
          id: "old-drop-2",
          cleared: true,
          importHash: "bankcsv:old-drop-2",
          updatedAt: at("2030-01-01T10:00:00.000Z"),
        },
      ],
    });
    expect(out?.rows).toEqual([
      { id: "old-drop-1", importHash: buildReconcileDropImportHash(OLD) },
      { id: "old-drop-2", importHash: "bankcsv:old-drop-2" },
    ]);
    expect(out?.dropRevert).toEqual({ category: "Groceries", flow: "expense" });
  });

  it("no re-home without a pair id, on the same id, or when a visible row shares it", () => {
    const rows = [
      {
        id: "old-keep",
        cleared: false,
        importHash: null,
        updatedAt: null,
      },
      { id: "leg", cleared: false, importHash: null, updatedAt: null },
    ];
    expect(
      resolveReconcileDropRehome({
        dropId: "old-keep",
        dropPairId: null,
        newPairId: NEW,
        pairRows: [],
      }),
    ).toBeNull();
    expect(
      resolveReconcileDropRehome({
        dropId: "old-keep",
        dropPairId: NEW,
        newPairId: NEW,
        pairRows: rows,
      }),
    ).toBeNull();
    expect(
      resolveReconcileDropRehome({
        dropId: "old-keep",
        dropPairId: OLD,
        newPairId: NEW,
        pairRows: rows,
      }),
    ).toBeNull();
  });

  it("an old keep edited after its drops keeps that edit (no revert)", () => {
    const out = resolveReconcileDropRehome({
      dropId: "old-keep",
      dropPairId: OLD,
      newPairId: NEW,
      pairRows: [
        {
          id: "old-keep",
          cleared: false,
          importHash: null,
          updatedAt: at("2030-01-03T10:00:00.000Z"),
        },
        {
          id: "old-drop",
          cleared: true,
          importHash: buildReconcileDropImportHash(OLD, {
            category: "Groceries",
            flow: "expense",
          }),
          updatedAt: at("2030-01-01T10:00:00.000Z"),
        },
      ],
    });
    expect(out?.rows).toHaveLength(1);
    expect(out?.dropRevert).toBeNull();
  });
});
