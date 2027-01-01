import { describe, expect, it } from "vitest";

import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactExisting,
  type BankCsvDupImpactRow,
  type BankCsvImportRowMark,
  bankCsvImportSaveIsNoop,
  bankCsvSpendHref,
  capBankCsvImportRows,
  deriveBankCsvAnalysisPeriod,
  markBankCsvImportRows,
  markBankCsvImportRowsWithMatches,
  parseBankTransactionPeriod,
  summarizeBankCsvSavePeriods,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import {
  assignBankCsvFileOccurrences,
  type BankCsvTransactionRow,
  bankCsvImportHashAliases,
  generateImportHash,
} from "@/lib/captain/ai/bank-csv-types-shared";

function row(
  partial: Partial<BankCsvTransactionRow> &
    Pick<BankCsvTransactionRow, "date" | "flow">,
): BankCsvTransactionRow {
  return {
    id: "r1",
    description: "Payee",
    amount: 10,
    currency: "EUR",
    category: "groceries",
    flags: [],
    ...partial,
  };
}

describe("parseBankTransactionPeriod", () => {
  it("parses German and ISO dates", () => {
    expect(parseBankTransactionPeriod("15.03.2026")).toEqual({
      year: 2026,
      month: 3,
    });
    expect(parseBankTransactionPeriod("2026-07-01")).toEqual({
      year: 2026,
      month: 7,
    });
    expect(parseBankTransactionPeriod("")).toBeNull();
    expect(parseBankTransactionPeriod("not-a-date")).toBeNull();
  });
});

describe("deriveBankCsvAnalysisPeriod", () => {
  it("picks the latest calendar month across rows", () => {
    expect(
      deriveBankCsvAnalysisPeriod([
        { date: "01.01.2026" },
        { date: "2026-03-15" },
        { date: "10.02.2026" },
      ]),
    ).toEqual({ year: 2026, month: 3 });
  });
});

describe("summarizeBankCsvSavePeriods", () => {
  it("counts expenses per period and skips unparseable dates", () => {
    const { periods, skippedExpenseCount } = summarizeBankCsvSavePeriods([
      row({ date: "01.01.2026", flow: "expense" }),
      row({ date: "02.01.2026", flow: "expense" }),
      row({ date: "01.02.2026", flow: "expense" }),
      row({ date: "01.01.2026", flow: "income" }),
      row({ date: "bad", flow: "expense" }),
    ]);
    expect(skippedExpenseCount).toBe(1);
    expect(periods).toEqual([
      { year: 2026, month: 1, expenseCount: 2 },
      { year: 2026, month: 2, expenseCount: 1 },
    ]);
  });
});

describe("bankCsvImportSaveIsNoop", () => {
  const base = {
    total: 171,
    newCount: 0,
    dupCount: 171,
    aisDupCount: 0,
    replaceRemoveCount: 0,
  };

  it("treats a same-file replace as a bank-text rewrite", () => {
    expect(bankCsvImportSaveIsNoop({ ...base, mode: "replace" })).toBe(false);
  });

  it("treats add-only of the same file as nothing to save", () => {
    expect(bankCsvImportSaveIsNoop({ ...base, mode: "add" })).toBe(true);
  });

  it("stays a no-op when replace only overlaps Open Banking", () => {
    expect(
      bankCsvImportSaveIsNoop({
        ...base,
        dupCount: 4,
        aisDupCount: 4,
        mode: "replace",
      }),
    ).toBe(true);
  });
});

describe("capBankCsvImportRows / bankCsvSpendHref", () => {
  it("caps import rows and builds spend deep links", () => {
    const rows = [1, 2, 3, 4, 5];
    expect(capBankCsvImportRows(rows, 3)).toEqual({
      rows: [1, 2, 3],
      total: 5,
      truncated: 2,
    });
    expect(bankCsvSpendHref({ year: 2026, month: 7 })).toBe(
      "/budget/spend?year=2026&month=7&view=bookings",
    );
  });
});

const SLOT_ACCOUNT = "giro-synth";
const SLOT_DATE = "2026-12-02";
const SLOT_OPTIONS = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: true,
  accountId: SLOT_ACCOUNT,
  mergeMode: "add" as const,
};

function slotLine(
  partial: Partial<BankCsvDupImpactRow> = {},
): BankCsvDupImpactRow {
  return {
    date: SLOT_DATE,
    amount: 9.5,
    description: "ABSCHLUSS PER",
    flow: "expense",
    category: "Fees",
    ...partial,
  };
}

function identicalSlotLines(count: number): BankCsvDupImpactRow[] {
  return assignBankCsvFileOccurrences(
    Array.from({ length: count }, () => slotLine()),
  );
}

