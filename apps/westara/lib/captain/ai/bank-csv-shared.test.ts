import { describe, expect, it } from "vitest";
import {
  BANK_CSV_GROK_CHUNK_SIZE,
  BANK_CSV_MAX_GROK_CHUNKS,
} from "@/lib/captain/ai/ai-task-registry-shared";
import { formatOutboundCategoryListForXai } from "@/lib/captain/ai/art9-xai-outbound-shared";
import {
  type ParsedBankTransaction,
  parseBankCsv,
} from "@/lib/captain/ai/bank-csv-parsers";
import {
  alignBankCsvCategoriesByPayee,
  analyzeBankCsvDupImpact,
  applyRowSuggestion,
  BANK_CSV_ACCOUNT_TRANSFER_CATEGORY,
  BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
  BANK_CSV_LEFTOVER_INCOME_CATEGORY,
  BANK_CSV_MAX_IMPORT_ROWS,
  type BankCsvTransactionRow,
  bankCsvGrokLeftoverTransactions,
  bankCsvGrokMerchantLabel,
  bankCsvPayeeClusterKey,
  bankCsvSlotMatchText,
  bankCsvSpendHref,
  bankStatementCategorizeSkipReasonFromError,
  buildBankCsvAiCategoryCatalog,
  buildBankCsvSavePlan,
  buildBankStatementSummary,
  buildLocalBankCsvAnalysis,
  capBankCsvImportRows,
  clampBankCsvApiTransaction,
  deriveBankCsvAnalysisPeriod,
  generateImportHash,
  groupBankCsvExpensesByPeriod,
  groupBankCsvIncomeByPeriod,
  isBankCsvCategorizeLeftover,
  isBankCsvImportHash,
  leftoverBankCsvTransactions,
  listBankCsvRowPeriods,
  listBankCsvSavePeriods,
  markBankCsvImportRows,
  mergeBankCsvAiLeftoverRows,
  mergeBankCsvGrokUpgrade,
  parseBankTransactionPeriod,
  resolveBankCsvAiCategoryAgainstAllowed,
  resolveBankCsvMergedActual,
  summarizeBankCsvSavePeriods,
  uniqueLocalCategoryForPayee,
  withBankCsvSlotMatchText,
} from "@/lib/captain/ai/bank-csv-shared";
import { payeeMatchesRule } from "@/lib/captain/budget/budget-rules-shared";

function expenseRow(
  partial: Partial<BankCsvTransactionRow> &
    Pick<BankCsvTransactionRow, "date" | "category" | "amount">,
): BankCsvTransactionRow {
  return {
    id: partial.id ?? "row-1",
    description: partial.description ?? "Merchant",
    currency: "EUR",
    flow: "expense",
    flags: [],
    ...partial,
  };
}

describe("bankStatementCategorizeSkipReasonFromError", () => {
  it("maps entitlement codes and daily limit text", () => {
    expect(
      bankStatementCategorizeSkipReasonFromError({ code: "FEATURE_LOCKED" }),
    ).toBe("plan");
    expect(
      bankStatementCategorizeSkipReasonFromError({ code: "QUOTA_EXCEEDED" }),
    ).toBe("quota");
    expect(
      bankStatementCategorizeSkipReasonFromError(
        new Error(
          "Daily AI limit reached (40 credits). Resets at midnight UTC.",
        ),
      ),
    ).toBe("quota");
    expect(
      bankStatementCategorizeSkipReasonFromError(new Error("provider down")),
    ).toBe("failed");
  });
});

describe("generateImportHash / isBankCsvImportHash", () => {
  it("tags bankcsv hashes for replace-mode cleanup", () => {
    const hash = generateImportHash({
      date: "2026-07-06",
      amount: 12.5,
      description: "REWE",
      flow: "expense",
    });
    expect(hash.startsWith("bankcsv:")).toBe(true);
    expect(isBankCsvImportHash(hash)).toBe(true);
    expect(isBankCsvImportHash(null)).toBe(false);
    expect(isBankCsvImportHash("legacy-bucket:x")).toBe(false);
  });
});

describe("parseBankTransactionPeriod", () => {
  it("parses German bank dates", () => {
    expect(parseBankTransactionPeriod("06.07.2026")).toEqual({
      year: 2026,
      month: 7,
    });
  });

  it("parses ISO dates", () => {
    expect(parseBankTransactionPeriod("2026-03-15")).toEqual({
      year: 2026,
      month: 3,
    });
  });
});

describe("groupBankCsvExpensesByPeriod", () => {
  it("groups expenses by transaction month and category", () => {
    const rows = [
      expenseRow({
        id: "a",
        date: "02.06.2026",
        category: "Groceries",
        amount: 50,
      }),
      expenseRow({
        id: "b",
        date: "15.06.2026",
        category: "Groceries",
        amount: 30,
      }),
      expenseRow({
        id: "c",
        date: "03.07.2026",
        category: "Rent",
        amount: 1234.5,
      }),
      expenseRow({
        id: "d",
        date: "03.07.2026",
        category: "Groceries",
        amount: 88.98,
      }),
      {
        ...expenseRow({
          id: "e",
          date: "03.07.2026",
          category: "Salary — Full-time",
          amount: 5000,
        }),
        flow: "income" as const,
      },
      expenseRow({
        id: "f",
        date: "invalid",
        category: "Miscellaneous",
        amount: 10,
      }),
    ];

    const { groups, skippedExpenseCount } = groupBankCsvExpensesByPeriod(rows);

    expect(skippedExpenseCount).toBe(1);
    expect(groups).toEqual([
      { year: 2026, month: 6, category: "Groceries", actual: 80 },
      { year: 2026, month: 7, category: "Groceries", actual: 88.98 },
      { year: 2026, month: 7, category: "Rent", actual: 1234.5 },
    ]);
  });
});

describe("summarizeBankCsvSavePeriods", () => {
  it("lists unique expense months from transaction dates", () => {
    const rows = [
      expenseRow({ date: "28.05.2026", category: "Transport", amount: 20 }),
      expenseRow({ date: "02.06.2026", category: "Groceries", amount: 10 }),
      expenseRow({ date: "06.07.2026", category: "Utilities", amount: 124 }),
    ];

    expect(summarizeBankCsvSavePeriods(rows).periods).toEqual([
      { year: 2026, month: 5, expenseCount: 1 },
      { year: 2026, month: 6, expenseCount: 1 },
      { year: 2026, month: 7, expenseCount: 1 },
    ]);
  });
});

describe("buildLocalBankCsvAnalysis advice", () => {
  it("returns no savings-tip advice bullets", () => {
    const result = buildLocalBankCsvAnalysis({
      year: 2026,
      month: 7,
      format: "volksbank",
      transactions: [
        {
          id: "row-1",
          date: "06.07.2026",
          description: "STARBUCKS",
          amount: 12,
          currency: "EUR",
          flow: "expense",
        },
      ],
    });
    expect(result.advice).toEqual([]);
  });
});

