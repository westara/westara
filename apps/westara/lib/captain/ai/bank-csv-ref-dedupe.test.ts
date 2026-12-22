import { beforeEach, describe, expect, it, vi } from "vitest";

import { parseCamt } from "@/lib/captain/ai/bank-camt-parsers-shared";
import { parseBankCsv } from "@/lib/captain/ai/bank-csv-parsers";
import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactRow,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import { persistBankCsvToBudget } from "@/lib/captain/ai/bank-csv-persist-shared";
import type { BankCsvTransactionRow } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  bankCsvImportHashAliases,
  bankCsvImportHashRefusalKeys,
  bankCsvImportKeyCandidates,
  bankCsvLegacyContentHash,
  bankCsvReplaceDeleteHashes,
  bankCsvReplaceKeepHashes,
  findStoredBankCsvImportHash,
  generateImportHash,
  isBankCsvLegacyContentHash,
  normalizeBankCsvImportRef,
  rewriteBankCsvRefKeyAccount,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  analyzeCsvRequestSchema,
  budgetTransactionBulkCreateSchema,
} from "@/lib/validations";

const { bulkCreateBudgetTransactionsClient } = vi.hoisted(() => ({
  bulkCreateBudgetTransactionsClient: vi.fn(),
}));

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  bulkCreateBudgetTransactionsClient,
}));

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TEXT = "ACME AI US Test Person";
const REF_A = "FAKESVCRREF00000001";
const REF_B = "FAKESVCRREF00000002";
const REF_C = "FAKESVCRREF00000003";

const impactOptions = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: true,
  accountId: ACCOUNT,
};