function storedHashFor(row: BankCsvDupImpactRow): string {
  return generateImportHash({
    date: row.date,
    amount: row.amount,
    description: row.hashDescription || row.description,
    flow: row.flow,
    ref: row.ref,
    refSource: row.refSource,
    occurrence: row.occurrence,
    accountKeyScope: SLOT_ACCOUNT,
  });
}

function aisRow(
  id: string,
  partial: Partial<BankCsvDupImpactExisting> = {},
): BankCsvDupImpactExisting {
  return {
    date: SLOT_DATE,
    importHash: `bankais:finapi:tx-${id}`,
    accountId: SLOT_ACCOUNT,
    amount: 9.5,
    flow: "expense",
    cleared: false,
    ...partial,
  };
}

function countMarks(marks: readonly BankCsvImportRowMark[]) {
  return {
    save: marks.filter((mark) => mark === "save").length,
    skipDuplicate: marks.filter((mark) => mark === "skip_duplicate").length,
    skipOpenBanking: marks.filter((mark) => mark === "skip_open_banking")
      .length,
    skipVisible: marks.filter((mark) => mark === "skip_visible_row").length,
  };
}

function expectImpactMatchesMarks(
  rows: readonly BankCsvDupImpactRow[],
  existing: readonly BankCsvDupImpactExisting[],
) {
  const marks = markBankCsvImportRows(rows, existing, SLOT_OPTIONS);
  const impact = analyzeBankCsvDupImpact(rows, existing, SLOT_OPTIONS);
  const counts = countMarks(marks);
  expect(impact.newCount).toBe(counts.save);
  expect(impact.dupCount).toBe(
    counts.skipDuplicate + counts.skipOpenBanking + counts.skipVisible,
  );
  expect(impact.aisDupCount).toBe(counts.skipOpenBanking);
  return { marks, counts, impact };
}

describe("soft-identity skip slots", () => {
  it("S0-1 identity plus two visible legs skips the file line as open banking", () => {
    const { marks, impact } = expectImpactMatchesMarks(
      [slotLine()],
      [
        aisRow("ident", { splitRole: "identity", cleared: true }),
        aisRow("leg-a", { splitRole: "leg", amount: 4, importHash: null }),
        aisRow("leg-b", { splitRole: "leg", amount: 5.5, importHash: null }),
      ],
    );
    expect(marks).toEqual(["skip_open_banking"]);
    expect(impact.priorAisCount).toBe(1);
  });

  it("S1-2 hidden AIS twin plus a visible manual keep is skip_visible_row", () => {
    const { marks, impact } = expectImpactMatchesMarks(
      [slotLine()],
      [
        aisRow("hidden", { cleared: true }),
        {
          date: SLOT_DATE,
          importHash: null,
          accountId: SLOT_ACCOUNT,
          amount: 9.5,
          flow: "expense",
          cleared: false,
        },
      ],
    );
    expect(marks).toEqual(["skip_visible_row"]);
    expect(impact.aisDupCount).toBe(0);
    expect(impact.dupCount).toBe(1);
    expect(impact.newCount).toBe(0);
  });

  it("S1-2 hidden AIS twin plus a visible CSV keep with another hash is skip_visible_row", () => {
    const { marks } = expectImpactMatchesMarks(
      [slotLine()],
      [
        aisRow("hidden", { cleared: true }),
        {
          date: SLOT_DATE,
          importHash: "bankcsv:acct:ref:NOTTHISFILE:-9.5",
          accountId: SLOT_ACCOUNT,
          amount: 9.5,
          flow: "expense",
          cleared: false,
        },
      ],
    );
    expect(marks).toEqual(["skip_visible_row"]);
  });

  it("S2-6 skips three visible AIS slots and saves the other 55 identical lines", () => {
    const rows = identicalSlotLines(58);
    const existing = [
      aisRow("vis-1"),
      aisRow("vis-2"),
      aisRow("vis-3"),
      aisRow("hid-1", { cleared: true }),
      aisRow("hid-2", { cleared: true }),
    ];
    const { counts, impact } = expectImpactMatchesMarks(rows, existing);
    expect(counts.skipOpenBanking).toBe(3);
    expect(counts.skipDuplicate).toBe(0);
    expect(counts.save).toBe(55);
    expect(impact.priorAisCount).toBe(5);
  });

  it("S1-7 thirty hash-matched lines are not also soft slots", () => {
    const rows = identicalSlotLines(58);
    const existing = rows.slice(0, 30).map((row) => ({
      date: row.date,
      importHash: storedHashFor(row),
      accountId: SLOT_ACCOUNT,
      amount: row.amount,
      flow: row.flow,
      cleared: false as const,
    }));
    const { counts } = expectImpactMatchesMarks(rows, existing);
    expect(counts.skipDuplicate).toBe(30);
    expect(counts.skipOpenBanking).toBe(0);
    expect(counts.save).toBe(28);
  });

  it("S1-7 mixed hash matches plus visible AIS skips 33 and saves 25", () => {
    const rows = identicalSlotLines(58);
    const existing: BankCsvDupImpactExisting[] = [
      ...rows.slice(0, 30).map((row) => ({
        date: row.date,
        importHash: storedHashFor(row),
        accountId: SLOT_ACCOUNT,
        amount: row.amount,
        flow: row.flow,
        cleared: false as const,
      })),
      aisRow("vis-1"),
      aisRow("vis-2"),
      aisRow("vis-3"),
      aisRow("hid-1", { cleared: true }),
      aisRow("hid-2", { cleared: true }),
    ];
    const { counts } = expectImpactMatchesMarks(rows, existing);
    expect(counts.skipDuplicate).toBe(30);
    expect(counts.skipOpenBanking).toBe(3);
    expect(counts.save).toBe(25);
  });

  it("saves a hidden cleared AIS fee when it is the only existing row", () => {
    const { marks, impact } = expectImpactMatchesMarks(
      [slotLine()],
      [aisRow("hidden-fee", { cleared: true })],
    );
    expect(marks).toEqual(["save"]);
    expect(impact.newCount).toBe(1);
    expect(impact.dupCount).toBe(0);
    expect(impact.aisDupCount).toBe(0);
    expect(impact.priorAisCount).toBe(1);
  });

  it("still skips a visible AIS row as open banking", () => {
    const { marks } = expectImpactMatchesMarks([slotLine()], [aisRow("live")]);
    expect(marks).toEqual(["skip_open_banking"]);
  });

  it("counts a visible manual keep as skip_visible_row and not open banking", () => {
    const { marks, impact } = expectImpactMatchesMarks(
      [slotLine()],
      [
        {
          date: SLOT_DATE,
          importHash: null,
          accountId: SLOT_ACCOUNT,
          amount: 9.5,
          flow: "expense",
          cleared: false,
        },
      ],
    );
    expect(marks).toEqual(["skip_visible_row"]);
    expect(impact.dupCount).toBe(1);
    expect(impact.aisDupCount).toBe(0);
    expect(impact.newCount).toBe(0);
  });
});