describe("buildLocalBankCsvAnalysis categorization", () => {
  function categorize(
    description: string,
    flow: "expense" | "income" = "expense",
    merchantCategoryLocks?: { label: string; category: string }[],
  ) {
    return buildLocalBankCsvAnalysis({
      year: 2026,
      month: 7,
      format: "volksbank",
      merchantCategoryLocks,
      transactions: [
        {
          id: "row-1",
          date: "06.07.2026",
          description,
          amount: 10,
          currency: "EUR",
          flow,
        },
      ],
    }).rows[0]?.category;
  }

  it("maps bakeries to Groceries", () => {
    expect(categorize("KROEGERS BROETCHEN")).toBe("Groceries");
    expect(categorize("Muster Bäcker, Neustadt")).toBe("Groceries");
    expect(categorize("HINNERBAECKER FIL.11")).toBe("Other");
  });

  it("maps a named drugstore and leaves the two-letter token open", () => {
    expect(categorize("Rossmann")).toBe("Personal Care");
    expect(categorize("dm-drogerie markt")).toBe("Personal Care");
    expect(categorize("DM DROGERIEMARKT SAGT DANKE")).toBe("Personal Care");
    expect(categorize("DM FIL.2416 SAGT DANKE")).toBe("Other");
    expect(categorize("DM SAGT DANKE")).toBe("Other");
  });

  it("maps Rewe to Groceries", () => {
    expect(categorize("REWE SAGT DANKE")).toBe("Groceries");
    expect(categorize("REWE MARKT 1234")).toBe("Groceries");
  });

  it("lets a pinned merchant category replace the shop list", () => {
    expect(
      categorize("DocMorris", "expense", [
        { label: "docmorris", category: "Clothing" },
      ]),
    ).toBe("Clothing");
    expect(
      categorize("Kartenabrechnung Sparkasse", "expense", [
        { label: "sparkasse", category: "Groceries" },
      ]),
    ).toBe("Account transfer");
  });

  it("maps distinctive German brands before the leftover pass", () => {
    expect(categorize("TEGUT SAGT DANKE 0510 ELV")).toBe("Groceries");
    expect(categorize("tegut gute Lebens")).toBe("Groceries");
    expect(categorize("Esso Station")).toBe("Transport");
    expect(categorize("Vodafone GmbH")).toBe("Subscriptions");
    expect(categorize("E.ON Energie")).toBe("Utilities");
    expect(categorize("Espresso Bar")).toBe("Restaurants");
    expect(categorize("Dennis Beispiel")).toBe("Other");
  });

  it("leaves club abbreviations open", () => {
    expect(categorize("TSV 1888 Musterstadt e.V.")).toBe("Other");
    expect(categorize("Kicker Neustadt")).toBe("Other");
    expect(categorize("HOLZBACHKICKER - FRIEDRICHSTHAL")).toBe("Other");
  });

  it("maps fuel stations to Transport", () => {
    expect(categorize("Tamoil Tankstelle")).toBe("Transport");
    expect(categorize("ARAL AG")).toBe("Transport");
    expect(categorize("Hessol Neustadt-Mitte")).toBe("Transport");
  });

  it("files a girocard ATM slip as Miscellaneous even on Bahnhofstraße", () => {
    const slip =
      "VR REGIONALBANK EG Hauptstr. 1/Neustadt/DE 14.10.2026/12:00 girocard GA 50000000/1";
    expect(categorize(slip)).toBe("Miscellaneous");
    expect(uniqueLocalCategoryForPayee(slip, "expense")).toBe("Miscellaneous");
    expect(categorize("REWE Bahnhofstr. girocard")).toBe("Groceries");
  });

  it("does not treat a station street or café as rail travel", () => {
    expect(categorize("Café Bahnhof")).toBe("Other");
    expect(categorize("Bäcker Bahnhofstraße")).toBe("Groceries");
  });

  it("keeps named rail merchants in Transport", () => {
    expect(categorize("Deutsche Bahn")).toBe("Transport");
    expect(categorize("BahnCard")).toBe("Transport");
    expect(categorize("DB Vertrieb GmbH")).toBe("Transport");
    expect(categorize("DB Fernverkehr AG")).toBe("Transport");
    expect(categorize("U-Bahn Berlin")).toBe("Transport");
  });

  it("maps bistro and DIY stores", () => {
    expect(categorize("SCHLEMMER BISTRO BLOCKHAUS")).toBe("Restaurants");
    expect(categorize("toom BM Neustadt")).toBe("Home & Repairs");
    expect(categorize("BAUHAUS FACHCENTRUM 898")).toBe("Home & Repairs");
    expect(categorize("SMT GmbH")).toBe("Other");
    expect(categorize("Zettle")).toBe("Other");
    expect(categorize("DB AG")).toBe("Other");
  });

  it("maps credit card and internal moves to Account transfer", () => {
    expect(categorize("Musterbank eG — credit card settlement")).toBe(
      "Account transfer",
    );
    expect(categorize("VR Bank — internal account transfer")).toBe(
      "Account transfer",
    );
    expect(categorize("Kartenabrechnung Sparkasse")).toBe("Account transfer");
    expect(categorize("KREDITKARTENABRECHNUNG SPARKASSE")).toBe(
      "Account transfer",
    );
    expect(
      categorize("Musterbank eG WERTPAPIERABRECHNUNG KAUF WKN 870747"),
    ).toBe("Account transfer");
    expect(
      categorize("Musterbank eG\nWERTPAPIERABRECHNUNG KAUF WKN 870747"),
    ).toBe("Account transfer");
    expect(categorize("Umbuchung auf ING Extra-Konto")).toBe(
      "Account transfer",
    );
    expect(categorize("WERTPAPIERABRECHNUNG VERKAUF MICROSOFT", "income")).toBe(
      "Account transfer",
    );
    expect(
      uniqueLocalCategoryForPayee(
        "Musterbank eG\nWERTPAPIERABRECHNUNG KAUF",
        "expense",
      ),
    ).toBe("Account transfer");
    expect(categorize("Kita Sonnenschein Elternbeitrag")).toBe(
      "Childcare & School",
    );
    expect(categorize("VR Bank — internal account transfer", "income")).toBe(
      "Account transfer",
    );
  });

  it("leaves a TAN method or SEPA rail uncategorized instead of Account transfer", () => {
    expect(categorize("Vinted UAB SecureGo plus EREF LPxAt9")).toBe("Other");
    expect(categorize("Nina Beispiel SecureGo plus")).toBe("Other");
    expect(categorize("SEPA-Überweisung Anna Schmidt")).toBe("Other");
    expect(categorize("SEPA-Ueberweisung Anna Schmidt")).toBe("Other");
    expect(categorize("Meine Kreditkarte")).toBe("Other");
    expect(categorize("REWE SAGT DANKE SecureGo plus")).toBe("Groceries");
    expect(categorize("Max Beispiel", "income")).toBe("Other");
    expect(categorize("Kim Beispiel SecureGo plus", "income")).toBe("Other");
    expect(
      uniqueLocalCategoryForPayee("Vinted UAB SecureGo plus EREF", "expense"),
    ).toBe(null);
  });

  it("never categorises by a hard-coded person name (shared across tenants)", () => {
    expect(categorize("Nina Beispiel")).not.toBe("Account transfer");
    expect(categorize("Nina Beispiel", "income")).not.toBe("Account transfer");
    expect(categorize("Paul Zimmer")).not.toBe("Childcare & School");
  });

  it("maps leftover counterpart to Account transfer when a listed account matches", () => {
    const category = buildLocalBankCsvAnalysis({
      year: 2026,
      month: 7,
      format: "volksbank",
      hostAccountId: "giro",
      listedAccounts: [
        { id: "giro", name: "Kontokorrent", accountType: "bank_cash" },
        { id: "ing", name: "ING Extra-Konto", accountType: "bank_cash" },
      ],
      transactions: [
        {
          id: "row-1",
          date: "06.07.2026",
          description: "ING Extra-Konto",
          amount: 500,
          currency: "EUR",
          flow: "expense",
        },
      ],
    }).rows[0]?.category;
    expect(category).toBe("Account transfer");
  });

  it("does not treat Sparkasse salary as a card settlement", () => {
    expect(categorize("Gehalt Sparkasse", "income")).toBe("Salary — Full-time");
  });

  it("maps kindergeld and pension inflows to Government Benefits", () => {
    expect(categorize("Kindergeld Familienkasse", "income")).toBe(
      "Government Benefits",
    );
    expect(categorize("Deutsche Rentenversicherung", "income")).toBe(
      "Government Benefits",
    );
    expect(categorize("State Pension", "income")).toBe("Government Benefits");
    expect(categorize("Altersrente DRV", "income")).toBe("Government Benefits");
  });

  it("does not treat a guesthouse pension as Government Benefits", () => {
    expect(categorize("Hotel-Pension Sonnenhof", "income")).toBe(
      BANK_CSV_LEFTOVER_INCOME_CATEGORY,
    );
    expect(
      uniqueLocalCategoryForPayee("Hotel-Pension Sonnenhof", "income"),
    ).toBe(null);
  });

  it("locks a named bank fee and leaves a bare Abschluss open", () => {
    expect(categorize("Kontoführung")).toBe("Fees");
    expect(categorize("Abschluss per 30.06.2026")).toBe("Other");
  });

  it("leaves an unknown line uncategorized on both flows", () => {
    expect(categorize("Friederike Mustermann", "income")).toBe("Other");
    expect(categorize("Mustermann Friederike", "expense")).toBe("Other");
    expect(categorize("UNKNOWN POS ACME 9911", "expense")).toBe("Other");
    expect(categorize("Max Beispiel", "income")).not.toBe("Other Income");
    expect(uniqueLocalCategoryForPayee("Friederike Mustermann", "income")).toBe(
      null,
    );
    expect(
      uniqueLocalCategoryForPayee("UNKNOWN POS ACME 9911", "expense"),
    ).toBe(null);
  });

  it("still files a listed account named like a person as Account transfer", () => {
    const category = buildLocalBankCsvAnalysis({
      year: 2026,
      month: 7,
      format: "volksbank",
      hostAccountId: "giro",
      listedAccounts: [
        { id: "giro", name: "Kontokorrent", accountType: "bank_cash" },
        { id: "nina", name: "Nina Beispiel", accountType: "bank_cash" },
      ],
      transactions: [
        {
          id: "row-1",
          date: "06.07.2026",
          description: "Nina Beispiel",
          amount: 40,
          currency: "EUR",
          flow: "expense",
        },
      ],
    }).rows[0]?.category;
    expect(category).toBe("Account transfer");
  });

  it("treats unknown merchants as leftovers", () => {
    expect(categorize("UNKNOWN POS ACME 9911")).toBe(
      BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
    );
    expect(
      isBankCsvCategorizeLeftover({
        category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
        flow: "expense",
      }),
    ).toBe(true);
    expect(
      isBankCsvCategorizeLeftover({
        category: "Groceries",
        flow: "expense",
      }),
    ).toBe(false);
    expect(
      isBankCsvCategorizeLeftover({
        category: "Miscellaneous",
        flow: "expense",
      }),
    ).toBe(true);
    expect(uniqueLocalCategoryForPayee("REWE SAGT DANKE", "expense")).toBe(
      "Groceries",
    );
    expect(
      uniqueLocalCategoryForPayee("UNKNOWN POS ACME 9911", "expense"),
    ).toBe(null);
  });
});

