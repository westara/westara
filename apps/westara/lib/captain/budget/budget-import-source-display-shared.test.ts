import { describe, expect, it } from "vitest";

import {
  budgetTransactionShowsImportProvenance,
  buildAccountNameByIdMap,
  buildBudgetImportSourceDisplay,
  buildReconcileDropImportHash,
  countBudgetImportProvenance,
  parseReconcileDropImportHash,
  resolveBudgetImportAccountName,
  resolveBudgetImportSourceKind,
  splitAccountNameLines,
} from "@/lib/captain/budget/budget-import-source-display-shared";

const names = new Map([
  ["a1", "Giro Haushalt"],
  ["a2", "  Savings  "],
]);

describe("resolveBudgetImportAccountName", () => {
  it("resolves known ids and ignores blank/missing", () => {
    expect(resolveBudgetImportAccountName("a1", names)).toBe("Giro Haushalt");
    expect(resolveBudgetImportAccountName("  a1  ", names)).toBe(
      "Giro Haushalt",
    );
    expect(resolveBudgetImportAccountName("missing", names)).toBeNull();
    expect(resolveBudgetImportAccountName(null, names)).toBeNull();
    expect(resolveBudgetImportAccountName("a1", null)).toBeNull();
  });
});

describe("buildBudgetImportSourceDisplay", () => {
  it("is empty when neither account nor note", () => {
    expect(
      buildBudgetImportSourceDisplay({
        accountId: null,
        importNote: "  ",
        accountNameById: names,
      }),
    ).toEqual({
      kind: null,
      accountName: null,
      importNote: null,
      empty: true,
      title: null,
      mobileLine: null,
      primary: null,
      secondary: null,
    });
  });

  it("shows account only", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: "a1",
      importNote: null,
      accountNameById: names,
    });
    expect(d.empty).toBe(false);
    expect(d.kind).toBeNull();
    expect(d.accountName).toBe("Giro Haushalt");
    expect(d.importNote).toBeNull();
    expect(d.title).toBe("Giro Haushalt");
    expect(d.mobileLine).toBe("Giro Haushalt");
  });

  it("shows note only when no account", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: null,
      importNote: "  Mar CAMT  ",
      accountNameById: names,
    });
    expect(d.accountName).toBeNull();
    expect(d.importNote).toBe("Mar CAMT");
    expect(d.title).toBe("Mar CAMT");
    expect(d.mobileLine).toBe("Mar CAMT");
  });

  it("hides auto run stamps from the cell, keeps them in the tooltip", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: "a1",
      importNote: "16 Jul 2026, 14:32",
      importHash: "bankais:finapi:1",
      accountNameById: names,
    });
    expect(d.kind).toBe("bank");
    expect(d.accountName).toBe("Giro Haushalt");
    expect(d.importNote).toBeNull();
    expect(d.title).toBe("Giro Haushalt · 16 Jul 2026, 14:32");
    expect(d.mobileLine).toBe("Giro Haushalt");
  });

  it("keeps a custom CSV label next to the account", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: "a1",
      importNote: "Mar CAMT",
      importHash: "bankcsv:abc",
      accountNameById: names,
    });
    expect(d.kind).toBe("csv");
    expect(d.importNote).toBe("Mar CAMT");
    expect(d.mobileLine).toBe("Giro Haushalt · Mar CAMT");
  });

  it("shows the account once when the run label is the account name", () => {
    const cards = new Map([["c1", "MM · Kreditkartenkonto · 1234"]]);
    for (const importNote of [
      "MM · Kreditkartenkonto · 1234",
      "Kreditkartenkonto 1234",
    ]) {
      const d = buildBudgetImportSourceDisplay({
        accountId: "c1",
        importNote,
        importHash: "bankcsv:abc",
        accountNameById: cards,
      });
      expect(d.title).toBe("MM · Kreditkartenkonto · 1234");
      expect(d.mobileLine).toBe("MM · Kreditkartenkonto · 1234");
      expect(d.primary).toBe("Kreditkartenkonto");
      expect(d.secondary).toBe("MM · •• 1234");
    }
  });

  it("keeps an own run label on the second line", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: "a1",
      importNote: "Mar CAMT",
      accountNameById: names,
    });
    expect(d.primary).toBe("Giro Haushalt");
    expect(d.secondary).toBe("Mar CAMT");
  });

  it("splits only names that end in the last four", () => {
    expect(splitAccountNameLines("Kontokorrent · MB 0042")).toEqual({
      primary: "Kontokorrent",
      secondary: "MB · •• 0042",
    });
    expect(splitAccountNameLines("Giro · 0042")).toEqual({
      primary: "Giro",
      secondary: "•• 0042",
    });
    for (const name of ["Giro Haushalt", "Urlaub 2026", "1234"]) {
      expect(splitAccountNameLines(name)).toEqual({
        primary: name,
        secondary: null,
      });
    }
  });

  it("omits account line when id unknown (never show uuid)", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: "ghost",
      importNote: "Run A",
      accountNameById: names,
    });
    expect(d.accountName).toBeNull();
    expect(d.importNote).toBe("Run A");
    expect(d.mobileLine).toBe("Run A");
  });
});

