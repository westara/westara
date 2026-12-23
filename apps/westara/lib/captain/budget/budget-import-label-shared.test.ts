import { describe, expect, it } from "vitest";

import {
  accountsForActualsPicker,
  accountsForBankImportPicker,
  bankImportAccountMatchIsCreateFromFile,
  bankImportCreateFromFileTitleNeedsLast4,
  buildBankImportAccountIdentityPatch,
  buildBankImportCreateFromFileDraft,
  defaultAccountIdFromOptions,
  defaultBankImportAccountId,
  formatBankImportCreateFromFileMeta,
  formatBudgetImportRunLabel,
  isBudgetImportRunStamp,
  matchBankImportAccountIdByIban,
  matchBankImportAccountIdByIbanLast4,
  matchBankImportAccountIdByName,
  prioritizeBankImportAccountsByFileIban,
  resolveBankImportAccountId,
  resolveBankImportAccountMatch,
  resolveBankImportDefaultLabel,
  resolveBankImportFileAccountHint,
  resolveBudgetImportRunLabel,
} from "@/lib/captain/budget/budget-import-label-shared";

describe("formatBudgetImportRunLabel", () => {
  it("formats a stable en-US date-time stamp", () => {
    const when = new Date("2026-07-16T14:32:00");
    const label = formatBudgetImportRunLabel(when, "en-US");
    expect(label).toMatch(/Jul/);
    expect(label).toMatch(/2026/);
    // en-US uses 12-hour clock (2:32 PM for 14:32 local)
    expect(label).toMatch(/32/);
  });

  it("formats de-DE with German month style", () => {
    const when = new Date("2026-07-16T09:05:00");
    const label = formatBudgetImportRunLabel(when, "de-DE");
    expect(label).toMatch(/2026/);
    expect(label.length).toBeGreaterThan(8);
  });
});

describe("isBudgetImportRunStamp", () => {
  it("recognizes locale date-time stamps", () => {
    expect(isBudgetImportRunStamp("16 Jul 2026, 14:32")).toBe(true);
    expect(isBudgetImportRunStamp("16. Aug. 2026, 10:39")).toBe(true);
    expect(isBudgetImportRunStamp("Jul 16, 2026, 2:32 PM")).toBe(true);
    expect(isBudgetImportRunStamp("Mar CAMT")).toBe(false);
    expect(isBudgetImportRunStamp(null)).toBe(false);
  });
});

describe("resolveBudgetImportRunLabel", () => {
  const now = new Date("2026-07-16T14:32:00");

  it("uses custom label when provided", () => {
    expect(
      resolveBudgetImportRunLabel("  June salary  ", {
        formatLocale: "en-US",
        now,
      }),
    ).toBe("June salary");
  });

  it("falls back to date-time when empty or whitespace", () => {
    const stamp = formatBudgetImportRunLabel(now, "en-US");
    expect(
      resolveBudgetImportRunLabel("", { formatLocale: "en-US", now }),
    ).toBe(stamp);
    expect(
      resolveBudgetImportRunLabel("   ", { formatLocale: "en-US", now }),
    ).toBe(stamp);
    expect(
      resolveBudgetImportRunLabel(null, { formatLocale: "en-US", now }),
    ).toBe(stamp);
  });

  it("prefers CAMT account name over date-time when field is empty", () => {
    expect(
      resolveBudgetImportRunLabel("", {
        formatLocale: "en-US",
        now,
        preferredDefault: "  Girokonto Haushalt  ",
      }),
    ).toBe("Girokonto Haushalt");
  });

  it("still prefers an explicit custom label over CAMT name", () => {
    expect(
      resolveBudgetImportRunLabel("June salary", {
        formatLocale: "en-US",
        now,
        preferredDefault: "Girokonto",
      }),
    ).toBe("June salary");
  });

  it("clamps long labels to 500 chars", () => {
    const long = "x".repeat(600);
    expect(
      resolveBudgetImportRunLabel(long, { formatLocale: "en-US", now }).length,
    ).toBe(500);
  });
});