describe("same payee, one category", () => {
  it("spreads one confident category onto leftover siblings", () => {
    const rows = alignBankCsvCategoriesByPayee([
      expenseRow({
        id: "a",
        date: "07.10.2026",
        description: "tegut gute Lebens\nTEGUT SAGT DANKE",
        category: "Groceries",
        amount: 2.68,
      }),
      expenseRow({
        id: "b",
        date: "17.09.2026",
        description: "tegut gute Lebens\nTEGUT SAGT DANKE 1509",
        category: "Miscellaneous",
        amount: 4.47,
      }),
      expenseRow({
        id: "c",
        date: "30.07.2026",
        description: "Lebens gute tegut",
        category: "Other",
        amount: 3.13,
      }),
    ]);
    expect(rows.map((row) => row.category)).toEqual([
      "Groceries",
      "Groceries",
      "Groceries",
    ]);
  });

  it("does not spread Kontotransfer or a split decision", () => {
    const transfer = alignBankCsvCategoriesByPayee([
      expenseRow({
        id: "move",
        date: "01.08.2026",
        description: "ING Extra-Konto",
        category: "Account transfer",
        amount: 50,
      }),
      expenseRow({
        id: "open",
        date: "02.08.2026",
        description: "ING Extra-Konto",
        category: "Miscellaneous",
        amount: 50,
      }),
    ]);
    expect(transfer.map((row) => row.category)).toEqual([
      "Account transfer",
      "Miscellaneous",
    ]);

    const split = alignBankCsvCategoriesByPayee([
      expenseRow({
        id: "g",
        date: "01.08.2026",
        description: "Yoon Handels",
        category: "Groceries",
        amount: 4,
      }),
      expenseRow({
        id: "r",
        date: "02.08.2026",
        description: "Yoon Handels",
        category: "Restaurants",
        amount: 4,
      }),
      expenseRow({
        id: "u",
        date: "03.08.2026",
        description: "Yoon Handels",
        category: "Miscellaneous",
        amount: 4,
      }),
    ]);
    expect(split.map((row) => row.category)).toEqual([
      "Groceries",
      "Restaurants",
      "Miscellaneous",
    ]);
  });

  it("collapses a shop that was only split across the two open labels", () => {
    const rows = alignBankCsvCategoriesByPayee([
      expenseRow({
        id: "misc",
        date: "17.09.2026",
        description: "Yoon Handels GmbH",
        category: "Miscellaneous",
        amount: 4.12,
      }),
      expenseRow({
        id: "open",
        date: "09.10.2026",
        description: "Yoon Handels",
        category: "Other",
        amount: 4.93,
      }),
    ]);
    expect(rows.map((row) => row.category)).toEqual(["Other", "Other"]);
  });

  it("keeps a real category on the flow where it was set", () => {
    const rows = alignBankCsvCategoriesByPayee([
      expenseRow({
        id: "in",
        date: "15.10.2026",
        description: "Friederike Mustermann",
        category: "Salary — Full-time",
        amount: 1200,
        flow: "income",
      }),
      expenseRow({
        id: "out-open",
        date: "16.10.2026",
        description: "Mustermann Friederike",
        category: "Other",
        amount: 40,
      }),
      expenseRow({
        id: "out-set",
        date: "17.10.2026",
        description: "Friederike Mustermann",
        category: "Gifts & Events",
        amount: 25,
      }),
      expenseRow({
        id: "out-sibling",
        date: "18.10.2026",
        description: "Mustermann Friederike\nSecureGo plus",
        category: "Other",
        amount: 15,
      }),
    ]);
    expect(rows.find((row) => row.id === "in")?.category).toBe(
      "Salary — Full-time",
    );
    expect(rows.find((row) => row.id === "out-open")?.category).toBe(
      "Gifts & Events",
    );
    expect(rows.find((row) => row.id === "out-set")?.category).toBe(
      "Gifts & Events",
    );
    expect(rows.find((row) => row.id === "out-sibling")?.category).toBe(
      "Gifts & Events",
    );
  });

  it("sends Grok the shop name, not the card slip", () => {
    expect(
      bankCsvGrokMerchantLabel(
        "tegut gute Lebens\nTEGUT SAGT DANKE 280715281383194",
      ),
    ).toBe("tegut gute Lebens");
    expect(bankCsvPayeeClusterKey("tegut gute Lebens")).toBe(
      bankCsvPayeeClusterKey("Lebens gute tegut"),
    );
  });
});

