import { describe, expect, it } from "vitest";
import {
  bankCsvImpactSkipIsOpenBankingOnly,
  bankCsvSaveFiltersReducer,
  bankCsvSaveOptionsAreDefault,
  clampBankCsvTablePage,
  filterBankCsvReviewRows,
  formatBankCsvFlagLabels,
  initialBankCsvSaveFiltersState,
  parseOptionalBalance,
  presentBankCsvImpact,
  sortBankCsvReviewRowsLatestFirst,
} from "@/lib/captain/ai/bank-csv-import-ui-shared";

describe("bankCsvImpactSkipIsOpenBankingOnly", () => {
  it("is true only when every skip is an AIS twin", () => {
    expect(bankCsvImpactSkipIsOpenBankingOnly(12, 12)).toBe(true);
    expect(bankCsvImpactSkipIsOpenBankingOnly(12, 8)).toBe(false);
    expect(bankCsvImpactSkipIsOpenBankingOnly(0, 0)).toBe(false);
  });
});

describe("presentBankCsvImpact", () => {
  const base = {
    mode: "add" as const,
    newCount: 25,
    skipped: 34,
    aisSkipped: 34,
    removeCount: 0,
    total: 59,
  };

  it("stays on dashes while the check is running or missing", () => {
    expect(
      presentBankCsvImpact({ analyzing: true, error: false, analysis: base }),
    ).toEqual({ kind: "checking" });
    expect(
      presentBankCsvImpact({ analyzing: false, error: false, analysis: null }),
    ).toEqual({ kind: "checking" });
  });

  it("prefers the error over a finished count", () => {
    expect(
      presentBankCsvImpact({ analyzing: false, error: true, analysis: base }),
    ).toEqual({ kind: "error" });
  });

  it("uses one sentence when nothing will be added", () => {
    expect(
      presentBankCsvImpact({
        analyzing: false,
        error: false,
        analysis: { ...base, newCount: 0, total: 34 },
      }),
    ).toEqual({ kind: "quiet", warnRemove: false });
    expect(
      presentBankCsvImpact({
        analyzing: false,
        error: false,
        analysis: { ...base, newCount: 0, skipped: 0, aisSkipped: 0, total: 0 },
      }),
    ).toEqual({ kind: "quiet", warnRemove: false });
  });

  it("pairs new lines with an Open Banking skip", () => {
    expect(
      presentBankCsvImpact({ analyzing: false, error: false, analysis: base }),
    ).toEqual({
      kind: "pair",
      addCount: 25,
      skipCount: 34,
      skipReason: "open_banking",
      removeCount: 0,
    });
  });

  it("names a mixed or file duplicate as already saved", () => {
    expect(
      presentBankCsvImpact({
        analyzing: false,
        error: false,
        analysis: { ...base, skipped: 4, aisSkipped: 1, total: 29 },
      }),
    ).toEqual({
      kind: "pair",
      addCount: 25,
      skipCount: 4,
      skipReason: "saved",
      removeCount: 0,
    });
  });

  it("keeps a zero skip so the pair stays two cells", () => {
    expect(
      presentBankCsvImpact({
        analyzing: false,
        error: false,
        analysis: { ...base, skipped: 0, aisSkipped: 0, total: 25 },
      }),
    ).toEqual({
      kind: "pair",
      addCount: 25,
      skipCount: 0,
      skipReason: null,
      removeCount: 0,
    });
  });

  it("counts only Open Banking as a skip when replace refreshes file lines", () => {
    expect(
      presentBankCsvImpact({
        analyzing: false,
        error: false,
        analysis: {
          mode: "replace",
          newCount: 2,
          skipped: 5,
          aisSkipped: 1,
          removeCount: 3,
          total: 7,
        },
      }),
    ).toEqual({
      kind: "pair",
      addCount: 2,
      skipCount: 1,
      skipReason: "open_banking",
      removeCount: 3,
    });
  });

  it("keeps a refresh-only replace as one sentence", () => {
    expect(
      presentBankCsvImpact({
        analyzing: false,
        error: false,
        analysis: {
          mode: "replace",
          newCount: 0,
          skipped: 4,
          aisSkipped: 0,
          removeCount: 0,
          total: 4,
        },
      }),
    ).toEqual({ kind: "quiet", warnRemove: false });
  });

  it("warns when replace drops lines and adds nothing", () => {
    expect(
      presentBankCsvImpact({
        analyzing: false,
        error: false,
        analysis: {
          mode: "replace",
          newCount: 0,
          skipped: 0,
          aisSkipped: 0,
          removeCount: 3,
          total: 3,
        },
      }),
    ).toEqual({ kind: "quiet", warnRemove: true });
  });
});