describe("reconcile drop import hash", () => {
  const pairId = "00000000-0000-4000-8000-000000000099";

  it("round-trips an Autopilot previous category", () => {
    const hash = buildReconcileDropImportHash(pairId, {
      category: "Dining / Cafés",
      flow: "expense",
    });
    expect(parseReconcileDropImportHash(hash)).toEqual({
      pairId,
      previousCategory: "Dining / Cafés",
      previousFlow: "expense",
    });
    expect(resolveBudgetImportSourceKind(hash)).toBeNull();
  });

  it("parses a pair-only drop hash", () => {
    expect(
      parseReconcileDropImportHash(buildReconcileDropImportHash(pairId)),
    ).toEqual({
      pairId,
      previousCategory: null,
      previousFlow: null,
    });
  });
});

describe("countBudgetImportProvenance", () => {
  it("splits Open Banking, CSV, and other hashes", () => {
    expect(
      countBudgetImportProvenance([
        { importHash: "bankais:finapi:1" },
        { importHash: "bankais:finapi:2" },
        { importHash: "bankcsv:abc" },
        { importHash: "legacy" },
        { importHash: null },
      ]),
    ).toEqual({ bank: 2, csv: 1, other: 1 });
  });

  it("does not treat a reconcile drop hash as an import", () => {
    expect(resolveBudgetImportSourceKind("reconcile:drop:pair-1")).toBeNull();
    expect(budgetTransactionShowsImportProvenance("bankcsv:1")).toBe(true);
    expect(
      budgetTransactionShowsImportProvenance("reconcile:drop:pair-1"),
    ).toBe(false);
    expect(
      countBudgetImportProvenance([
        { importHash: "reconcile:drop:pair-1" },
        { importHash: null },
      ]),
    ).toEqual({ bank: 0, csv: 0, other: 0 });
    expect(
      buildBudgetImportSourceDisplay({
        importHash: "reconcile:drop:pair-1",
      }).kind,
    ).toBeNull();
  });
});

describe("buildAccountNameByIdMap", () => {
  it("trims and skips blanks", () => {
    const map = buildAccountNameByIdMap([
      { id: "x", name: "  Main  " },
      { id: "", name: "Nope" },
      { id: "y", name: "" },
    ]);
    expect(map.get("x")).toBe("Main");
    expect(map.has("y")).toBe(false);
    expect(map.size).toBe(1);
  });

  it("drops a holder-name note that repeats the account owner", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: "a1",
      importNote: "mario muster",
      importHash: "bankcsv:abc",
      accountNameById: names,
      accountOwnerById: new Map([["a1", "Mario Muster"]]),
    });
    expect(d.importNote).toBeNull();
    expect(d.mobileLine).toBe("Giro Haushalt");
    expect(d.title).toBe("Giro Haushalt · mario muster");
  });

  it("keeps a holder name that differs from the owner", () => {
    const d = buildBudgetImportSourceDisplay({
      accountId: "a1",
      importNote: "Erika Beispiel",
      importHash: "bankcsv:abc",
      accountNameById: names,
      accountOwnerById: new Map([["a1", "Erika Muster"]]),
    });
    expect(d.mobileLine).toBe("Giro Haushalt · Erika Beispiel");
  });
});