describe("leftover-only Grok merge", () => {
  it("never overwrites a unique local match", () => {
    const grok = mergeBankCsvAiLeftoverRows(
      [
        expenseRow({
          id: "rewe",
          date: "06.07.2026",
          description: "REWE SAGT DANKE",
          category: "Groceries",
          amount: 42,
        }),
        expenseRow({
          id: "misc",
          date: "06.07.2026",
          description: "UNKNOWN POS ACME",
          category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
          amount: 18,
        }),
      ],
      [
        {
          id: "rewe",
          category: "Restaurants",
          flags: [],
        },
        {
          id: "misc",
          category: "Transport",
          flags: [],
        },
      ],
      new Set(["Groceries", "Restaurants", "Transport", "Rent"]),
    );
    expect(grok.find((row) => row.id === "rewe")?.category).toBe("Groceries");
    expect(grok.find((row) => row.id === "rewe")?.suggestedCategory).toBe(
      undefined,
    );
    const misc = grok.find((row) => row.id === "misc");
    expect(misc?.category).toBe(BANK_CSV_LEFTOVER_EXPENSE_CATEGORY);
    expect(misc?.suggestedCategory).toBe("Transport");
    expect(misc?.applied).not.toBe(true);
  });

  it("does not book a Grok category without confirm", () => {
    const proposed = mergeBankCsvAiLeftoverRows(
      [
        expenseRow({
          id: "misc",
          date: "06.07.2026",
          description: "UNKNOWN POS ACME",
          category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
          amount: 18,
        }),
      ],
      [{ id: "misc", category: "Transport", flags: [] }],
      new Set(["Groceries", "Transport"]),
    );
    const open = proposed[0];
    expect(open?.category).toBe(BANK_CSV_LEFTOVER_EXPENSE_CATEGORY);
    expect(open?.suggestedCategory).toBe("Transport");
    expect(open?.suggestionDelta).not.toBeUndefined();
    expect(open?.applied).not.toBe(true);
    if (!open) throw new Error("expected a leftover row");
    const booked = applyRowSuggestion(open);
    expect(booked.category).toBe("Transport");
    expect(booked.applied).toBe(true);
  });

  it("keeps a leftover when Grok answers Account transfer", () => {
    const allowed = new Set([
      ...buildBankCsvAiCategoryCatalog(),
      "Account transfer",
    ]);
    expect(
      resolveBankCsvAiCategoryAgainstAllowed(
        "Account transfer",
        "expense",
        allowed,
      ),
    ).toBeNull();
    expect(buildBankCsvAiCategoryCatalog().includes("Account transfer")).toBe(
      false,
    );
    const grok = mergeBankCsvAiLeftoverRows(
      [
        expenseRow({
          id: "vinted",
          date: "31.08.2026",
          description: "Vinted UAB SecureGo plus EREF",
          category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
          amount: 36.39,
        }),
      ],
      [{ id: "vinted", category: "Account transfer", flags: [] }],
      allowed,
    );
    expect(grok[0]?.category).toBe(BANK_CSV_LEFTOVER_EXPENSE_CATEGORY);
  });

  it("keeps income Salary from Grok and still rejects Art. 9 labels", () => {
    const allowed = new Set(
      formatOutboundCategoryListForXai(buildBankCsvAiCategoryCatalog()),
    );
    expect(allowed.has("Salary — Full-time")).toBe(true);
    expect(allowed.has("Health & Medical")).toBe(false);

    expect(
      resolveBankCsvAiCategoryAgainstAllowed(
        "Salary — Full-time",
        "income",
        allowed,
      ),
    ).toBe("Salary — Full-time");
    expect(
      resolveBankCsvAiCategoryAgainstAllowed(
        "Health & Medical",
        "expense",
        allowed,
      ),
    ).toBeNull();

    const grok = mergeBankCsvAiLeftoverRows(
      [
        {
          id: "bonus",
          date: "06.07.2026",
          description: "ARBEITGEBER BONUS",
          category: BANK_CSV_LEFTOVER_INCOME_CATEGORY,
          amount: 500,
          currency: "EUR",
          flow: "income",
          flags: [],
        },
        expenseRow({
          id: "fielmann",
          date: "06.07.2026",
          description: "FIELMANN",
          category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
          amount: 89,
        }),
      ],
      [
        {
          id: "bonus",
          category: "Salary — Full-time",
          flags: [],
        },
        {
          id: "fielmann",
          category: "Health & Medical",
          flags: [],
        },
      ],
      allowed,
    );
    expect(grok.find((row) => row.id === "bonus")?.category).toBe(
      BANK_CSV_LEFTOVER_INCOME_CATEGORY,
    );
    expect(grok.find((row) => row.id === "bonus")?.suggestedCategory).toBe(
      "Salary — Full-time",
    );
    expect(grok.find((row) => row.id === "fielmann")?.category).toBe(
      BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
    );
    expect(
      grok.find((row) => row.id === "fielmann")?.suggestedCategory,
    ).toBeUndefined();
  });

  it("treats placeholder AI categories as uncategorized so the batch can save", () => {
    const allowed = new Set(["Groceries", "Transport", "Rent"]);
    const grok = mergeBankCsvAiLeftoverRows(
      [
        expenseRow({
          id: "pharmacy-miss",
          date: "06.07.2026",
          description: "APOTHEKE NORD CHAIN 9911",
          category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
          amount: 24.5,
        }),
        expenseRow({
          id: "shell",
          date: "06.07.2026",
          description: "SHELL TANKSTELLE",
          category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
          amount: 55,
        }),
      ],
      [
        {
          id: "pharmacy-miss",
          category: "Geschützte Kategorie 1",
          suggestedCategory: "Geschützte Kategorie 2",
          flags: [],
        },
        {
          id: "shell",
          category: "Transport",
          flags: [],
        },
      ],
      allowed,
    );
    expect(grok.find((row) => row.id === "pharmacy-miss")?.category).toBe(
      BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
    );
    expect(
      grok.find((row) => row.id === "pharmacy-miss")?.suggestedCategory,
    ).toBeUndefined();
    expect(grok.find((row) => row.id === "shell")?.category).toBe(
      BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
    );
    expect(grok.find((row) => row.id === "shell")?.suggestedCategory).toBe(
      "Transport",
    );
    expect(
      grok.some((row) => row.category.startsWith("Geschützte Kategorie")),
    ).toBe(false);
  });

  it("selects only unmatched leftover transactions for Grok", () => {
    const rows = [
      expenseRow({
        id: "dm",
        date: "06.07.2026",
        description: "DM SAGT DANKE",
        category: "Groceries",
        amount: 12,
      }),
      expenseRow({
        id: "leftover",
        date: "06.07.2026",
        description: "UNKNOWN POS ACME",
        category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
        amount: 9,
      }),
    ];
    const leftover = leftoverBankCsvTransactions(rows, [
      { id: "dm" },
      { id: "leftover" },
    ]);
    expect(leftover.map((tx) => tx.id)).toEqual(["leftover"]);
  });

  it("sends open lines to Grok again", () => {
    const rows = [
      expenseRow({
        id: "in",
        date: "15.10.2026",
        description: "Friederike Mustermann",
        category: BANK_CSV_LEFTOVER_INCOME_CATEGORY,
        amount: 80,
        flow: "income",
      }),
      expenseRow({
        id: "shop",
        date: "16.10.2026",
        description: "UNKNOWN POS ACME",
        category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
        amount: 9,
      }),
    ];
    expect(
      bankCsvGrokLeftoverTransactions(rows, [
        { id: "in", description: "Friederike Mustermann" },
        { id: "shop", description: "UNKNOWN POS ACME" },
      ]).map((tx) => tx.id),
    ).toEqual(["in", "shop"]);
  });

  it("keeps an ATM slip out of the Grok leftover set", () => {
    const rows = [
      expenseRow({
        id: "atm",
        date: "14.10.2026",
        description: "Bahnhofstr girocard GA 1",
        category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
        amount: 20,
      }),
      expenseRow({
        id: "shop",
        date: "14.10.2026",
        description: "UNKNOWN POS ACME",
        category: BANK_CSV_LEFTOVER_EXPENSE_CATEGORY,
        amount: 9,
      }),
    ];
    const leftover = bankCsvGrokLeftoverTransactions(rows, [
      { id: "atm", description: "Bahnhofstr girocard GA 1" },
      { id: "shop", description: "UNKNOWN POS ACME" },
    ]);
    expect(leftover.map((tx) => tx.id)).toEqual(["shop"]);
  });
});