describe("T4 S1-1 preview marks", () => {
  const accountId = "acct-synth";
  const date = "2023-08-18";

  function incoming(refSource: "servicer" | "e2e" | undefined, ref: string) {
    return {
      date,
      amount: 4.38,
      description: "SYNTH-001",
      flow: "expense" as const,
      category: "Fees",
      ref,
      refSource,
    };
  }

  function stored(refSource: "servicer" | "e2e" | undefined, ref: string) {
    return {
      date,
      amount: 4.38,
      flow: "expense" as const,
      accountId,
      cleared: false,
      importHash: generateImportHash({
        date,
        amount: 4.38,
        description: "SYNTH-001",
        flow: "expense",
        ref,
        refSource,
        accountKeyScope: accountId,
      }),
    };
  }

  const options = {
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers: true,
    accountId,
    mergeMode: "add" as const,
  };

  it("pin:CSV/Grok ref stored and CAMT servicer incoming skips", () => {
    const marks = markBankCsvImportRows(
      [incoming("servicer", "REF000201")],
      [stored(undefined, "REF000101")],
      options,
    );
    expect(marks).toEqual(["skip_visible_row"]);
  });

  it("pin:CAMT e2e stored and CAMT servicer incoming skips", () => {
    const marks = markBankCsvImportRows(
      [incoming("servicer", "REF000202")],
      [stored("e2e", "REF000102")],
      options,
    );
    expect(marks).toEqual(["skip_visible_row"]);
  });

  it("CAMT servicer versus a different servicer ref saves", () => {
    const marks = markBankCsvImportRows(
      [incoming("servicer", "REF000203")],
      [stored("servicer", "REF000103")],
      options,
    );
    expect(marks).toEqual(["save"]);
  });

  it("45 stored plain-ref rows on a camt statement + 15 new servicer refs save", () => {
    const existing = Array.from({ length: 45 }, (_, index) => {
      const ref = `REF${String(index + 1).padStart(6, "0")}`;
      const servicer = stored("servicer", ref).importHash;
      const plain = bankCsvImportHashAliases(servicer)[0] ?? servicer;
      return {
        ...stored(undefined, ref),
        importHash: plain,
        statementSource: "camt" as const,
      };
    });
    const incomingRows = Array.from({ length: 15 }, (_, index) =>
      incoming("servicer", `REF${String(200 + index).padStart(6, "0")}`),
    );
    const marks = markBankCsvImportRows(incomingRows, existing, options);
    expect(marks.filter((mark) => mark === "save")).toHaveLength(15);
  });

  it("pin: the same 45 plain-ref rows on csv or no statement skip all 15", () => {
    for (const statementSource of ["csv", null] as const) {
      const existing = Array.from({ length: 45 }, (_, index) => {
        const ref = `REF${String(index + 1).padStart(6, "0")}`;
        const servicer = stored("servicer", ref).importHash;
        const plain = bankCsvImportHashAliases(servicer)[0] ?? servicer;
        return {
          ...stored(undefined, ref),
          importHash: plain,
          statementSource,
        };
      });
      const incomingRows = Array.from({ length: 15 }, (_, index) =>
        incoming("servicer", `REF${String(300 + index).padStart(6, "0")}`),
      );
      const marks = markBankCsvImportRows(incomingRows, existing, options);
      expect(marks.every((mark) => mark === "skip_visible_row")).toBe(true);
    }
  });
});