function camt052(entries: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08">
<BkToCstmrAcctRpt><Rpt>
<Acct><Id><IBAN>DE00000000000000000000</IBAN></Id>
<Ownr><Nm>Test Person</Nm></Ownr></Acct>
${entries}
</Rpt></BkToCstmrAcctRpt>
</Document>`;
}

function ntry(input: {
  ref?: string;
  ntryRef?: string;
  e2e?: string;
  date?: string;
  text?: string;
  amount?: string;
  credit?: boolean;
}): string {
  const date = input.date ?? "2026-11-30";
  const text = input.text ?? TEXT;
  const amount = input.amount ?? "4.61";
  const ind = input.credit ? "CRDT" : "DBIT";
  const servicer = input.ref ? `<AcctSvcrRef>${input.ref}</AcctSvcrRef>` : "";
  const ntryRef = input.ntryRef ? `<NtryRef>${input.ntryRef}</NtryRef>` : "";
  const e2e = input.e2e
    ? `<Refs><EndToEndId>${input.e2e}</EndToEndId></Refs>`
    : "";
  return `<Ntry>
<Amt Ccy="EUR">${amount}</Amt><CdtDbtInd>${ind}</CdtDbtInd>
<BookgDt><Dt>${date}</Dt></BookgDt>
${servicer}${ntryRef}
<NtryDtls><TxDtls>${e2e}<RmtInf><Ustrd>${text}</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>`;
}

function impactRows(
  parsed: ReturnType<typeof parseCamt>,
): BankCsvDupImpactRow[] {
  return parsed.transactions.map((tx) => ({
    date: tx.date,
    amount: tx.amount,
    description: tx.description,
    hashDescription: tx.hashDescription,
    ref: tx.ref,
    refSource: tx.refSource,
    occurrence: tx.occurrence,
    flow: tx.flow,
    category: "Groceries",
  }));
}

function saveRows(rows: BankCsvDupImpactRow[]): BankCsvTransactionRow[] {
  return rows.map((row, index) => ({
    id: `row-${index + 1}`,
    date: row.date,
    description: row.description,
    hashDescription: row.hashDescription,
    ref: row.ref,
    refSource: row.refSource,
    occurrence: row.occurrence,
    amount: row.amount,
    currency: "EUR",
    flow: row.flow,
    category: row.category,
    flags: [],
  }));
}

function threeRefFile(): string {
  return camt052([REF_A, REF_B, REF_C].map((ref) => ntry({ ref })).join(""));
}

describe("bank csv ref dedupe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bulkCreateBudgetTransactionsClient.mockResolvedValue({
      rows: [{ id: "a" }, { id: "b" }, { id: "c" }],
      created: 3,
      skipped: 0,
      failed: 0,
      replaced: 0,
      refreshed: 0,
      statement: null,
      starterRulesCreated: 0,
    });
  });

  it("imports three same-day lines when AcctSvcrRef differs", async () => {
    const parsed = parseCamt(threeRefFile());
    expect(parsed.format).toBe("camt052");
    expect(parsed.transactions).toHaveLength(3);
    expect(parsed.transactions.map((tx) => tx.ref)).toEqual([
      REF_A,
      REF_B,
      REF_C,
    ]);
    expect(parsed.transactions.every((tx) => tx.refSource === "servicer")).toBe(
      true,
    );

    const rows = impactRows(parsed);
    expect(markBankCsvImportRows(rows, [], impactOptions)).toEqual([
      "save",
      "save",
      "save",
    ]);
    expect(analyzeBankCsvDupImpact(rows, [], impactOptions)).toMatchObject({
      newCount: 3,
      dupCount: 0,
    });

    const saved = await persistBankCsvToBudget(
      saveRows(rows),
      { ...impactOptions, mergeMode: "add" },
      null,
      { importNote: "synthetic", accountId: ACCOUNT },
    );
    expect(saved.created).toBe(3);
    expect(saved.failed).toBe(0);
    const sent = bulkCreateBudgetTransactionsClient.mock.calls[0]?.[0] as {
      importHash: string;
      legacyImportHash: string | null;
    }[];
    expect(sent).toHaveLength(3);
    expect(new Set(sent.map((tx) => tx.importHash)).size).toBe(3);
    for (const tx of sent) {
      expect(tx.importHash.startsWith(`bankcsv:${ACCOUNT}:ref:`)).toBe(true);
      expect(isBankCsvLegacyContentHash(tx.legacyImportHash)).toBe(true);
    }
    expect(
      budgetTransactionBulkCreateSchema.safeParse({ transactions: sent })
        .success,
    ).toBe(true);
  });

  it("skips the same ref-keyed file on the second pass", () => {
    const rows = impactRows(parseCamt(threeRefFile()));
    const stored = rows.map((row) => ({
      date: row.date,
      accountId: ACCOUNT,
      amount: row.amount,
      flow: row.flow,
      importHash: bankCsvImportKeyCandidates({
        date: row.date,
        amount: row.amount,
        description: row.hashDescription || row.description,
        flow: row.flow,
        ref: row.ref,
        refSource: row.refSource,
        accountKeyScope: ACCOUNT,
      }).primary,
    }));
    expect(markBankCsvImportRows(rows, stored, impactOptions)).toEqual([
      "skip_duplicate",
      "skip_duplicate",
      "skip_duplicate",
    ]);
    expect(analyzeBankCsvDupImpact(rows, stored, impactOptions)).toMatchObject({
      newCount: 0,
      dupCount: 3,
    });
  });

  it("skips a repeated AcctSvcrRef inside one file", () => {
    const rows = impactRows(
      parseCamt(camt052([ntry({ ref: REF_A }), ntry({ ref: REF_A })].join(""))),
    );
    expect(rows).toHaveLength(2);
    expect(markBankCsvImportRows(rows, [], impactOptions)).toEqual([
      "save",
      "skip_duplicate",
    ]);
    expect(analyzeBankCsvDupImpact(rows, [], impactOptions)).toMatchObject({
      newCount: 1,
      dupCount: 1,
    });
  });

  it("claims one legacy content row and keeps it under replace", () => {
    const rows = impactRows(parseCamt(threeRefFile()));
    const first = rows[0];
    if (!first) throw new Error("missing row");
    const legacy = bankCsvLegacyContentHash({
      date: first.date,
      amount: first.amount,
      description: first.hashDescription || first.description,
      flow: first.flow,
    });
    const existing = [
      {
        date: first.date,
        importHash: legacy,
        accountId: ACCOUNT,
        amount: first.amount,
        flow: first.flow,
      },
    ];
    expect(markBankCsvImportRows(rows, existing, impactOptions)).toEqual([
      "skip_duplicate",
      "save",
      "save",
    ]);
    const impact = analyzeBankCsvDupImpact(rows, existing, impactOptions);
    expect(impact.newCount).toBe(2);
    expect(impact.dupCount).toBe(1);
    expect(impact.replaceRemoveCount).toBe(0);

    const otherAccount = analyzeBankCsvDupImpact(
      rows,
      [{ ...existing[0], accountId: OTHER }],
      impactOptions,
    );
    expect(otherAccount.newCount).toBe(3);
    expect(otherAccount.dupCount).toBe(0);
  });

  it("numbers identical no-ref lines and adds only a new occurrence later", () => {
    const csv = [
      "date,amount,description",
      "2026-11-30,-4.61,ACME AI US",
      "2026-11-30,-4.61,ACME AI US",
      "2026-11-30,-4.61,ACME AI US",
    ].join("\n");
    const parsed = parseBankCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.transactions.map((tx) => tx.occurrence)).toEqual([1, 2, 3]);
    expect(parsed.transactions.every((tx) => tx.ref == null)).toBe(true);
    const rows = impactRows(parsed);
    expect(analyzeBankCsvDupImpact(rows, [], impactOptions).newCount).toBe(3);

    const occ1 = rows[0];
    if (!occ1) throw new Error("missing row");
    expect(
      generateImportHash({
        date: occ1.date,
        amount: occ1.amount,
        description: occ1.hashDescription || occ1.description,
        flow: occ1.flow,
      }),
    ).toBe(
      bankCsvImportKeyCandidates({
        date: occ1.date,
        amount: occ1.amount,
        description: occ1.hashDescription || occ1.description,
        flow: occ1.flow,
        occurrence: 1,
        accountKeyScope: ACCOUNT,
      }).primary,
    );

    const stored = rows.map((row) => ({
      date: row.date,
      accountId: ACCOUNT,
      importHash: bankCsvImportKeyCandidates({
        date: row.date,
        amount: row.amount,
        description: row.hashDescription || row.description,
        flow: row.flow,
        occurrence: row.occurrence,
        accountKeyScope: ACCOUNT,
      }).primary,
    }));
    expect(analyzeBankCsvDupImpact(rows, stored, impactOptions).newCount).toBe(
      0,
    );

    const later = parseBankCsv([csv, "2026-11-30,-4.61,ACME AI US"].join("\n"));
    const laterRows = impactRows(later);
    expect(laterRows.map((row) => row.occurrence)).toEqual([1, 2, 3, 4]);
    expect(
      analyzeBankCsvDupImpact(laterRows, stored, impactOptions).newCount,
    ).toBe(1);
  });

  it("ignores NOTPROVIDED and keeps EndToEndId distinct across dates", () => {
    expect(normalizeBankCsvImportRef(" NOT PROVIDED ")).toBeNull();
    const blank = parseCamt(
      camt052(
        [
          ntry({ e2e: "NOTPROVIDED", date: "2026-11-01" }),
          ntry({ e2e: "NOTPROVIDED", date: "2026-11-02" }),
          ntry({ e2e: "NOTPROVIDED" }),
          ntry({ e2e: "NOTPROVIDED" }),
        ].join(""),
      ),
    );
    expect(blank.transactions.every((tx) => tx.ref == null)).toBe(true);
    const sameDay = blank.transactions.filter((tx) => tx.date === "2026-11-30");
    expect(sameDay.map((tx) => tx.occurrence)).toEqual([1, 2]);

    const e2e = "FAKEE2EREF000000001";
    const dated = parseCamt(
      camt052(
        [
          ntry({ e2e, date: "2026-11-01" }),
          ntry({ e2e, date: "2026-11-02" }),
        ].join(""),
      ),
    );
    expect(dated.transactions.map((tx) => tx.refSource)).toEqual([
      "e2e",
      "e2e",
    ]);
    const keys = dated.transactions.map(
      (tx) =>
        bankCsvImportKeyCandidates({
          date: tx.date,
          amount: tx.amount,
          description: tx.hashDescription || tx.description,
          flow: tx.flow,
          ref: tx.ref,
          refSource: tx.refSource,
          accountKeyScope: ACCOUNT,
        }).primary,
    );
    expect(new Set(keys).size).toBe(2);
    expect(keys[0]).toContain(":ref:e2e:2026-11-01:");
    expect(keys[1]).toContain(":ref:e2e:2026-11-02:");
    expect(
      analyzeBankCsvDupImpact(impactRows(dated), [], impactOptions),
    ).toMatchObject({
      newCount: 2,
      dupCount: 0,
    });
  });

  it("imports remittance that differs only after 100 characters when refs differ", () => {
    const stem = "A".repeat(100);
    const parsed = parseCamt(
      camt052(
        [
          ntry({ ref: REF_A, text: `${stem}TAIL-ONE` }),
          ntry({ ref: REF_B, text: `${stem}TAIL-TWO` }),
        ].join(""),
      ),
    );
    const rows = impactRows(parsed);
    const keys = rows.map((row) =>
      bankCsvImportKeyCandidates({
        date: row.date,
        amount: row.amount,
        description: row.hashDescription || row.description,
        flow: row.flow,
        ref: row.ref,
        refSource: row.refSource,
        accountKeyScope: ACCOUNT,
      }),
    );
    expect(keys[0]?.legacyClaim).toBe(keys[1]?.legacyClaim);
    expect(keys[0]?.primary).not.toBe(keys[1]?.primary);
    expect(analyzeBankCsvDupImpact(rows, [], impactOptions)).toMatchObject({
      newCount: 2,
      dupCount: 0,
    });
  });

  it("treats the same ref on two accounts as two imports", () => {
    const rows = impactRows(parseCamt(camt052(ntry({ ref: REF_A }))));
    const onA = bankCsvImportKeyCandidates({
      date: rows[0]?.date ?? "",
      amount: rows[0]?.amount ?? 0,
      description: rows[0]?.hashDescription || rows[0]?.description || "",
      flow: "expense",
      ref: REF_A,
      refSource: "servicer",
      accountKeyScope: ACCOUNT,
    }).primary;
    const onB = rewriteBankCsvRefKeyAccount(onA, ACCOUNT, OTHER);
    expect(onA).not.toBe(onB);
    expect(
      analyzeBankCsvDupImpact(
        rows,
        [{ date: "2026-11-30", importHash: onA, accountId: ACCOUNT }],
        { ...impactOptions, accountId: OTHER },
      ),
    ).toMatchObject({ newCount: 1, dupCount: 0 });
    expect(isBankCsvLegacyContentHash(onA)).toBe(false);
    expect(
      isBankCsvLegacyContentHash(
        `${bankCsvLegacyContentHash({
          date: "2026-11-30",
          amount: 4.61,
          description: TEXT,
          flow: "expense",
        })}#2`,
      ),
    ).toBe(false);
  });

  it("keeps ref fields through the analyze schema", () => {
    const parsed = analyzeCsvRequestSchema.parse({
      year: 2026,
      month: 11,
      format: "camt052",
      transactions: [
        {
          id: "row-1",
          date: "2026-11-30",
          description: TEXT,
          ref: REF_A,
          refSource: "servicer",
          amount: 4.61,
          flow: "expense",
        },
      ],
    });
    expect(parsed.transactions[0]).toMatchObject({
      ref: REF_A,
      refSource: "servicer",
    });
  });

  it("prefers the entry AcctSvcrRef over a nested one", () => {
    const xml = camt052(
      `<Ntry>
<Amt Ccy="EUR">4.61</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-11-30</Dt></BookgDt>
<AcctSvcrRef>${REF_A}</AcctSvcrRef>
<NtryDtls><TxDtls>
<Refs><AcctSvcrRef>${REF_B}</AcctSvcrRef></Refs>
<RmtInf><Ustrd>${TEXT}</Ustrd></RmtInf>
</TxDtls></NtryDtls>
</Ntry>`,
    );
    expect(parseCamt(xml).transactions[0]?.ref).toBe(REF_A);
  });

  it("imports NtryRef 1..N from a later statement instead of skipping them", () => {
    const first = impactRows(
      parseCamt(
        camt052(
          [1, 2, 3]
            .map((n) =>
              ntry({
                ntryRef: String(n),
                date: "2026-11-01",
                text: `ACME line ${n}`,
              }),
            )
            .join(""),
        ),
      ),
    );
    expect(first).toHaveLength(3);
    expect(first.every((row) => row.refSource === "ntry")).toBe(true);
    expect(markBankCsvImportRows(first, [], impactOptions)).toEqual([
      "save",
      "save",
      "save",
    ]);
    const stored = first.map((row) => ({
      date: row.date,
      accountId: ACCOUNT,
      amount: row.amount,
      flow: row.flow,
      importHash: bankCsvImportKeyCandidates({
        date: row.date,
        amount: row.amount,
        description: row.hashDescription || row.description,
        flow: row.flow,
        ref: row.ref,
        refSource: row.refSource,
        accountKeyScope: ACCOUNT,
      }).primary,
    }));
    for (const row of stored) {
      expect(row.importHash).toContain(":ref:ntry:2026-11-01:");
    }
    const second = impactRows(
      parseCamt(
        camt052(
          [1, 2, 3]
            .map((n) =>
              ntry({
                ntryRef: String(n),
                date: "2026-11-02",
                text: `ACME line ${n}`,
              }),
            )
            .join(""),
        ),
      ),
    );
    expect(markBankCsvImportRows(second, stored, impactOptions)).toEqual([
      "save",
      "save",
      "save",
    ]);
  });

  it("imports a reversal pair that shares one AcctSvcrRef", () => {
    const rows = impactRows(
      parseCamt(
        camt052(
          [
            ntry({ ref: REF_A, amount: "10.00" }),
            ntry({ ref: REF_A, amount: "10.00", credit: true }),
          ].join(""),
        ),
      ),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.flow).toBe("expense");
    expect(rows[1]?.flow).toBe("income");
    expect(markBankCsvImportRows(rows, [], impactOptions)).toEqual([
      "save",
      "save",
    ]);
    const keys = rows.map(
      (row) =>
        bankCsvImportKeyCandidates({
          date: row.date,
          amount: row.amount,
          description: row.hashDescription || row.description,
          flow: row.flow,
          ref: row.ref,
          refSource: row.refSource,
          accountKeyScope: ACCOUNT,
        }).primary,
    );
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[0]).toContain(":ref:servicer:FAKESVCRREF00000001:-10");
    expect(keys[1]).toContain(":ref:servicer:FAKESVCRREF00000001:10");
    const stored = rows.map((row, index) => ({
      date: row.date,
      accountId: ACCOUNT,
      amount: row.amount,
      flow: row.flow,
      importHash: keys[index] ?? "",
    }));
    expect(markBankCsvImportRows(rows, stored, impactOptions)).toEqual([
      "skip_duplicate",
      "skip_duplicate",
    ]);
  });

  it("does not collapse same-day NONREF lines", () => {
    const parsed = parseCamt(
      camt052(
        [
          ntry({ e2e: "NONREF", amount: "4.61", text: "ACME one" }),
          ntry({ e2e: "NONREF", amount: "7.20", text: "ACME two" }),
        ].join(""),
      ),
    );
    expect(parsed.transactions.every((tx) => !tx.ref)).toBe(true);
    const rows = impactRows(parsed);
    expect(markBankCsvImportRows(rows, [], impactOptions)).toEqual([
      "save",
      "save",
    ]);
    const keys = new Set(
      rows.map(
        (row) =>
          bankCsvImportKeyCandidates({
            date: row.date,
            amount: row.amount,
            description: row.hashDescription || row.description,
            flow: row.flow,
            ref: row.ref,
            refSource: row.refSource,
            occurrence: row.occurrence,
            accountKeyScope: ACCOUNT,
          }).primary,
      ),
    );
    expect(keys.size).toBe(2);
    for (const key of keys) {
      expect(key.includes(":ref:") || key.includes("NONREF")).toBe(false);
    }
  });

  it("imports same-day EndToEndId lines when amounts differ", () => {
    const e2e = "FAKEE2E00000000001";
    const rows = impactRows(
      parseCamt(
        camt052(
          [ntry({ e2e, amount: "4.61" }), ntry({ e2e, amount: "9.99" })].join(
            "",
          ),
        ),
      ),
    );
    expect(
      rows.every((row) => row.ref === e2e && row.refSource === "e2e"),
    ).toBe(true);
    expect(markBankCsvImportRows(rows, [], impactOptions)).toEqual([
      "save",
      "save",
    ]);
    const keys = rows.map(
      (row) =>
        bankCsvImportKeyCandidates({
          date: row.date,
          amount: row.amount,
          description: row.hashDescription || row.description,
          flow: row.flow,
          ref: row.ref,
          refSource: row.refSource,
          accountKeyScope: ACCOUNT,
        }).primary,
    );
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[0]).toContain(":ref:e2e:2026-11-30:FAKEE2E00000000001:-4.61");
    expect(keys[1]).toContain(":ref:e2e:2026-11-30:FAKEE2E00000000001:-9.99");
  });
});