describe("accountsForBankImportPicker", () => {
  it("keeps only active bank_cash accounts, name-sorted", () => {
    const rows = accountsForBankImportPicker([
      {
        id: "p",
        name: "Portfolio",
        accountType: "bank_portfolio",
        isActive: true,
      },
      {
        id: "s",
        name: "Savings",
        accountType: "bank_cash",
        isActive: true,
      },
      {
        id: "c",
        name: "Checking",
        accountType: "bank_cash",
        isActive: true,
      },
      {
        id: "x",
        name: "Old",
        accountType: "bank_cash",
        isActive: false,
      },
      {
        id: "btc",
        name: "Cold storage",
        accountType: "btc_wallet",
        isActive: true,
      },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["c", "s"]);
  });
});

describe("accountsForActualsPicker", () => {
  it("keeps only active cash for manual Istwert create", () => {
    const rows = accountsForActualsPicker([
      {
        id: "p",
        name: "Portfolio",
        accountType: "bank_portfolio",
        isActive: true,
      },
      {
        id: "o",
        name: "Loan",
        accountType: "other",
        isActive: true,
      },
      {
        id: "c",
        name: "Checking",
        accountType: "bank_cash",
        isActive: true,
      },
      {
        id: "btc",
        name: "Cold storage",
        accountType: "btc_wallet",
        isActive: true,
      },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["c"]);
  });
});

describe("defaultAccountIdFromOptions", () => {
  it("uses the sole option and otherwise stays unset", () => {
    expect(defaultAccountIdFromOptions([{ id: "only" }])).toBe("only");
    expect(defaultAccountIdFromOptions([{ id: "a" }, { id: "b" }], "b")).toBe(
      "b",
    );
    expect(defaultAccountIdFromOptions([{ id: "a" }, { id: "b" }])).toBeNull();
  });
});

describe("defaultBankImportAccountId", () => {
  const accounts = [
    {
      id: "p",
      name: "Portfolio",
      accountType: "bank_portfolio",
      isActive: true,
    },
    {
      id: "c",
      name: "Checking",
      accountType: "bank_cash",
      isActive: true,
    },
  ];

  it("ignores remembered non-cash ids", () => {
    expect(defaultBankImportAccountId(accounts, "p")).toBe("c");
  });

  it("prefers sole cash when several accounts and nothing remembered", () => {
    expect(defaultBankImportAccountId(accounts, "gone")).toBe("c");
    expect(defaultBankImportAccountId(accounts, null)).toBe("c");
  });

  it("returns null when multiple cash accounts and nothing remembered", () => {
    const multiCash = [
      ...accounts,
      {
        id: "c2",
        name: "Savings",
        accountType: "bank_cash",
        isActive: true,
      },
    ];
    expect(defaultBankImportAccountId(multiCash, null)).toBeNull();
  });

  it("returns null when only non-cash accounts exist", () => {
    expect(
      defaultBankImportAccountId(
        [
          {
            id: "only",
            name: "Main",
            accountType: "bank_portfolio",
            isActive: true,
          },
        ],
        null,
      ),
    ).toBeNull();
  });

  it("returns null when no active accounts", () => {
    expect(defaultBankImportAccountId([], null)).toBeNull();
  });
});

describe("matchBankImportAccountIdByName", () => {
  const accounts = [
    {
      id: "giro",
      name: "Girokonto Haushalt",
      accountType: "bank_cash",
      isActive: true,
    },
    {
      id: "depot",
      name: "Depot",
      accountType: "bank_portfolio",
      isActive: true,
    },
  ];

  it("matches exact name case-insensitively", () => {
    expect(matchBankImportAccountIdByName(accounts, "girokontO haushalt")).toBe(
      "giro",
    );
  });

  it("matches unique substring", () => {
    expect(matchBankImportAccountIdByName(accounts, "Girokonto")).toBe("giro");
  });

  it("skips substring when exact is required", () => {
    expect(
      matchBankImportAccountIdByName(accounts, "Girokonto", { exact: true }),
    ).toBeNull();
  });

  it("never matches non-cash accounts even by exact name", () => {
    expect(matchBankImportAccountIdByName(accounts, "Depot")).toBeNull();
  });

  it("returns null when ambiguous", () => {
    expect(
      matchBankImportAccountIdByName(
        [
          ...accounts,
          {
            id: "giro2",
            name: "Girokonto Partner",
            accountType: "bank_cash",
            isActive: true,
          },
        ],
        "Girokonto",
      ),
    ).toBeNull();
  });

  it("returns null for empty or inactive-only pools", () => {
    expect(matchBankImportAccountIdByName(accounts, "")).toBeNull();
    expect(
      matchBankImportAccountIdByName(
        [
          {
            id: "x",
            name: "Girokonto",
            accountType: "bank_cash",
            isActive: false,
          },
        ],
        "Girokonto",
      ),
    ).toBeNull();
  });
});

describe("matchBankImportAccountIdByIban", () => {
  const accounts = [
    {
      id: "giro",
      name: "Girokonto",
      accountType: "bank_cash",
      isActive: true,
      iban: "DE89370400440532013000",
    },
    {
      id: "other",
      name: "Other",
      accountType: "bank_cash",
      isActive: true,
      iban: null,
    },
  ];

  it("matches normalized IBAN", () => {
    expect(
      matchBankImportAccountIdByIban(accounts, "de89 3704 0044 0532 0130 00"),
    ).toBe("giro");
  });

  it("returns null when unknown", () => {
    expect(
      matchBankImportAccountIdByIban(accounts, "DE00500105175407324931"),
    ).toBeNull();
  });
});

describe("matchBankImportAccountIdByIbanLast4", () => {
  it("matches stored last-4 when full IBAN is missing", () => {
    expect(
      matchBankImportAccountIdByIbanLast4(
        [
          {
            id: "giro",
            name: "NB · VR Bank Cash · 0044",
            accountType: "bank_cash",
            isActive: true,
            iban: null,
            ibanLast4: "0044",
          },
          {
            id: "other",
            name: "Other",
            accountType: "bank_cash",
            isActive: true,
            iban: null,
          },
        ],
        "DE89370400440532010044",
      ),
    ).toBe("giro");
  });

  it("returns null when two cash accounts share the last-4", () => {
    expect(
      matchBankImportAccountIdByIbanLast4(
        [
          {
            id: "a",
            name: "A",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0044",
          },
          {
            id: "b",
            name: "B",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0044",
          },
        ],
        "DE89370400440532010044",
      ),
    ).toBeNull();
  });

  it("prefers Giro over Kreditkartenkonto when they share last-4", () => {
    const accounts = [
      {
        id: "giro",
        name: "MB · VR Bank Cash · 0042",
        accountType: "bank_cash",
        isActive: true,
        ibanLast4: "0042",
      },
      {
        id: "card",
        name: "MB · Kreditkartenkonto",
        accountType: "bank_cash",
        isActive: true,
        ibanLast4: "0042",
      },
    ];
    expect(
      matchBankImportAccountIdByIbanLast4(
        accounts,
        "DE22123456789012340042",
        "Kontokorrent",
      ),
    ).toBe("giro");
    expect(
      matchBankImportAccountIdByIbanLast4(accounts, "DE22123456789012340042"),
    ).toBe("giro");
    expect(
      matchBankImportAccountIdByIbanLast4(
        accounts,
        "DE97123456789012340042",
        "Kreditkartenkonto",
      ),
    ).toBe("card");
  });

  it("stays blank when only a savings account survives a shared last-4", () => {
    expect(
      matchBankImportAccountIdByIbanLast4(
        [
          {
            id: "card",
            name: "Kreditkartenkonto",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
          {
            id: "tag",
            name: "Tagesgeld",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
        ],
        "DE22123456789012340042",
        "Max Beispiel",
      ),
    ).toBeNull();
  });

  it("stays blank when an owner name shares a tail with Giro and Tagesgeld", () => {
    expect(
      matchBankImportAccountIdByIbanLast4(
        [
          {
            id: "giro",
            name: "VR Bank Giro · 6621",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "term",
            name: "Termineinlage",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "card",
            name: "Kreditkartenkonto",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
        ],
        "DE22123456789012346621",
        "Max Beispiel",
      ),
    ).toBeNull();
    expect(
      matchBankImportAccountIdByIbanLast4(
        [
          {
            id: "giro",
            name: "VR Bank Giro · 6621",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "term",
            name: "Termineinlage",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
        ],
        "DE22123456789012346621",
        "Kontokorrent",
      ),
    ).toBe("giro");
  });

  it("stays blank when the file is a savings product and Giro shares the last-4", () => {
    expect(
      matchBankImportAccountIdByIbanLast4(
        [
          {
            id: "giro",
            name: "Giro",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
          {
            id: "term",
            name: "Termineinlage",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
        ],
        "DE74123456780000000042",
        "Tagesgeld",
      ),
    ).toBeNull();
  });
});

describe("resolveBankImportAccountId", () => {
  const accounts = [
    {
      id: "giro",
      name: "Girokonto Haushalt",
      accountType: "bank_cash",
      isActive: true,
      iban: "DE89370400440532013000",
    },
    {
      id: "depot",
      name: "Depot",
      accountType: "bank_portfolio",
      isActive: true,
    },
  ];

  it("prefers IBAN match over name and remembered", () => {
    expect(
      resolveBankImportAccountId({
        accounts,
        rememberedId: "depot",
        fileAccountName: "Depot",
        fileIban: "DE89370400440532013000",
      }),
    ).toBe("giro");
  });

  it("prefers CAMT name match over remembered id", () => {
    expect(
      resolveBankImportAccountId({
        accounts,
        rememberedId: "depot",
        fileAccountName: "Girokonto Haushalt",
      }),
    ).toBe("giro");
  });

  it("falls back to sole bank_cash when remembered is non-cash", () => {
    expect(
      resolveBankImportAccountId({
        accounts,
        rememberedId: "depot",
        fileAccountName: null,
      }),
    ).toBe("giro");
  });

  it("never resolves a non-cash account even when it is the only match by name", () => {
    expect(
      resolveBankImportAccountId({
        accounts,
        rememberedId: null,
        fileAccountName: "Depot",
      }),
    ).toBe("giro"); // sole cash soft default — depot excluded from pool
  });
});

describe("resolveBankImportFileAccountHint", () => {
  it("asks to pick when nothing is selected", () => {
    expect(
      resolveBankImportFileAccountHint({
        fileIban: "DE74123456780000000042",
        selected: null,
      }),
    ).toEqual({ kind: "pick", last4: "0042" });
  });

  it("matches stored last-4", () => {
    expect(
      resolveBankImportFileAccountHint({
        fileIban: "DE74123456780000000042",
        selected: { iban: null, ibanLast4: "0042" },
      }),
    ).toEqual({ kind: "match", last4: "0042" });
  });

  it("stays quiet when the selected account has no IBAN and no last-4", () => {
    expect(
      resolveBankImportFileAccountHint({
        fileIban: "DE00 0000 0000 0000 0000 01",
        selected: { iban: null, ibanLast4: null },
      }),
    ).toBeNull();
    expect(
      resolveBankImportFileAccountHint({
        fileIban: "DE00 0000 0000 0000 0000 01",
        selected: { iban: "  ", ibanLast4: "" },
      }),
    ).toBeNull();
  });

  it("flags a different Giro", () => {
    expect(
      resolveBankImportFileAccountHint({
        fileIban: "DE74123456780000000042",
        selected: { ibanLast4: "0044" },
      }),
    ).toEqual({ kind: "mismatch", last4: "0042" });
  });
});

describe("prioritizeBankImportAccountsByFileIban", () => {
  it("puts the matching last-4 first", () => {
    const ordered = prioritizeBankImportAccountsByFileIban(
      [
        {
          id: "a",
          name: "Andere",
          accountType: "bank_cash",
          isActive: true,
          ibanLast4: "0044",
        },
        {
          id: "b",
          name: "Giro 0042",
          accountType: "bank_cash",
          isActive: true,
          ibanLast4: "0042",
        },
      ],
      "DE74123456780000000042",
    );
    expect(ordered.map((a) => a.id)).toEqual(["b", "a"]);
  });
});

describe("buildBankImportAccountIdentityPatch", () => {
  it("fills empty IBAN and bank name from the file", () => {
    expect(
      buildBankImportAccountIdentityPatch(
        {
          iban: null,
          ibanLast4: null,
          institutionName: null,
          ownerLabel: null,
        },
        {
          iban: "DE74 1234 5678 0000 0000 42",
          institutionName: "Musterbank eG",
          accountName: "Max Beispiel",
        },
      ),
    ).toEqual({
      ibanLast4: "0042",
      institutionName: "Musterbank eG",
      ownerLabel: "Max Beispiel",
    });
  });

  it("does not write IBAN onto a Giro with a different last-4", () => {
    expect(
      buildBankImportAccountIdentityPatch(
        { iban: null, ibanLast4: "0044", institutionName: "Keep" },
        {
          iban: "DE74123456780000000042",
          institutionName: "VR Bank",
        },
      ),
    ).toBeNull();
  });
});

describe("resolveBankImportAccountId last-4 source", () => {
  it("reports last-4 as a file match source", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          {
            id: "giro",
            name: "NB Cash 0044",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0044",
          },
        ],
        rememberedId: null,
        fileIban: "DE89370400440532010044",
      }),
    ).toEqual({ id: "giro", source: "iban_last4" });
  });
});

describe("resolveBankImportAccountMatch create from file", () => {
  const starter = {
    id: "starter",
    name: "Giro (Start)",
    accountType: "bank_cash" as const,
    isActive: true,
    iban: null as string | null,
    ibanLast4: null as string | null,
  };

  it("does not dump an unmatched statement IBAN onto the sole starter", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [starter],
        rememberedId: "starter",
        fileIban: "DE74123456780000000042",
        fileAccountName: "Kontokorrent",
      }),
    ).toEqual({ id: null, source: "create_from_file" });
  });

  it("does not substring-match Giro onto Giro (Start) when the file has an IBAN", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [starter],
        rememberedId: "starter",
        fileIban: "DE74123456780000000042",
        fileAccountName: "Giro",
      }),
    ).toEqual({ id: null, source: "create_from_file" });
  });

  it("still adopts an exact-named empty Giro when the file IBAN is new", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          {
            id: "kontokorrent",
            name: "Kontokorrent",
            accountType: "bank_cash",
            isActive: true,
            iban: null,
            ibanLast4: null,
          },
        ],
        rememberedId: null,
        fileIban: "DE74123456780000000042",
        fileAccountName: "Kontokorrent",
      }),
    ).toEqual({ id: "kontokorrent", source: "name" });
  });

  it("creates when there is no cash account yet", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          {
            id: "depot",
            name: "Depot",
            accountType: "bank_portfolio",
            isActive: true,
          },
        ],
        rememberedId: null,
        fileIban: "DE74123456780000000042",
      }),
    ).toEqual({ id: null, source: "create_from_file" });
  });

  it("creates when the household has no accounts and the file has no IBAN", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [],
        rememberedId: null,
        fileAccountName: "Giro",
      }),
    ).toEqual({ id: null, source: "create_from_file" });
  });

  it("does not create a twin when two cash accounts share the file last-4", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          {
            id: "giro",
            name: "Giro",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
          {
            id: "spar",
            name: "Sparbuch",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
        ],
        rememberedId: null,
        fileIban: "DE74123456780000000042",
        fileAccountName: "Tagesgeld",
      }),
    ).toEqual({ id: null, source: null });
  });

  it("prefers the Giro over a remembered account on another last-4", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          {
            id: "giro",
            name: "VR Bank Giro · 6621",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "term",
            name: "Termineinlage",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "card",
            name: "Kreditkartenkonto",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "other",
            name: "VR Bank Cash · 0042",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
        ],
        rememberedId: "other",
        fileIban: "DE22123456789012346621",
        fileAccountName: "Kontokorrent",
      }),
    ).toEqual({ id: "giro", source: "iban_last4" });
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          {
            id: "giro",
            name: "VR Bank Giro · 6621",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "term",
            name: "Termineinlage",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
        ],
        rememberedId: "giro",
        fileIban: "DE22123456789012346621",
        fileAccountName: "Max Beispiel",
      }),
    ).toEqual({ id: null, source: null });
  });

  it("leaves the picker blank when two current accounts share the last-4", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [
          {
            id: "giro",
            name: "VR Bank Giro · 6621",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "extra",
            name: "Zweitkonto",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "6621",
          },
          {
            id: "other",
            name: "VR Bank Cash · 0042",
            accountType: "bank_cash",
            isActive: true,
            ibanLast4: "0042",
          },
        ],
        rememberedId: "other",
        fileIban: "DE22123456789012346621",
        fileAccountName: "Max Beispiel",
      }),
    ).toEqual({ id: null, source: null });
  });

  it("does not create from a multi-statement file", () => {
    expect(
      resolveBankImportAccountMatch({
        accounts: [starter],
        rememberedId: null,
        fileIban: "DE74123456780000000042",
        multiStatement: true,
      }),
    ).toEqual({ id: "starter", source: "sole" });
  });

  it("still matches an existing IBAN", () => {
    const match = resolveBankImportAccountMatch({
      accounts: [
        {
          ...starter,
          id: "giro",
          iban: "DE74123456780000000042",
        },
      ],
      fileIban: "DE74 1234 5678 0000 0000 42",
    });
    expect(match).toEqual({ id: "giro", source: "iban" });
    expect(bankImportAccountMatchIsCreateFromFile(match.source)).toBe(false);
  });
});