describe("bank CSV Grok chunk caps", () => {
  it("keeps leftover-only chunk caps unchanged", () => {
    expect(BANK_CSV_MAX_GROK_CHUNKS).toBe(3);
    expect(BANK_CSV_GROK_CHUNK_SIZE).toBe(60);
  });
});

describe("buildBankCsvSavePlan", () => {
  it("groups income and excludes account transfers when requested", () => {
    const rows: BankCsvTransactionRow[] = [
      expenseRow({ date: "01.06.2026", category: "Groceries", amount: 40 }),
      expenseRow({
        date: "02.06.2026",
        category: BANK_CSV_ACCOUNT_TRANSFER_CATEGORY,
        amount: 500,
      }),
      {
        ...expenseRow({
          date: "03.06.2026",
          category: "Salary — Full-time",
          amount: 3000,
        }),
        flow: "income",
      },
    ];

    const plan = buildBankCsvSavePlan(rows, {
      includeExpenses: true,
      includeIncome: true,
      excludeAccountTransfers: true,
    });

    expect(plan.excludedTransferCount).toBe(1);
    expect(plan.groups).toHaveLength(2);

    const withIncomeTransfer = buildBankCsvSavePlan(
      [
        ...rows,
        {
          ...expenseRow({
            date: "04.06.2026",
            category: BANK_CSV_ACCOUNT_TRANSFER_CATEGORY,
            amount: 200,
          }),
          flow: "income" as const,
        },
      ],
      {
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
      },
    );
    expect(withIncomeTransfer.excludedTransferCount).toBe(2);
    expect(plan.groups.find((g) => g.flow === "income")?.actual).toBe(3000);
    expect(plan.groups.find((g) => g.category === "Groceries")?.actual).toBe(
      40,
    );
  });
});

describe("groupBankCsvIncomeByPeriod", () => {
  it("sums income by month and category", () => {
    const rows = [
      {
        ...expenseRow({
          date: "01.07.2026",
          category: "Dividends & Interest",
          amount: 3.32,
        }),
        flow: "income" as const,
      },
      {
        ...expenseRow({
          date: "15.07.2026",
          category: "Transfers In",
          amount: 6000,
        }),
        flow: "income" as const,
      },
    ];
    const { groups } = groupBankCsvIncomeByPeriod(rows);
    expect(groups).toHaveLength(2);
  });
});