describe("initialBankCsvSaveFiltersState", () => {
  it("defaults to add-only and include transfers", () => {
    const s = initialBankCsvSaveFiltersState();
    expect(s.mergeMode).toBe("add");
    expect(s.excludeAccountTransfers).toBe(false);
    expect(s.includeExpenses).toBe(true);
    expect(s.includeIncome).toBe(true);
    expect(s.tablePage).toBe(0);
  });

  it("honors remembered excludeAccountTransfers pref", () => {
    expect(
      initialBankCsvSaveFiltersState({ excludeAccountTransfers: true })
        .excludeAccountTransfers,
    ).toBe(true);
    expect(
      initialBankCsvSaveFiltersState({ excludeAccountTransfers: false })
        .excludeAccountTransfers,
    ).toBe(false);
  });
});

describe("bankCsvSaveOptionsAreDefault", () => {
  it("is the first-run spending + income, transfers included, add-only set", () => {
    expect(
      bankCsvSaveOptionsAreDefault({
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: false,
        mergeMode: "add",
      }),
    ).toBe(true);
  });

  it("is custom when skip-transfers is on or a flow is off", () => {
    expect(
      bankCsvSaveOptionsAreDefault({
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
        mergeMode: "add",
      }),
    ).toBe(false);
    expect(
      bankCsvSaveOptionsAreDefault({
        includeExpenses: false,
        includeIncome: true,
        excludeAccountTransfers: false,
        mergeMode: "add",
      }),
    ).toBe(false);
    expect(
      bankCsvSaveOptionsAreDefault({
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: false,
        mergeMode: "replace",
      }),
    ).toBe(false);
  });
});

describe("bankCsvSaveFiltersReducer", () => {
  it("resets table page when filter changes", () => {
    const base = { ...initialBankCsvSaveFiltersState(), tablePage: 3 };
    const next = bankCsvSaveFiltersReducer(base, {
      type: "set_table_filter",
      filter: "expense",
    });
    expect(next.tableFilter).toBe("expense");
    expect(next.tablePage).toBe(0);
  });

  it("accepts the flagged review filter", () => {
    const next = bankCsvSaveFiltersReducer(initialBankCsvSaveFiltersState(), {
      type: "set_table_filter",
      filter: "flagged",
    });
    expect(next.tableFilter).toBe("flagged");
    expect(next.tablePage).toBe(0);
  });

  it("resets chrome after import-another", () => {
    const base = {
      ...initialBankCsvSaveFiltersState(),
      insightsOpen: true,
      tablePage: 2,
      mergeMode: "replace" as const,
      saveOptionsOpen: true,
    };
    const next = bankCsvSaveFiltersReducer(base, {
      type: "reset_after_import_another",
    });
    expect(next.insightsOpen).toBe(false);
    expect(next.tablePage).toBe(0);
    expect(next.mergeMode).toBe("add");
    expect(next.saveOptionsOpen).toBe(true);
  });

  it("keeps the options open after import-another when a filter is custom", () => {
    const next = bankCsvSaveFiltersReducer(
      { ...initialBankCsvSaveFiltersState(), includeIncome: false },
      { type: "reset_after_import_another" },
    );
    expect(next.saveOptionsOpen).toBe(true);
  });

  it("opens the save options on start with default prefs", () => {
    expect(initialBankCsvSaveFiltersState().saveOptionsOpen).toBe(true);
  });

  it("starts open when the saved preference excludes transfers", () => {
    expect(
      initialBankCsvSaveFiltersState({ excludeAccountTransfers: true })
        .saveOptionsOpen,
    ).toBe(true);
  });
});