describe("markBankCsvImportRowsWithMatches (353224114)", () => {
  const baseOptions = {
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers: false,
    accountId: "acc-1",
  };

  it("returns matched date + amount for stored hash, in-file, visible-slot, and open-banking skips", () => {
    const storedRow: BankCsvDupImpactRow = {
      date: "2026-12-21",
      amount: 20,
      description: "DIAMOND BARBERSHOP",
      flow: "expense",
      category: "personal_care",
    };
    const storedHash = generateImportHash({
      date: storedRow.date,
      amount: storedRow.amount,
      description: storedRow.description,
      flow: storedRow.flow,
      accountKeyScope: "acc-1",
    });
    const inFileFirst: BankCsvDupImpactRow = {
      date: "2026-12-20",
      amount: 7,
      description: "SUMUP TRAUBENGLUECK",
      flow: "expense",
      category: "dining",
    };
    const visibleSoftRow: BankCsvDupImpactRow = {
      date: "2026-12-19",
      amount: 48.2,
      description: "SYNLAB MVZ",
      flow: "expense",
      category: "health",
    };
    const aisSoftRow: BankCsvDupImpactRow = {
      date: "2026-12-18",
      amount: 12.5,
      description: "REWE MARKT",
      flow: "expense",
      category: "groceries",
    };
    const existing: BankCsvDupImpactExisting[] = [
      {
        date: "2026-12-21",
        amount: 20,
        flow: "expense",
        accountId: "acc-1",
        importHash: storedHash,
      },
      {
        date: "2026-12-19",
        amount: 48.2,
        flow: "expense",
        accountId: "acc-1",
        importHash: null,
        payee: "SYNLAB MVZ",
      },
      {
        date: "2026-12-18",
        amount: 12.5,
        flow: "expense",
        accountId: "acc-1",
        importHash: "bankais:v1:rewe-1",
        payee: "REWE MARKT",
      },
    ];

    const planned = markBankCsvImportRowsWithMatches(
      [storedRow, inFileFirst, { ...inFileFirst }, visibleSoftRow, aisSoftRow],
      existing,
      baseOptions,
    );

    expect(planned).toEqual([
      { mark: "skip_duplicate", match: { date: "2026-12-21", amount: 20 } },
      { mark: "save" },
      { mark: "skip_duplicate", match: { date: "2026-12-20", amount: 7 } },
      {
        mark: "skip_visible_row",
        match: { date: "2026-12-19", amount: 48.2 },
      },
      {
        mark: "skip_open_banking",
        match: { date: "2026-12-18", amount: 12.5 },
      },
    ]);
  });

  it("reports the earlier ledger date when a card-slip window matches a cleared twin", () => {
    const incomingCard: BankCsvDupImpactRow = {
      date: "2026-12-21",
      amount: 34.9,
      description: "REWE SAGT DANKE",
      slotMatchText: "REWE SAGT DANKE\n12345 KOELN Umsatz vom 19.12.2026",
      flow: "expense",
      category: "groceries",
    };
    const existing: BankCsvDupImpactExisting[] = [
      {
        date: "2026-12-19",
        amount: 34.9,
        flow: "expense",
        accountId: "acc-1",
        importHash: "bankcsv:v1:camt-twin-1",
        cleared: true,
        clearedTwinCovers: true,
        payee: "REWE SAGT DANKE 12345 KOELN",
      },
    ];

    const planned = markBankCsvImportRowsWithMatches(
      [incomingCard],
      existing,
      baseOptions,
    );
    expect(planned).toEqual([
      {
        mark: "skip_visible_row",
        match: { date: "2026-12-19", amount: 34.9 },
      },
    ]);
  });
});