describe("buildBankStatementSummary (premium import UX)", () => {
  const mockTxs = (overrides: Partial<ParsedBankTransaction>[] = []) => [
    {
      id: "1",
      date: "2026-01-05",
      description: "REWE",
      amount: 12.5,
      currency: "EUR",
      flow: "expense" as const,
    },
    {
      id: "2",
      date: "2026-01-10",
      description: "Salary ACME",
      amount: 4200,
      currency: "EUR",
      flow: "income" as const,
    },
    ...overrides,
  ];

  it("produces rich summary for CAMT", () => {
    const summary = buildBankStatementSummary(
      "camt053",
      mockTxs() as ParsedBankTransaction[],
    );
    expect(summary.isCamt).toBe(true);
    expect(summary.badgeLabel).toContain("CAMT.053");
    expect(summary.txCount).toBe(2);
    expect(summary.totalIncomeEur).toBe(4200);
    expect(summary.totalExpenseEur).toBe(12.5);
    expect(summary.benefitLine).toContain("statement check");
    expect(summary.dateRange).toContain("2026-01-05");
    expect(summary.integrity.status).toBe("unknown");
    expect(summary.integrity.reason).toBe("missing_balances");
  });

  it("reports balanced integrity when CAMT balances match transactions", () => {
    const txs = mockTxs() as ParsedBankTransaction[];
    // 1000 + 4200 - 12.5 = 5187.5
    const summary = buildBankStatementSummary("camt053", txs, {
      statement: {
        opening: 1000,
        closing: 5187.5,
        currency: "EUR",
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        iban: "DE89370400440532013000",
        accountName: "Girokonto Haushalt",
        institutionName: "Musterbank AG",
      },
    });
    expect(summary.integrity.status).toBe("balanced");
    expect(summary.accountName).toBe("Girokonto Haushalt");
    expect(summary.benefitLine).toContain("balanced");
    expect(summary.dateRange).toBe("2026-01-01 – 2026-01-31");
    expect(summary.dateRangeStart).toBe("2026-01-01");
    expect(summary.dateRangeEnd).toBe("2026-01-31");
  });

  it("orders a German CSV range earliest day first", () => {
    const txs: Partial<ParsedBankTransaction>[] = [
      {
        id: "new",
        date: "01.09.2026",
        description: "REWE",
        amount: 10,
        currency: "EUR",
        flow: "expense" as const,
      },
      {
        id: "old",
        date: "31.08.2026",
        description: "ALDI",
        amount: 8,
        currency: "EUR",
        flow: "expense" as const,
      },
      {
        id: "mid",
        date: "15.03.2026",
        description: "Lohn",
        amount: 100,
        currency: "EUR",
        flow: "income" as const,
      },
    ];
    const summary = buildBankStatementSummary(
      "volksbank",
      txs as ParsedBankTransaction[],
    );
    expect(summary.dateRangeStart).toBe("2026-03-15");
    expect(summary.dateRangeEnd).toBe("2026-09-01");
    expect(summary.dateRange).toBe("2026-03-15 – 2026-09-01");
  });

  it("flips a statement window that arrives latest-first", () => {
    const summary = buildBankStatementSummary(
      "camt053",
      mockTxs() as ParsedBankTransaction[],
      {
        statement: {
          opening: null,
          closing: null,
          currency: "EUR",
          periodStart: "2026-09-01",
          periodEnd: "2026-08-31",
          iban: null,
          accountName: null,
          institutionName: null,
        },
      },
    );
    expect(summary.dateRange).toBe("2026-08-31 – 2026-09-01");
    expect(summary.periodStart).toBe("2026-08-31");
    expect(summary.periodEnd).toBe("2026-09-01");
  });

  it("labels CSV nicely and computes zero income case", () => {
    const txs: Partial<ParsedBankTransaction>[] = [
      {
        id: "a",
        date: "30.06.2026",
        description: "EDEKA",
        amount: 45.2,
        currency: "EUR",
        flow: "expense" as const,
      },
    ];
    const summary = buildBankStatementSummary(
      "volksbank",
      txs as ParsedBankTransaction[],
    );
    expect(summary.isCamt).toBe(false);
    expect(summary.badgeLabel).toContain("Volksbank");
    expect(summary.totalIncomeEur).toBe(0);
    expect(summary.totalExpenseEur).toBe(45.2);
  });
});

describe("generateImportHash", () => {
  it("produces stable content-based hash for dedup", () => {
    const h1 = generateImportHash({
      date: "30.06.2026",
      amount: 12.5,
      description: "REWE Markt  DE Musterstadt",
      flow: "expense",
    });
    const h2 = generateImportHash({
      date: "2026-06-30",
      amount: 12.5,
      description: "rewe markt de musterstadt",
      flow: "expense",
    });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^bankcsv:/);

    const hIncome = generateImportHash({
      date: "2026-01-05",
      amount: 4200,
      description: "Salary",
      flow: "income",
    });
    expect(hIncome).not.toBe(h1);
  });
});

describe("resolveBankCsvMergedActual", () => {
  it("adds or replaces totals", () => {
    expect(resolveBankCsvMergedActual("replace", 100, 50)).toBe(100);
    expect(resolveBankCsvMergedActual("add", 100, 50)).toBe(150);
  });
});