describe("parseOptionalBalance", () => {
  it("parses simple comma decimals and treats empty as null", () => {
    expect(parseOptionalBalance("1234,56")).toBe(1234.56);
    expect(parseOptionalBalance("99.5")).toBe(99.5);
    expect(parseOptionalBalance("")).toBeNull();
    expect(parseOptionalBalance("  ")).toBeNull();
  });

  it.each([
    ["3.214", 3214],
    ["1.250.000", 1_250_000],
    ["3214,80", 3214.8],
    ["1.234,56", 1234.56],
    ["-312,40", -312.4],
    ["-3.214", -3214],
    ["0", 0],
  ])("reads %s as money", (typed, amount) => {
    expect(parseOptionalBalance(typed)).toBe(amount);
  });

  it("refuses what is not an amount", () => {
    expect(parseOptionalBalance("abc")).toBeNull();
    expect(parseOptionalBalance("1.250.00")).toBeNull();
  });
});

describe("filterBankCsvReviewRows", () => {
  const rows = [
    { id: "a", flow: "expense" as const, flags: [] },
    { id: "b", flow: "income" as const, flags: ["duplicate"] },
    { id: "c", flow: "expense" as const, flags: ["unusual_amount"] },
  ];

  it("keeps the same list for all", () => {
    expect(filterBankCsvReviewRows(rows, "all")).toBe(rows);
  });

  it("filters by flow or flagged", () => {
    expect(filterBankCsvReviewRows(rows, "expense").map((r) => r.id)).toEqual([
      "a",
      "c",
    ]);
    expect(filterBankCsvReviewRows(rows, "income").map((r) => r.id)).toEqual([
      "b",
    ]);
    expect(filterBankCsvReviewRows(rows, "flagged").map((r) => r.id)).toEqual([
      "b",
      "c",
    ]);
  });
});

describe("sortBankCsvReviewRowsLatestFirst", () => {
  it("puts the newest booking day first and keeps same-day file order", () => {
    const rows = [
      { id: "old", date: "2026-10-15" },
      { id: "mid-a", date: "03.11.2026" },
      { id: "mid-b", date: "2026-11-03" },
      { id: "new", date: "2026-11-04" },
      { id: "blank", date: "" },
    ];
    expect(sortBankCsvReviewRowsLatestFirst(rows).map((row) => row.id)).toEqual(
      ["new", "mid-a", "mid-b", "old", "blank"],
    );
    expect(rows.map((row) => row.id)).toEqual([
      "old",
      "mid-a",
      "mid-b",
      "new",
      "blank",
    ]);
  });
});

describe("formatBankCsvFlagLabels", () => {
  it("joins labels with a mid-dot and returns null when clean", () => {
    expect(formatBankCsvFlagLabels([], (f) => f)).toBeNull();
    expect(
      formatBankCsvFlagLabels(["duplicate", "unusual_amount"], (f) =>
        f === "duplicate" ? "Duplikat" : "ungewöhnlicher Betrag",
      ),
    ).toBe("Duplikat · ungewöhnlicher Betrag");
  });
});

describe("clampBankCsvTablePage", () => {
  it("clamps when rows shrink", () => {
    expect(clampBankCsvTablePage(5, 12, 50)).toBe(0);
    expect(clampBankCsvTablePage(2, 120, 50)).toBe(2);
    expect(clampBankCsvTablePage(9, 120, 50)).toBe(2);
  });
});
