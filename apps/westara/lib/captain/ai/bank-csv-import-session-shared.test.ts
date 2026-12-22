import { describe, expect, it } from "vitest";

import {
  buildBankCsvImpactInputKey,
  findFailedBankStatementBatchFiles,
  mergeBankStatementParses,
  mergeCategoryOptionLabels,
  resolveBankCsvImportAccountChoice,
  selectBankCsvUploadFile,
  selectBankCsvUploadFiles,
} from "@/lib/captain/ai/bank-csv-import-session-shared";

describe("selectBankCsvUploadFile", () => {
  it("picks the first csv, txt, xml, or zip and ignores the rest", () => {
    expect(
      selectBankCsvUploadFile([
        { name: "photo.png" },
        { name: "notes.TXT" },
        { name: "later.csv" },
      ])?.name,
    ).toBe("notes.TXT");
    expect(
      selectBankCsvUploadFile([{ name: "camt.XML" }, { name: "a.zip" }])?.name,
    ).toBe("camt.XML");
    expect(selectBankCsvUploadFile([{ name: "a.pdf" }])).toBeNull();
    expect(selectBankCsvUploadFile([])).toBeNull();
  });
});

describe("resolveBankCsvImportAccountChoice", () => {
  const options = ["giro-1", "giro-2"];

  it("creates from the file until the captain edits or picks an existing Giro", () => {
    expect(
      resolveBankCsvImportAccountChoice({
        hasCreateFromFileDraft: true,
        accountEdited: false,
        preferExistingAccount: false,
        matchSource: "create_from_file",
        accountDraft: "giro-1",
        autoImportAccountId: "giro-2",
        optionIds: options,
      }),
    ).toEqual({
      creatingFromFile: true,
      accountMatchFromFile: false,
      importAccountId: "",
    });
  });

  it("keeps a file IBAN match only while the picker is still automatic", () => {
    expect(
      resolveBankCsvImportAccountChoice({
        hasCreateFromFileDraft: false,
        accountEdited: false,
        preferExistingAccount: false,
        matchSource: "iban",
        accountDraft: "",
        autoImportAccountId: "giro-1",
        optionIds: options,
      }),
    ).toEqual({
      creatingFromFile: false,
      accountMatchFromFile: true,
      importAccountId: "giro-1",
    });

    expect(
      resolveBankCsvImportAccountChoice({
        hasCreateFromFileDraft: false,
        accountEdited: true,
        preferExistingAccount: false,
        matchSource: "iban",
        accountDraft: "  giro-2  ",
        autoImportAccountId: "giro-1",
        optionIds: options,
      }),
    ).toEqual({
      creatingFromFile: false,
      accountMatchFromFile: false,
      importAccountId: "giro-2",
    });
  });

  it("drops a draft that is not in the cash picker", () => {
    expect(
      resolveBankCsvImportAccountChoice({
        hasCreateFromFileDraft: false,
        accountEdited: false,
        preferExistingAccount: true,
        matchSource: "remembered",
        accountDraft: "broker-9",
        autoImportAccountId: "giro-1",
        optionIds: options,
      }).importAccountId,
    ).toBe("");
  });
});

describe("buildBankCsvImpactInputKey", () => {
  const base = {
    rowIds: ["a", "b"],
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers: false,
    importAccountId: "giro-1",
    impactRetryToken: 0,
  };

  it("is stable for the same inputs and changes when the fingerprint inputs change", () => {
    expect(buildBankCsvImpactInputKey(base)).toBe(
      buildBankCsvImpactInputKey({ ...base, rowIds: ["a", "b"] }),
    );
    expect(buildBankCsvImpactInputKey(base)).not.toBe(
      buildBankCsvImpactInputKey({ ...base, includeIncome: false }),
    );
    expect(buildBankCsvImpactInputKey(base)).not.toBe(
      buildBankCsvImpactInputKey({ ...base, rowIds: ["a"] }),
    );
    expect(buildBankCsvImpactInputKey(base)).not.toBe(
      buildBankCsvImpactInputKey({ ...base, impactRetryToken: 1 }),
    );
    expect(
      buildBankCsvImpactInputKey({ ...base, importAccountId: " giro-1 " }),
    ).toBe(buildBankCsvImpactInputKey(base));
  });
});