describe("buildBankImportCreateFromFileDraft", () => {
  it("fills Giro identity from CAMT fields", () => {
    expect(
      buildBankImportCreateFromFileDraft({
        fileIban: "DE74 1234 5678 0000 0000 42",
        fileAccountName: "Kontokorrent",
        institutionName: "Musterbank eG",
        currency: "eur",
        takenNames: ["Giro (Start)"],
      }),
    ).toEqual({
      name: "Kontokorrent · 0042",
      accountType: "bank_cash",
      nativeCurrency: "EUR",
      iban: "DE74123456780000000042",
      ibanLast4: "0042",
      institutionName: "Musterbank eG",
      ownerLabel: null,
    });
  });

  it("suffixes last-4 when the product name is taken", () => {
    const draft = buildBankImportCreateFromFileDraft({
      fileIban: "DE74123456780000000042",
      fileAccountName: "Giro",
      takenNames: ["Giro"],
    });
    expect(draft.name).toBe("Giro · 0042");
    expect(draft.ownerLabel).toBeNull();
    expect(
      bankImportCreateFromFileTitleNeedsLast4(draft.name, draft.ibanLast4),
    ).toBe(false);
    expect(bankImportCreateFromFileTitleNeedsLast4("Giro", "0042")).toBe(true);
  });

  it("joins institution and holder for the recap meta", () => {
    expect(
      formatBankImportCreateFromFileMeta({
        institutionName: "VR Bank",
        ownerLabel: "Max Beispiel",
      }),
    ).toBe("VR Bank · Max Beispiel");
  });
});