describe("analyzeBankCsvDupImpact", () => {
  it("counts new vs duplicate hashes and replace orphans in covered months", () => {
    const importRows = [
      expenseRow({
        id: "a",
        date: "2026-03-01",
        category: "Groceries",
        amount: 10,
        description: "REWE",
      }),
      expenseRow({
        id: "b",
        date: "2026-03-02",
        category: "Groceries",
        amount: 20,
        description: "ALDI",
      }),
    ];
    const keepHash = generateImportHash({
      date: "2026-03-01",
      amount: 10,
      description: "REWE",
      flow: "expense",
    });
    const orphanHash = generateImportHash({
      date: "2026-03-05",
      amount: 99,
      description: "OLD LINE",
      flow: "expense",
    });
    const otherMonthHash = generateImportHash({
      date: "2026-01-01",
      amount: 5,
      description: "JAN",
      flow: "expense",
    });

    const impact = analyzeBankCsvDupImpact(
      importRows,
      [
        { date: "2026-03-01", importHash: keepHash },
        { date: "2026-03-05", importHash: orphanHash },
        { date: "2026-01-01", importHash: otherMonthHash },
        { date: "2026-03-02", importHash: null },
        { date: "2026-03-03", importHash: "bankais:finapi:tx-1" },
      ],
      {
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
      },
    );

    expect(impact.total).toBe(2);
    expect(impact.newCount).toBe(1);
    expect(impact.dupCount).toBe(1);
    expect(impact.aisDupCount).toBe(0);
    expect(impact.priorAisCount).toBe(1);
    expect(impact.priorBankImportCount).toBe(2);
    expect(impact.replaceRemoveCount).toBe(1);
  });

  it("skips CAMT lines that already exist via AIS on the selected account", () => {
    const impact = analyzeBankCsvDupImpact(
      [
        expenseRow({
          date: "2026-03-10",
          category: "Groceries",
          amount: 12.5,
          description: "REWE Markt GmbH\nREWE SAGT DANKE",
          hashDescription: "REWE SAGT DANKE",
        }),
        expenseRow({
          date: "2026-01-04",
          category: "Groceries",
          amount: 8,
          description: "ALDI",
        }),
      ],
      [
        {
          date: "2026-03-10",
          importHash: "bankais:finapi:tx-rewe",
          accountId: "giro-1",
          amount: 12.5,
          flow: "expense",
        },
      ],
      {
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
        accountId: "giro-1",
      },
    );

    expect(impact.total).toBe(2);
    expect(impact.dupCount).toBe(1);
    expect(impact.aisDupCount).toBe(1);
    expect(impact.newCount).toBe(1);
    expect(impact.priorAisCount).toBe(1);
    expect(impact.priorBankImportCount).toBe(0);
  });

  it("keeps a second same-day same-amount file line when AIS has only one", () => {
    const impact = analyzeBankCsvDupImpact(
      [
        expenseRow({
          date: "2026-03-10",
          category: "Dining",
          amount: 4.5,
          description: "Cafe A",
        }),
        expenseRow({
          date: "2026-03-10",
          category: "Dining",
          amount: 4.5,
          description: "Cafe B",
        }),
      ],
      [
        {
          date: "2026-03-10",
          importHash: "bankais:finapi:tx-cafe",
          accountId: "giro-1",
          amount: 4.5,
          flow: "expense",
        },
      ],
      {
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
        accountId: "giro-1",
      },
    );

    expect(impact.dupCount).toBe(1);
    expect(impact.aisDupCount).toBe(1);
    expect(impact.newCount).toBe(1);
  });

  it("marks rows the save will skip", () => {
    const savedHash = generateImportHash({
      date: "2026-03-01",
      amount: 10,
      description: "REWE",
      flow: "expense",
    });
    const rows = [
      expenseRow({
        id: "spend",
        date: "2026-03-01",
        category: "Groceries",
        amount: 10,
        description: "REWE",
      }),
      expenseRow({
        id: "again",
        date: "2026-03-04",
        category: "Groceries",
        amount: 8,
        description: "ALDI",
      }),
      expenseRow({
        id: "again-2",
        date: "2026-03-04",
        category: "Groceries",
        amount: 8,
        description: "ALDI",
      }),
      expenseRow({
        id: "transfer",
        date: "2026-03-02",
        category: BANK_CSV_ACCOUNT_TRANSFER_CATEGORY,
        amount: 50,
        description: "Visa",
      }),
      expenseRow({
        id: "blank-date",
        date: "",
        category: "Groceries",
        amount: 4,
        description: "Kiosk",
      }),
      expenseRow({
        id: "zero",
        date: "2026-03-03",
        category: "Groceries",
        amount: 0,
        description: "Zero",
      }),
      {
        ...expenseRow({
          id: "pay",
          date: "2026-03-05",
          category: "Salary",
          amount: 1000,
          description: "Payroll",
        }),
        flow: "income" as const,
      },
      expenseRow({
        id: "ais",
        date: "2026-03-10",
        category: "Dining",
        amount: 12.5,
        description: "Cafe",
      }),
    ];
    const options = {
      includeExpenses: true,
      includeIncome: false,
      excludeAccountTransfers: true,
      accountId: "giro-1",
      mergeMode: "add" as const,
    };
    const existing = [
      {
        date: "2026-03-01",
        importHash: savedHash,
        accountId: "giro-1",
        amount: 10,
        flow: "expense" as const,
      },
      {
        date: "2026-03-10",
        importHash: "bankais:finapi:tx-cafe",
        accountId: "giro-1",
        amount: 12.5,
        flow: "expense" as const,
      },
    ];

    expect(markBankCsvImportRows(rows, null, options)).toEqual([
      "save",
      "save",
      "skip_duplicate",
      "skip_transfer",
      "skip_date",
      "skip_amount",
      "skip_income",
      "save",
    ]);
    expect(markBankCsvImportRows(rows, existing, options)).toEqual([
      "skip_duplicate",
      "save",
      "skip_duplicate",
      "skip_transfer",
      "skip_date",
      "skip_amount",
      "skip_income",
      "skip_open_banking",
    ]);
    expect(
      markBankCsvImportRows(rows, existing, {
        ...options,
        mergeMode: "replace",
      })[0],
    ).toBe("save");
    expect(
      markBankCsvImportRows(
        [
          expenseRow({
            date: "2026-03-06",
            category: "Groceries",
            amount: 3,
            description: "Bakery",
          }),
        ],
        null,
        { ...options, includeExpenses: false, includeIncome: true },
      ),
    ).toEqual(["skip_spending"]);
  });

  it("does not let a €40 split leg eat a €40 coffee file slot", () => {
    const impact = analyzeBankCsvDupImpact(
      [
        expenseRow({
          date: "2026-03-10",
          category: "Dining",
          amount: 40,
          description: "Cafe",
        }),
      ],
      [
        {
          date: "2026-03-10",
          importHash: null,
          accountId: "giro-1",
          amount: 40,
          flow: "expense",
          splitRole: "leg",
        },
      ],
      {
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
        accountId: "giro-1",
      },
    );
    expect(impact.dupCount).toBe(0);
    expect(impact.aisDupCount).toBe(0);
    expect(impact.newCount).toBe(1);
  });

  it("does not treat AIS on another cash account as a duplicate", () => {
    const impact = analyzeBankCsvDupImpact(
      [
        expenseRow({
          date: "2026-03-10",
          category: "Groceries",
          amount: 12.5,
          description: "REWE",
        }),
      ],
      [
        {
          date: "2026-03-10",
          importHash: "bankais:finapi:tx-rewe",
          accountId: "other-giro",
          amount: 12.5,
          flow: "expense",
        },
      ],
      {
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
        accountId: "giro-1",
      },
    );

    expect(impact.dupCount).toBe(0);
    expect(impact.aisDupCount).toBe(0);
    expect(impact.newCount).toBe(1);
    expect(impact.priorAisCount).toBe(1);
  });

  it("excludes account transfers when option is on", () => {
    const impact = analyzeBankCsvDupImpact(
      [
        expenseRow({
          date: "2026-03-01",
          category: "Account transfer",
          amount: 100,
          description: "CC settlement",
        }),
        expenseRow({
          date: "2026-03-02",
          category: "Groceries",
          amount: 12,
          description: "REWE",
        }),
      ],
      [],
      {
        includeExpenses: true,
        includeIncome: true,
        excludeAccountTransfers: true,
      },
    );
    expect(impact.total).toBe(1);
    expect(impact.newCount).toBe(1);
  });
});

describe("listBankCsvRowPeriods", () => {
  it("returns sorted unique months from row dates", () => {
    expect(
      listBankCsvRowPeriods([
        { date: "15.07.2026" },
        { date: "2026-06-02" },
        { date: "01.07.2026" },
        { date: "bad" },
      ]),
    ).toEqual([
      { year: 2026, month: 6 },
      { year: 2026, month: 7 },
    ]);
  });
});

describe("capBankCsvImportRows", () => {
  it("leaves short lists unchanged", () => {
    expect(capBankCsvImportRows([1, 2, 3], 5)).toEqual({
      rows: [1, 2, 3],
      total: 3,
      truncated: 0,
    });
  });

  it("caps at max and reports truncated count", () => {
    const input = Array.from(
      { length: BANK_CSV_MAX_IMPORT_ROWS + 12 },
      (_, i) => i,
    );
    const capped = capBankCsvImportRows(input);
    expect(capped.total).toBe(BANK_CSV_MAX_IMPORT_ROWS + 12);
    expect(capped.truncated).toBe(12);
    expect(capped.rows).toHaveLength(BANK_CSV_MAX_IMPORT_ROWS);
    expect(capped.rows[0]).toBe(0);
    expect(capped.rows.at(-1)).toBe(BANK_CSV_MAX_IMPORT_ROWS - 1);
  });
});

describe("mergeBankCsvGrokUpgrade", () => {
  const baseLocal = buildLocalBankCsvAnalysis({
    year: 2026,
    month: 3,
    format: "generic",
    transactions: [
      {
        id: "a",
        date: "2026-03-01",
        description: "REWE",
        amount: 40,
        currency: "EUR",
        flow: "expense",
      },
      {
        id: "b",
        date: "2026-03-02",
        description: "Shell",
        amount: 60,
        currency: "EUR",
        flow: "expense",
      },
    ],
  });

  it("keeps protected categories and upgrades the rest", () => {
    const current = baseLocal.rows.map((r) =>
      r.id === "a" ? { ...r, category: "Dining Out" } : r,
    );
    const grok: typeof baseLocal = {
      ...baseLocal,
      source: "grok",
      modelId: "grok-test",
      rows: baseLocal.rows.map((r) => ({
        ...r,
        category: r.id === "a" ? "Groceries" : "Transport",
        flags: r.id === "a" ? (["duplicate"] as const) : r.flags,
      })),
    };
    const merged = mergeBankCsvGrokUpgrade({
      currentRows: current,
      grokResult: grok,
      protectedIds: new Set(["a"]),
    });
    expect(merged.rows.find((r) => r.id === "a")?.category).toBe("Dining Out");
    expect(merged.rows.find((r) => r.id === "a")?.flags).toContain("duplicate");
    expect(merged.rows.find((r) => r.id === "b")?.category).toBe("Transport");
    expect(merged.source).toBe("grok");
  });
});