describe("mergeCategoryOptionLabels", () => {
  it("keeps canonical labels first and drops duplicates", () => {
    expect(
      mergeCategoryOptionLabels(
        ["Groceries", "Rent"],
        ["Rent", "Kindergarten"],
      ),
    ).toEqual(["Groceries", "Rent", "Kindergarten"]);
  });
});

describe("multi-file batch is one upload", () => {
  const tx = (id: string, date: string, amount: number) => ({
    id,
    date,
    description: `Synthetic ${id}`,
    amount,
    currency: "EUR",
    flow: "expense" as const,
  });
  const file = (i: number, opening: number, closing: number) => ({
    format: "camt053" as const,
    delimiter: "," as const,
    errors: [],
    transactions: [
      tx("t1", `2026-05-0${i + 1}`, 10),
      tx("t2", `2026-05-0${i + 1}`, 5),
    ],
    statement: {
      opening,
      closing,
      currency: "EUR",
      periodStart: `2026-05-0${i + 1}`,
      periodEnd: `2026-05-0${i + 1}`,
      iban: "DE00SYNTHETIC0000000000",
      accountName: "Synthetic VV",
      institutionName: null,
    },
  });

  it("selects every statement file, not only the first", () => {
    const names = [
      "a.csv",
      "b.xml",
      "c.zip",
      "d.txt",
      "e.csv",
      "f.csv",
      "x.png",
    ];
    expect(
      selectBankCsvUploadFiles(names.map((name) => ({ name }))),
    ).toHaveLength(6);
  });

  it("merges 6 files into ONE parse with all rows and unique ids", () => {
    const six = Array.from({ length: 6 }, (_, i) =>
      file(i, 1000 - i * 15, 985 - i * 15),
    );
    const merged = mergeBankStatementParses(six);
    expect(merged.transactions).toHaveLength(12);
    expect(new Set(merged.transactions.map((t) => t.id)).size).toBe(12);
  });

  it("keeps a chained statement check and drops it when files do not chain", () => {
    const chained = mergeBankStatementParses([
      file(0, 1000, 985),
      file(1, 985, 970),
    ]);
    expect(chained.statement).toMatchObject({ opening: 1000, closing: 970 });
    const gap = mergeBankStatementParses([
      file(0, 1000, 985),
      file(1, 500, 485),
    ]);
    expect(gap.statement).toMatchObject({ opening: null, closing: null });
  });

  it("flags different accounts as multi-statement with no single identity", () => {
    const other = file(1, 1, 2);
    other.statement.iban = "DE00OTHER000000000000";
    const merged = mergeBankStatementParses([file(0, 1, 2), other]);
    expect(merged.multiStatement).toBe(true);
    expect(merged.statement).toBeNull();
  });

  it("one file is returned unchanged", () => {
    const one = file(0, 1, 2);
    expect(mergeBankStatementParses([one])).toBe(one);
  });
});

describe("findFailedBankStatementBatchFiles", () => {
  const ok = {
    transactions: [{ id: "a" }] as never[],
    errors: [] as string[],
  };
  const files = [{ name: "a.csv" }, { name: "b.xml" }, { name: "c.csv" }];

  it("reports a file with errors and no rows, by name", () => {
    const bad = { transactions: [], errors: ["Bad CAMT", "second"] };
    expect(findFailedBankStatementBatchFiles(files, [ok, bad, ok])).toEqual([
      { name: "b.xml", error: "Bad CAMT" },
    ]);
  });

  it("reports every failed file", () => {
    const bad = (e: string) => ({ transactions: [], errors: [e] });
    expect(
      findFailedBankStatementBatchFiles(files, [bad("x"), ok, bad("y")]),
    ).toEqual([
      { name: "a.csv", error: "x" },
      { name: "c.csv", error: "y" },
    ]);
  });

  it("returns nothing when all files have rows, even with row warnings", () => {
    const warned = { ...ok, errors: ["row 3 skipped"] };
    expect(findFailedBankStatementBatchFiles(files, [ok, warned, ok])).toEqual(
      [],
    );
  });

  it("does not report an empty file without errors", () => {
    const empty = { transactions: [], errors: [] };
    expect(findFailedBankStatementBatchFiles(files, [ok, empty, ok])).toEqual(
      [],
    );
  });
});