describe("ref keys without accountKeyScope (preview hole)", () => {
  const line = {
    date: "2026-08-18",
    amount: 4.38,
    description: "ACME AI US credits",
    flow: "expense" as const,
  };

  it("gives two distinct refs two distinct hashes before an account is chosen", () => {
    const a = bankCsvImportKeyCandidates({
      ...line,
      ref: "REF0001",
      refSource: "servicer",
    });
    const b = bankCsvImportKeyCandidates({
      ...line,
      ref: "REF0002",
      refSource: "servicer",
    });
    expect(a.primary).not.toBe(b.primary);
    expect(a.legacyClaim).toBeNull();
    expect(b.legacyClaim).toBeNull();
    // Servicer keys name their kind; the old plain form stays a lookup alias.
    expect(a.primary).toContain("ref:servicer:REF0001");
    expect(b.primary).toContain("ref:servicer:REF0002");
    expect(bankCsvImportHashAliases(a.primary)).toEqual([
      "bankcsv:ref:REF0001:-4.38",
    ]);
    expect(bankCsvImportHashAliases(b.primary)).toEqual([
      "bankcsv:ref:REF0002:-4.38",
    ]);
  });

  it("does not use import-run label or payee in the ref key", () => {
    const a = generateImportHash({
      ...line,
      ref: "REF0001",
      refSource: "servicer",
      accountKeyScope: ACCOUNT,
      description: "one payee text",
    });
    const b = generateImportHash({
      ...line,
      ref: "REF0001",
      refSource: "servicer",
      accountKeyScope: ACCOUNT,
      description: "completely different payee",
    });
    expect(a).toBe(b);
  });

  it("still claims a legacy content hash only once an account is known", () => {
    const withAccount = bankCsvImportKeyCandidates({
      ...line,
      ref: "REF0001",
      refSource: "servicer",
      accountKeyScope: ACCOUNT,
    });
    const without = bankCsvImportKeyCandidates({
      ...line,
      ref: "REF0001",
      refSource: "servicer",
    });
    expect(withAccount.legacyClaim).toBe(bankCsvLegacyContentHash(line));
    expect(without.legacyClaim).toBeNull();
    expect(withAccount.primary).not.toBe(without.primary);
    expect(withAccount.primary).toContain(`${ACCOUNT}:`);
  });
});