describe("clampBankCsvApiTransaction", () => {
  it("C-1 card: Grok gets the shop headline; slotMatchText holds the slip, only on the rows", () => {
    const shop = "SYNTHTOOL, SOFTWARE US SYNTHTOOL.COM";
    const headline = "SYNTHTOOL, SOFTWARE";
    const csv = [
      "Buchungstag;Valuta;Name Zahlungsbeteiligter;Verwendungszweck;Betrag",
      `29.09.2023;28.09.2023;MUSTER MAX;${shop} EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom 27.09.2023;-17,40`,
    ].join("\n");
    const parsed = parseBankCsv(csv);
    const raw = parsed.transactions[0];
    if (!raw) throw new Error("expected a parsed Volksbank row");
    const clamped = clampBankCsvApiTransaction(raw);
    expect(clamped.description).toBe(headline);
    expect(clamped).not.toHaveProperty("slotMatchText");
    expect(raw.hashDescription).toBe("MUSTER MAX");

    const full = bankCsvSlotMatchText(raw.description);
    expect(full).toBe(raw.description.trim());
    expect(full).toMatch(new RegExp(`^${headline}`));
    expect(full).toContain(headline);
    expect(full).toContain("Umsatz vom 27.09.2023");

    const local = buildLocalBankCsvAnalysis({
      year: 2023,
      month: 9,
      format: parsed.format,
      transactions: [clamped],
    });
    const rows = withBankCsvSlotMatchText(local.rows, [raw]);
    expect(rows[0]?.description).toBe(headline);
    expect(rows[0]?.slotMatchText).toBe(full);

    // Grok upgrade keeps the client-only match text and shop description.
    const merged = mergeBankCsvGrokUpgrade({
      currentRows: rows,
      grokResult: {
        ...local,
        rows: local.rows.map((r) => ({ ...r, category: "Software" })),
      },
      protectedIds: new Set(),
    });
    expect(merged.rows[0]?.slotMatchText).toBe(full);
    expect(merged.rows[0]?.description).toBe(headline);
  });

  it("slotMatchText is absent when the clamp keeps the whole text, and bounded at 500", () => {
    expect(bankCsvSlotMatchText("REWE SAGT DANKE")).toBeUndefined();
    expect(bankCsvSlotMatchText("   ")).toBeUndefined();
    const long = bankCsvSlotMatchText(`HOLDER\n${"z".repeat(900)}`);
    expect(long?.length).toBe(500);
    // Row count mismatch: rows pass through unchanged.
    expect(withBankCsvSlotMatchText([], [{ description: "A\nB" }])).toEqual([]);
  });

  it("clamps long description and id to schema limits", () => {
    const longId = `bankcsv:${"x".repeat(80)}`;
    const clamped = clampBankCsvApiTransaction({
      id: longId,
      date: "2026-03-01T12:00:00.000Z-extra",
      description: "y".repeat(300),
      currency: "EUROPEAN",
      amount: 1,
      flow: "expense" as const,
    });
    expect(clamped.id.length).toBeLessThanOrEqual(64);
    expect(clamped.date.length).toBeLessThanOrEqual(32);
    expect(clamped.description.length).toBe(256);
    expect(clamped.currency.length).toBeLessThanOrEqual(8);
  });

  it("sends the merchant headline to Grok, not the POS slip", () => {
    const clamped = clampBankCsvApiTransaction({
      id: "row-1",
      date: "2026-02-17",
      description: "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
      currency: "EUR",
      amount: 12.34,
      flow: "expense" as const,
    });
    expect(clamped.description).toBe("REWE SAGT DANKE");
  });

  it("keeps Wertpapierabrechnung purpose on the categorize haystack", () => {
    const clamped = clampBankCsvApiTransaction({
      id: "row-1",
      date: "2026-09-02",
      description: "Musterbank eG\nWERTPAPIERABRECHNUNG KAUF WKN 870747",
      currency: "EUR",
      amount: 9502.99,
      flow: "expense" as const,
    });
    expect(clamped.description).toMatch(/WERTPAPIERABRECHNUNG/);
    expect(clamped.description).toMatch(/Musterbank eG/);
  });

  it("keeps girocard GA on a parsed Volksbank ATM row", () => {
    const csv = [
      "Bezeichnung Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag",
      "Giro;14.10.2026;VR REGIONALBANK EG;Lastschrift;VR REGIONALBANK EG Hauptstr. 1/Neustadt/DE 14.10.2026/12:00 girocard GA 50000000/1;-20,00",
    ].join("\n");
    const parsed = parseBankCsv(csv);
    expect(parsed.format).toBe("volksbank");
    const raw = parsed.transactions[0];
    if (!raw) {
      throw new Error("expected a parsed Volksbank row");
    }
    expect(raw.description).toMatch(/girocard GA/i);
    expect(raw.description).toContain("\n");

    const clamped = clampBankCsvApiTransaction(raw);
    expect(clamped.description).toMatch(/girocard GA/i);
    expect(clamped.description.length).toBeLessThanOrEqual(256);
    expect(payeeMatchesRule(clamped.description, "girocard ga")).toBe(true);

    const analysis = buildLocalBankCsvAnalysis({
      year: 2026,
      month: 10,
      format: "volksbank",
      transactions: [clamped],
    });
    expect(analysis.rows[0]?.category).toBe("Miscellaneous");
    expect(bankCsvGrokLeftoverTransactions(analysis.rows, [clamped])).toEqual(
      [],
    );
  });
});

describe("listBankCsvSavePeriods", () => {
  it("returns sorted unique months from save plan", () => {
    const plan = buildBankCsvSavePlan(
      [
        expenseRow({ date: "01.06.2026", category: "Groceries", amount: 10 }),
        expenseRow({ date: "15.07.2026", category: "Transport", amount: 20 }),
        expenseRow({ date: "02.06.2026", category: "Rent", amount: 800 }),
      ],
      {
        includeExpenses: true,
        includeIncome: false,
        excludeAccountTransfers: false,
      },
    );
    expect(listBankCsvSavePeriods(plan)).toEqual([
      { year: 2026, month: 6 },
      { year: 2026, month: 7 },
    ]);
    expect(bankCsvSpendHref({ year: 2026, month: 7 })).toBe(
      "/budget/spend?year=2026&month=7&view=bookings",
    );
  });
});

describe("deriveBankCsvAnalysisPeriod", () => {
  it("uses the latest transaction month", () => {
    expect(
      deriveBankCsvAnalysisPeriod([
        { date: "28.05.2026" },
        { date: "06.07.2026" },
        { date: "02.06.2026" },
      ]),
    ).toEqual({ year: 2026, month: 7 });
  });
});