describe("matchBankImportAccountIdByIbanLast4 with the CAMT card signal (S2-8)", () => {
  // Synthetic VR-shaped IBANs; card (900-prefix) and Giro (0-prefix) share 5790.
  const VR_CARD = "DE21999600009000135790";
  const VR_GIRO = "DE38999600000000135790";
  const base = { isActive: true, iban: null };
  const giro = {
    ...base,
    id: "giro",
    name: "SYNTH Holder",
    accountType: "bank_cash",
    ibanLast4: "5790",
  };
  const card = {
    ...base,
    id: "card",
    name: "SYNTH Holder Visa",
    accountType: "credit_card",
    ibanLast4: "5790",
  };

  it("a holder-name card CAMT picks the card account, a Giro CAMT the Giro", () => {
    expect(
      matchBankImportAccountIdByIbanLast4(
        [giro, card],
        VR_CARD,
        "SYNTH Holder",
      ),
    ).toBe("card");
    expect(
      matchBankImportAccountIdByIbanLast4(
        [giro, card],
        VR_GIRO,
        "SYNTH Holder",
      ),
    ).toBe("giro");
  });

  it("never auto-picks the only tail hit when it is the other product", () => {
    expect(
      matchBankImportAccountIdByIbanLast4([card], VR_GIRO, "SYNTH Holder"),
    ).toBeNull();
    expect(
      matchBankImportAccountIdByIbanLast4(
        [{ ...giro, name: "Girokonto" }],
        VR_CARD,
        "SYNTH Holder",
      ),
    ).toBeNull();
    expect(
      resolveBankImportAccountMatch({
        accounts: [card],
        fileIban: VR_GIRO,
        fileAccountName: "SYNTH Holder",
      }).source,
    ).not.toBe("iban_last4");
  });

  it("an unknown-kind single hit still matches as before", () => {
    expect(
      matchBankImportAccountIdByIbanLast4([giro], VR_CARD, "SYNTH Holder"),
    ).toBe("giro");
    expect(
      matchBankImportAccountIdByIbanLast4(
        [{ ...giro, ibanLast4: "3000" }],
        "DE89370400440532013000",
        "SYNTH Holder",
      ),
    ).toBe("giro");
  });
});