describe("markBankCsvImportRows without accountId", () => {
  it("preview without account keeps both refs", () => {
    const rows: BankCsvDupImpactRow[] = [
      {
        date: "2026-08-18",
        amount: 4.38,
        description: "ACME AI US credits",
        flow: "expense",
        category: "Software",
        ref: "REF0001",
        refSource: "servicer",
      },
      {
        date: "2026-08-18",
        amount: 4.38,
        description: "ACME AI US credits",
        flow: "expense",
        category: "Software",
        ref: "REF0002",
        refSource: "servicer",
      },
    ];
    const marks = markBankCsvImportRows(rows, [], {
      includeExpenses: true,
      includeIncome: true,
      excludeAccountTransfers: false,
    });
    expect(marks).toEqual(["save", "save"]);
  });
});

describe("decision a: dual lookup for CAMT servicer refs", () => {
  const line: BankCsvDupImpactRow = {
    date: "2023-08-18",
    amount: 4.38,
    description: "SYNTH-001",
    flow: "expense",
    category: "Fees",
    ref: "REF000123",
    refSource: "servicer",
  };
  const newForm = generateImportHash({ ...line, accountKeyScope: ACCOUNT });
  const oldForm = `bankcsv:${ACCOUNT}:ref:REF000123:-4.38`;

  function storedRow(importHash: string) {
    return {
      date: line.date,
      amount: line.amount,
      flow: line.flow,
      accountId: ACCOUNT,
      cleared: false,
      importHash,
    };
  }

  it("servicer key names its kind and keeps the old plain form as alias", () => {
    expect(newForm).toBe(`bankcsv:${ACCOUNT}:ref:servicer:REF000123:-4.38`);
    expect(bankCsvImportHashAliases(newForm)).toEqual([oldForm]);
    expect(findStoredBankCsvImportHash(newForm, new Set([oldForm]))).toBe(
      oldForm,
    );
    expect(findStoredBankCsvImportHash(newForm, new Set([newForm]))).toBe(
      newForm,
    );
  });

  it("pin: only servicer hashes get an alias (CSV, e2e, ntry, Holen do not)", () => {
    expect(bankCsvImportHashAliases(oldForm)).toEqual([]);
    for (const refSource of ["e2e", "ntry"] as const) {
      expect(
        bankCsvImportHashAliases(
          generateImportHash({ ...line, refSource, accountKeyScope: ACCOUNT }),
        ),
      ).toEqual([]);
    }
    expect(
      bankCsvImportHashAliases("bankais:content:2023-08-18|-4.38|synth"),
    ).toEqual([]);
  });

  it("old-form stored row + same servicer ref incoming → hash duplicate, not soft", () => {
    expect(
      markBankCsvImportRows([line], [storedRow(oldForm)], impactOptions),
    ).toEqual(["skip_duplicate"]);
    expect(
      analyzeBankCsvDupImpact([line], [storedRow(oldForm)], impactOptions),
    ).toMatchObject({ newCount: 0, dupCount: 1, softSkipCount: 0 });
  });

  it("pin: new-form stored row + same servicer ref incoming → hash duplicate", () => {
    expect(
      markBankCsvImportRows([line], [storedRow(newForm)], impactOptions),
    ).toEqual(["skip_duplicate"]);
  });

  it("claimed old-form row is not also a soft slot for a second servicer line", () => {
    const second: BankCsvDupImpactRow = { ...line, ref: "REF000124" };
    expect(
      markBankCsvImportRows(
        [line, second],
        [storedRow(oldForm)],
        impactOptions,
      ),
    ).toEqual(["skip_duplicate", "save"]);
  });

  it("Replace keeps the old-form row (not counted for removal)", () => {
    const impact = analyzeBankCsvDupImpact([line], [storedRow(oldForm)], {
      ...impactOptions,
      mergeMode: "replace",
    });
    expect(impact.replaceRemoveCount).toBe(0);
  });
});

describe("R1: refusal keys and the Replace delete set", () => {
  const servicer = `bankcsv:${ACCOUNT}:ref:servicer:REF000123:-4.38`;
  const plain = `bankcsv:${ACCOUNT}:ref:REF000123:-4.38`;

  it("S2-2 red-before: refusal keys look up both directions", () => {
    expect(bankCsvImportHashRefusalKeys(servicer)).toEqual([servicer, plain]);
    expect(bankCsvImportHashRefusalKeys(plain)).toEqual([plain, servicer]);
    expect(bankCsvImportHashRefusalKeys("bankcsv:ref:REF000123:-4.38")).toEqual(
      ["bankcsv:ref:REF000123:-4.38", "bankcsv:ref:servicer:REF000123:-4.38"],
    );
  });

  it("pin: e2e, ntry, legacy content, Holen keys have no twin; dedupe stays one-way", () => {
    for (const hash of [
      `bankcsv:${ACCOUNT}:ref:e2e:2023-08-18:E2E1:-4.38`,
      `bankcsv:${ACCOUNT}:ref:ntry:2023-08-18:N1:-4.38`,
      "bankcsv:2023-08-18|-4.38|synth-001 ref:x",
      "bankais:content:2023-08-18|-4.38|synth",
    ]) {
      expect(bankCsvImportHashRefusalKeys(hash)).toEqual([hash]);
    }
    expect(bankCsvImportHashAliases(plain)).toEqual([]);
    expect(findStoredBankCsvImportHash(plain, new Set([servicer]))).toBeNull();
  });

  it("S1-1: delete set = bankcsv rows on the import account, in the file months, not kept (aliases kept)", () => {
    const keep = bankCsvReplaceKeepHashes([servicer]);
    expect([...keep]).toEqual([servicer, plain]);
    const doomed = bankCsvReplaceDeleteHashes({
      existing: [
        { date: "2023-08-18", accountId: ACCOUNT, importHash: plain },
        { date: "2023-08-19", accountId: ACCOUNT, importHash: "bankcsv:x1" },
        { date: "2023-08-19", accountId: OTHER, importHash: "bankcsv:x2" },
        { date: "2023-07-19", accountId: ACCOUNT, importHash: "bankcsv:x3" },
        { date: "2023-08-19", accountId: ACCOUNT, importHash: "bankais:x4" },
        { date: "2023-08-19", accountId: ACCOUNT, importHash: null },
        {
          date: "2023-08-19",
          accountId: ACCOUNT,
          importHash: "bankcsv:x5",
          splitRole: "leg",
        },
      ],
      keepImportHashes: keep,
      monthKeys: new Set(["2023-08"]),
      accountIds: new Set([ACCOUNT]),
    });
    expect([...doomed]).toEqual(["bankcsv:x1"]);
    expect(
      bankCsvReplaceDeleteHashes({
        existing: [
          { date: "2023-08-19", accountId: ACCOUNT, importHash: "bankcsv:x1" },
        ],
        keepImportHashes: new Set(),
        monthKeys: new Set(["2023-08"]),
      }).size,
    ).toBe(0);
  });
});