const now = new Date(2026, 6, 16, 14, 32);

describe("resolveBankImportDefaultLabel (Westara account, not the file owner)", () => {
  const statementOwner = "Synthetic Owner VV";
  const account = { name: "Girokonto Gemeinsam", ownerLabel: "Pat" };

  it("defaults to the account name shown on /accounts, not the statement owner", () => {
    const label = resolveBankImportDefaultLabel({
      selectedAccountName: account.name,
    });
    expect(label).toBe("Girokonto Gemeinsam");
    expect(label).not.toBe(statementOwner);
  });

  it("follows the picker until the captain types; a typed label wins", () => {
    const a = resolveBankImportDefaultLabel({ selectedAccountName: "Giro A" });
    const b = resolveBankImportDefaultLabel({ selectedAccountName: "Giro B" });
    expect([a, b]).toEqual(["Giro A", "Giro B"]);
    expect(
      resolveBudgetImportRunLabel("  My June run ", {
        preferredDefault: b,
        now,
      }),
    ).toBe("My June run");
  });

  it("uses the new account name when creating from the file", () => {
    expect(
      resolveBankImportDefaultLabel({
        selectedAccountName: null,
        createFromFileName: "Neues Giro",
      }),
    ).toBe("Neues Giro");
  });

  it("is empty with no account, so the date/time stamp applies", () => {
    const def = resolveBankImportDefaultLabel({});
    expect(def).toBe("");
    expect(
      resolveBudgetImportRunLabel(def, { formatLocale: "en-US", now }),
    ).toBe(formatBudgetImportRunLabel(now, "en-US"));
  });
});

describe("resolveBankImportAccountMatch by the file's bank", () => {
  const cash = (id: string, name: string) => ({
    id,
    name,
    accountType: "bank_cash" as const,
    isActive: true,
  });
  const dkb = cash("dkb", "DKB Girokonto");
  const spk = cash("spk", "Sparkasse Girokonto");
  const match = (
    accounts: ReturnType<typeof cash>[],
    rememberedId: string | null = "spk",
  ) =>
    resolveBankImportAccountMatch({ accounts, rememberedId, fileBank: "dkb" });

  it("prefers the account named after the bank to the last one used", () => {
    expect(match([dkb, spk])).toEqual({ id: "dkb", source: "bank" });
  });

  it("asks when only another bank's account is left", () => {
    expect(match([spk])).toEqual({ id: null, source: null });
    expect(match([spk], null)).toEqual({ id: null, source: null });
  });

  it("keeps the last account when its name says no bank", () => {
    expect(match([cash("giro", "Girokonto"), spk], "giro")).toEqual({
      id: "giro",
      source: "remembered",
    });
  });

  it("does not choose between two accounts at the same bank", () => {
    expect(match([dkb, cash("dkb-2", "DKB Zweitkonto")], null).id).toBeNull();
  });
});
