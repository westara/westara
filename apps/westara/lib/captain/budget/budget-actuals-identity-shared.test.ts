import { describe, expect, it } from "vitest";

import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactExisting,
  type BankCsvDupImpactRow,
  collectBankCsvClaimedExistingHashes,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import {
  assignBankCsvFileOccurrences,
  bankCsvImportKeyCandidates,
  classifyImportHashSlotOrigin,
  isBankCsvLegacyContentHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  budgetActualsAisIdentityImportShouldSkip,
  budgetActualsAisRemintShouldSkip,
  budgetActualsBookingPayeeText,
  budgetActualsIsSoftIdentityTwin,
  budgetActualsRowCountsAsSoftIdentitySlot,
  budgetActualsShouldSkipFileAgainstAis,
  budgetActualsSoftIdentityKey,
  budgetActualsSoftIdentityShouldSkip,
  budgetActualsSoftSlotsConsumed,
  payeeBookingIdentifiers,
  payeeBookingIdentifiersConflict,
  payeeHasTokenOverlap,
  tallyBudgetActualsSoftIdentitySlots,
} from "@/lib/captain/budget/budget-actuals-identity-shared";

describe("budgetActualsSoftIdentityKey", () => {
  it("ignores payee and signs by flow", () => {
    expect(
      budgetActualsSoftIdentityKey({
        accountId: "acc-1",
        date: "2026-08-11",
        amount: 1250.55,
        flow: "income",
      }),
    ).toBe("acc-1|2026-08-11|1250.55");
    expect(
      budgetActualsIsSoftIdentityTwin(
        {
          accountId: "acc-1",
          date: "2026-08-11",
          amount: 1250.55,
          flow: "income",
        },
        {
          accountId: "acc-1",
          date: "2026-08-11",
          amount: 1250.55,
          flow: "income",
        },
      ),
    ).toBe(true);
    expect(
      budgetActualsSoftIdentityKey({
        accountId: null,
        date: "2026-08-11",
        amount: 10,
        flow: "expense",
      }),
    ).toBeNull();
    expect(
      budgetActualsSoftIdentityKey({
        accountId: "acc-1",
        date: "11.08.2026",
        amount: 10,
        flow: "expense",
      }),
    ).toBe("acc-1|2026-08-11|-10.00");
  });
});

describe("payeeBookingIdentifiersConflict", () => {
  it("does not throw when envelope fail-soft hides payee", () => {
    expect(budgetActualsBookingPayeeText({ payee: null })).toBe("");
    expect(payeeBookingIdentifiersConflict(null, "REWE")).toBe(false);
    expect(payeeBookingIdentifiersConflict(undefined, null)).toBe(false);
  });

  it("treats different Umsatz vom days as different card charges", () => {
    expect(
      payeeBookingIdentifiersConflict(
        "GROK XAI Umsatz vom 15.08.2026 Visa Hauptkarte",
        "GROK XAI Umsatz vom 14.08.2026 Visa Hauptkarte",
      ),
    ).toBe(true);
    expect(
      payeeBookingIdentifiersConflict(
        "GROK XAI Umsatz vom 15.08.2026 Visa Hauptkarte",
        "GROK XAI Umsatz vom 15.08.2026 Visa Hauptkarte",
      ),
    ).toBe(false);
  });

  it("treats different card REF numbers as different bookings", () => {
    expect(
      payeeBookingIdentifiers(
        "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
      ).ref,
    ).toBe("100200");
    expect(
      payeeBookingIdentifiers(
        "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518/250101",
      ).ref,
    ).toBe("435518");
    expect(
      payeeBookingIdentifiersConflict(
        "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
        "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518/250101",
      ),
    ).toBe(true);
  });

  it("does not conflict when REF matches after joining spaced groups", () => {
    expect(
      payeeBookingIdentifiersConflict(
        "CTL/NPIN 37040044/0532013000/1/1230 REF 435518/250101",
        "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518/250101",
      ),
    ).toBe(false);
  });

  it("stops joining REF groups once six digits are reached", () => {
    expect(
      payeeBookingIdentifiers(
        "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518 250101",
      ).ref,
    ).toBe("435518");
    expect(
      payeeBookingIdentifiersConflict(
        "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518 250101",
        "CTL/NPIN 37040044/0532013000/1/1230 REF 435518/250101",
      ),
    ).toBe(false);
  });

  it("does not conflict when only one side has a REF", () => {
    expect(
      payeeBookingIdentifiersConflict(
        "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
        "CTL/NPIN 37040044/0532013000/1/1230",
      ),
    ).toBe(false);
  });

  it("treats different EREF values as different bookings", () => {
    expect(
      payeeBookingIdentifiersConflict(
        "FINANZAMT EREF: 00123456705",
        "FINANZAMT EREF: 00123456706",
      ),
    ).toBe(true);
    expect(
      payeeBookingIdentifiersConflict(
        "FINANZAMT EREF: 00123456705",
        "FINANZAMT EREF: 00123456705",
      ),
    ).toBe(false);
  });
});

describe("payeeHasTokenOverlap", () => {
  it("links a renamed Finanzamt refund to the bank text", () => {
    expect(
      payeeHasTokenOverlap(
        "FINANZAMT MUSTER-STADT ERSTATT",
        "ERSTATT.00123456705 EST-VERANL. 24",
      ),
    ).toBe(true);
    expect(payeeHasTokenOverlap("Netflix", "Spotify")).toBe(false);
  });

  it("ignores SEPA / LASTSCHRIFT / GmbH / years / long refs", () => {
    expect(
      payeeHasTokenOverlap(
        "SEPA LASTSCHRIFT NETFLIX GMBH 2026",
        "SEPA LASTSCHRIFT DISNEY GMBH 2026",
      ),
    ).toBe(false);
    expect(
      payeeHasTokenOverlap(
        "SEPA LASTSCHRIFT NETFLIX 00123456705",
        "SEPA LASTSCHRIFT NETFLIX DE",
      ),
    ).toBe(true);
  });

  it("links Girocard slips of the same merchant after heal", () => {
    expect(
      payeeHasTokenOverlap(
        "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
        "REWE Markt GmbH",
      ),
    ).toBe(true);
  });
});

describe("budgetActualsShouldSkipFileAgainstAis", () => {
  it("consumes one AIS slot per incoming file line", () => {
    expect(
      budgetActualsShouldSkipFileAgainstAis({
        existingAisCount: 1,
        matchedInBatch: 0,
      }),
    ).toBe(true);
    expect(
      budgetActualsShouldSkipFileAgainstAis({
        existingAisCount: 1,
        matchedInBatch: 1,
      }),
    ).toBe(false);
    expect(
      budgetActualsShouldSkipFileAgainstAis({
        existingAisCount: 2,
        matchedInBatch: 1,
      }),
    ).toBe(true);
  });

  it("does not skip when no AIS twin exists", () => {
    expect(
      budgetActualsShouldSkipFileAgainstAis({
        existingAisCount: 0,
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });
});

describe("budgetActualsSoftIdentityShouldSkip", () => {
  it("skips a rename when exactly one twin exists", () => {
    expect(
      budgetActualsSoftIdentityShouldSkip({
        existingCount: 1,
        incomingPayee: "ERSTATT.00123456705 EST-VERANL. 24",
        existingPayee: "FINANZAMT MUSTER-STADT ERSTATT",
      }),
    ).toBe(true);
  });

  it("keeps a second same-day booking with a different name", () => {
    expect(
      budgetActualsSoftIdentityShouldSkip({
        existingCount: 1,
        incomingPayee: "Cafe Mueller",
        existingPayee: "Starbucks",
      }),
    ).toBe(false);
    expect(
      budgetActualsSoftIdentityShouldSkip({
        existingCount: 2,
        incomingPayee: "ERSTATT.00123456705 EST-VERANL. 24",
        existingPayee: "FINANZAMT MUSTER-STADT ERSTATT",
      }),
    ).toBe(false);
  });

  it("does not skip Netflix vs Disney+ that only share bank chrome", () => {
    expect(
      budgetActualsSoftIdentityShouldSkip({
        existingCount: 1,
        incomingPayee: "SEPA LASTSCHRIFT DISNEY+",
        existingPayee: "SEPA LASTSCHRIFT NETFLIX",
      }),
    ).toBe(false);
  });
});

describe("budgetActualsAisRemintShouldSkip", () => {
  const finanzamt =
    "FINANZAMT MUSTER-STADT ERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705 EST-";
  const stored = {
    importHash: "bankais:finapi:PA:3000007:1800001003",
    payee: finanzamt,
  };

  it("matches remint using frozen bankPayee after Autopilot renamed the title", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000013:1800001014",
        incomingPayee: finanzamt,
        existing: [
          {
            importHash: "bankais:finapi:PA:3000007:1800001003",
            payee: "Tax refund",
            bankPayee: finanzamt,
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(true);
  });

  it("skips a reconnect remint (new PA + new vendor tx id)", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000013:1800001014",
        incomingPayee: `FINANZAMT MUSTER-STADT\nERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705 EST-`,
        existing: [stored],
        matchedInBatch: 0,
      }),
    ).toBe(true);
  });

  it("keeps a second coffee on the same remote", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000007:1800001004",
        incomingPayee: finanzamt,
        existing: [stored],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("matches a glued account-number remint (no word boundary)", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000013:1800001012",
        incomingPayee:
          "Musterbank GESCH.ANTEILKTO. 0000000042Beispiel Max Dividende 2025",
        existing: [
          {
            importHash: "bankais:finapi:PA:3000007:1800001002",
            payee:
              "GESCH.ANTEILKTO. 0000000042Beispiel Max Dividende 2025 · Musterbank",
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(true);
  });

  it("matches a counterpart-prefixed remint via EREF / WKN", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000014:1800001011",
        incomingPayee:
          "Bundesagentur für Arbeit - Familienkasse KG123456FK000001 0726 100000000001 EREF: 100000000001",
        existing: [
          {
            importHash: "bankais:finapi:PA:3000008:1800001007",
            payee:
              "KG123456FK000001 0726 100000000001/3000000000001 EREF: 100000000001",
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(true);
  });

  it("skips last-4 leftover of the same booking against a new PA", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000007:1800001004",
        incomingPayee: finanzamt,
        existing: [
          { importHash: "bankais:finapi:0042:1800001003", payee: finanzamt },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(true);
  });

  it("does not remint-skip two card slips with different REF numbers", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000013:1800001014",
        incomingPayee: "CTL/NPIN 37040044/0532013000/1/1230 REF 43 5518/250101",
        existing: [
          {
            importHash: "bankais:finapi:PA:3000007:1800001003",
            payee: "TL/ 37040044/0532013000/1/1230 REF 100200 /250101",
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("does not remint-skip last-4 vs PA with different merchants", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000007:50",
        incomingPayee: "Netflix",
        existing: [
          { importHash: "bankais:finapi:0042:1800001003", payee: "Spotify" },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("does not collapse Giro vs savings that share a vendor tx id", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:222:50",
        incomingPayee: "Netflix",
        existing: [
          { importHash: "bankais:finapi:PA:111:50", payee: "Netflix" },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("consumes one remint slot per existing extra", () => {
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000013:1800001014",
        incomingPayee: finanzamt,
        existing: [
          stored,
          {
            importHash: "bankais:finapi:PA:3000009:1800001008",
            payee: finanzamt,
          },
        ],
        matchedInBatch: 1,
      }),
    ).toBe(true);
    expect(
      budgetActualsAisRemintShouldSkip({
        incomingHash: "bankais:finapi:PA:3000013:1800001014",
        incomingPayee: finanzamt,
        existing: [stored],
        matchedInBatch: 1,
      }),
    ).toBe(false);
  });
});

describe("budgetActualsAisIdentityImportShouldSkip", () => {
  const accountId = "acc-giro";
  const finapi = {
    importHash: "bankais:finapi:PA:3000007:1800001003",
    payee: "Golfclub Neustadt",
    accountId,
  };

  it("skips a banksapi reload of the same booking", () => {
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-bank",
        incomingPayee: "Payone GmbH",
        matchPayee: "Golfclub Neustadt\nPayone GmbH",
        incomingAccountId: accountId,
        existing: [finapi],
        matchedInBatch: 0,
      }),
    ).toBe(true);
  });

  it("skips when the new provider only sent a card prefix", () => {
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-bank",
        incomingPayee: "VISA Debitkartenumsatz",
        matchPayee: "VISA Debitkartenumsatz",
        incomingAccountId: accountId,
        existing: [finapi],
        matchedInBatch: 0,
      }),
    ).toBe(true);
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-bank",
        incomingPayee: "Kartenzahlung",
        matchPayee: "Kartenzahlung",
        incomingAccountId: accountId,
        existing: [finapi],
        matchedInBatch: 0,
      }),
    ).toBe(true);
  });

  it("skips only one incoming row when one other-provider row is stored", () => {
    const input = {
      incomingHash: "bankais:banksapi:PA:0000BEEF:tx-bank",
      incomingPayee: "Kartenzahlung",
      matchPayee: "Kartenzahlung",
      incomingAccountId: accountId,
      existing: [finapi],
    };
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        ...input,
        matchedInBatch: 0,
      }),
    ).toBe(true);
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        ...input,
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-bank-2",
        matchedInBatch: 1,
      }),
    ).toBe(false);
  });

  it("does not skip a different counterparty", () => {
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-baker",
        incomingPayee: "Baeckerei Mueller",
        matchPayee: "Baeckerei Mueller",
        incomingAccountId: accountId,
        existing: [finapi],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("does not collapse two cafes that only share the word cafe", () => {
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-two",
        incomingPayee: "Cafe Two",
        matchPayee: "Cafe Two",
        incomingAccountId: accountId,
        existing: [
          {
            importHash: "bankais:finapi:PA:3000007:tx-one",
            payee: "Cafe One",
            accountId,
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("keeps same-provider remint and does not skip a second coffee on the same remote", () => {
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:finapi:PA:3000013:1800001014",
        incomingPayee:
          "FINANZAMT MUSTER-STADT\nERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705 EST-",
        matchPayee:
          "FINANZAMT MUSTER-STADT\nERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705 EST-",
        incomingAccountId: accountId,
        existing: [
          {
            importHash: "bankais:finapi:PA:3000007:1800001003",
            payee:
              "FINANZAMT MUSTER-STADT ERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705 EST-",
            accountId,
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(true);
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:finapi:PA:3000007:1800001005",
        incomingPayee: "Netflix",
        matchPayee: "Netflix",
        incomingAccountId: accountId,
        existing: [
          {
            importHash: "bankais:finapi:PA:3000007:1800001003",
            payee: "Netflix",
            accountId,
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("does not skip a different account, a depot hash, or a bank CSV hash", () => {
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-bank",
        incomingPayee: "Golfclub Neustadt",
        matchPayee: "Golfclub Neustadt",
        incomingAccountId: "acc-savings",
        existing: [finapi],
        matchedInBatch: 0,
      }),
    ).toBe(false);
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:sec:acc:prod:pos:tx-1",
        incomingPayee: "Golfclub Neustadt",
        matchPayee: "Golfclub Neustadt",
        incomingAccountId: accountId,
        existing: [finapi],
        matchedInBatch: 0,
      }),
    ).toBe(false);
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankcsv:golfclub",
        incomingPayee: "Golfclub Neustadt",
        matchPayee: "Golfclub Neustadt",
        incomingAccountId: accountId,
        existing: [finapi],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });

  it("does not skip two card slips with different retrieval refs", () => {
    expect(
      budgetActualsAisIdentityImportShouldSkip({
        incomingHash: "bankais:banksapi:PA:0000BEEF:tx-b",
        incomingPayee: "Kartenzahlung REF 435518",
        matchPayee: "Kartenzahlung REF 435518",
        incomingAccountId: accountId,
        existing: [
          {
            importHash: "bankais:finapi:PA:3000007:tx-a",
            payee: "Kartenzahlung REF 100200",
            accountId,
          },
        ],
        matchedInBatch: 0,
      }),
    ).toBe(false);
  });
});

describe("budgetActualsRowCountsAsSoftIdentitySlot", () => {
  it("counts a visible AIS row and a visible manual keep", () => {
    expect(
      budgetActualsRowCountsAsSoftIdentitySlot({
        importHash: "bankais:finapi:tx-1",
        cleared: false,
      }),
    ).toBe(true);
    expect(
      budgetActualsRowCountsAsSoftIdentitySlot({
        importHash: null,
        cleared: false,
      }),
    ).toBe(true);
  });

  it("does not count a cleared hashed twin or a split leg", () => {
    expect(
      budgetActualsRowCountsAsSoftIdentitySlot({
        importHash: "bankais:finapi:tx-hidden",
        cleared: true,
      }),
    ).toBe(false);
    expect(
      budgetActualsRowCountsAsSoftIdentitySlot({
        importHash: null,
        splitRole: "leg",
        cleared: false,
      }),
    ).toBe(false);
  });

  it("counts a split identity even when the inbox hides it", () => {
    expect(
      budgetActualsRowCountsAsSoftIdentitySlot({
        importHash: "bankais:finapi:tx-ident",
        splitRole: "identity",
        cleared: true,
      }),
    ).toBe(true);
  });

  it("does not count a hash already claimed in this batch", () => {
    expect(
      budgetActualsRowCountsAsSoftIdentitySlot(
        { importHash: "bankcsv:claimed", cleared: false },
        new Set(["bankcsv:claimed"]),
      ),
    ).toBe(false);
  });

  it("marks open banking only from a counted AIS slot", () => {
    const slots = tallyBudgetActualsSoftIdentitySlots([
      {
        accountId: "giro-synth",
        date: "2026-12-02",
        amount: 9.5,
        flow: "expense",
        importHash: null,
        cleared: false,
      },
      {
        accountId: "giro-synth",
        date: "2026-12-02",
        amount: 9.5,
        flow: "expense",
        importHash: "bankais:finapi:tx-hidden",
        cleared: true,
      },
    ]);
    expect(slots.get("giro-synth|2026-12-02|-9.50")).toEqual({
      count: 1,
      openBanking: false,
      otherSlots: 1,
      otherOpenBanking: false,
      refSlots: {},
    });
  });
});

describe("preview marks match persist inserts", () => {
  const accountId = "giro-synth";
  const options = {
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers: true,
    accountId,
    mergeMode: "add" as const,
  };

  function line(): BankCsvDupImpactRow {
    return {
      date: "2026-12-02",
      amount: 9.5,
      description: "ABSCHLUSS PER",
      flow: "expense",
      category: "Fees",
    };
  }

  function persistWouldSave(
    rows: readonly BankCsvDupImpactRow[],
    existing: readonly BankCsvDupImpactExisting[],
  ): boolean[] {
    const storedHashes = new Set<string>();
    const storedAccountIdByHash = new Map<string, string | null>();
    for (const row of existing) {
      const hash = row.importHash?.trim();
      if (!hash) continue;
      storedHashes.add(hash);
      if (!storedAccountIdByHash.has(hash)) {
        storedAccountIdByHash.set(hash, row.accountId?.trim() || null);
      }
    }
    const keyed = rows.map((row) =>
      bankCsvImportKeyCandidates({
        date: row.date,
        amount: row.amount,
        description: row.hashDescription || row.description,
        flow: row.flow,
        ref: row.ref,
        refSource: row.refSource,
        occurrence: row.occurrence,
        accountKeyScope: accountId,
      }),
    );
    const slots = tallyBudgetActualsSoftIdentitySlots(existing, {
      accountId,
      claimedImportHashes: collectBankCsvClaimedExistingHashes({
        lines: keyed.map((keys) => ({
          primary: keys.primary,
          legacyClaim: keys.legacyClaim,
          accountId,
        })),
        storedHashes,
        storedAccountIdByHash,
      }),
    });
    const matched = new Map<string, number>();
    const seenPrimary = new Set<string>();
    const claimedLegacy = new Set<string>();
    return keyed.map((keys, index) => {
      const row = rows[index];
      if (!row) return false;
      if (seenPrimary.has(keys.primary) || storedHashes.has(keys.primary)) {
        return false;
      }
      const legacy = keys.legacyClaim?.trim() ?? "";
      if (
        legacy &&
        isBankCsvLegacyContentHash(legacy) &&
        !claimedLegacy.has(legacy) &&
        storedHashes.has(legacy) &&
        storedAccountIdByHash.get(legacy) === accountId
      ) {
        claimedLegacy.add(legacy);
        seenPrimary.add(keys.primary);
        return false;
      }
      const ident = budgetActualsSoftIdentityKey({
        accountId,
        date: row.date,
        amount: row.amount,
        flow: row.flow,
      });
      if (ident) {
        const matchedInBatch = matched.get(ident) ?? 0;
        if (
          budgetActualsShouldSkipFileAgainstAis({
            existingAisCount: budgetActualsSoftSlotsConsumed({
              tally: slots.get(ident),
              incoming: classifyImportHashSlotOrigin(keys.primary),
            }).count,
            matchedInBatch,
          })
        ) {
          matched.set(ident, matchedInBatch + 1);
          seenPrimary.add(keys.primary);
          return false;
        }
      }
      seenPrimary.add(keys.primary);
      storedHashes.add(keys.primary);
      return true;
    });
  }

  function expectSameInserts(
    rows: readonly BankCsvDupImpactRow[],
    existing: readonly BankCsvDupImpactExisting[],
  ) {
    const marks = markBankCsvImportRows(rows, existing, options);
    expect(persistWouldSave(rows, existing)).toEqual(
      marks.map((mark) => mark === "save"),
    );
    const impact = analyzeBankCsvDupImpact(rows, existing, options);
    expect(impact.newCount).toBe(
      marks.filter((mark) => mark === "save").length,
    );
  }

  it("agrees on a hidden AIS twin, a visible AIS row, and a manual keep", () => {
    const hidden: BankCsvDupImpactExisting = {
      date: "2026-12-02",
      importHash: "bankais:finapi:tx-hidden",
      accountId,
      amount: 9.5,
      flow: "expense",
      cleared: true,
    };
    const visible: BankCsvDupImpactExisting = {
      ...hidden,
      importHash: "bankais:finapi:tx-live",
      cleared: false,
    };
    const manual: BankCsvDupImpactExisting = {
      date: "2026-12-02",
      importHash: null,
      accountId,
      amount: 9.5,
      flow: "expense",
      cleared: false,
    };
    expectSameInserts([line()], [hidden]);
    expectSameInserts([line()], [visible]);
    expectSameInserts([line()], [hidden, manual]);
    expectSameInserts(
      [line()],
      [
        {
          date: "2026-12-02",
          importHash: "bankais:finapi:tx-ident",
          accountId,
          amount: 9.5,
          flow: "expense",
          splitRole: "identity",
          cleared: true,
        },
        {
          date: "2026-12-02",
          importHash: null,
          accountId,
          amount: 4,
          flow: "expense",
          splitRole: "leg",
        },
      ],
    );
  });

  it("agrees on 58 identical lines against visible AIS and claimed hashes", () => {
    const rows = assignBankCsvFileOccurrences(
      Array.from({ length: 58 }, () => line()),
    );
    const claimed = rows.slice(0, 30).map((row) => ({
      date: row.date,
      importHash: bankCsvImportKeyCandidates({
        date: row.date,
        amount: row.amount,
        description: row.description,
        flow: row.flow,
        occurrence: row.occurrence,
        accountKeyScope: accountId,
      }).primary,
      accountId,
      amount: row.amount,
      flow: row.flow,
      cleared: false as const,
    }));
    const ais = [1, 2, 3].map((n) => ({
      date: "2026-12-02",
      importHash: `bankais:finapi:tx-vis-${n}`,
      accountId,
      amount: 9.5,
      flow: "expense" as const,
      cleared: false,
    }));
    const hidden = [1, 2].map((n) => ({
      date: "2026-12-02",
      importHash: `bankais:finapi:tx-hid-${n}`,
      accountId,
      amount: 9.5,
      flow: "expense" as const,
      cleared: true,
    }));
    expectSameInserts(rows, [...ais, ...hidden]);
    expectSameInserts(rows, claimed);
    expectSameInserts(rows, [...claimed, ...ais, ...hidden]);
  });
});

describe("T4 soft slots by ref kind", () => {
  const accountId = "acct-synth";
  const date = "2023-08-18";
  const amount = 4.38;

  function hash(ref: string, refSource?: "servicer" | "ntry" | "e2e") {
    return bankCsvImportKeyCandidates({
      date,
      amount,
      description: "SYNTH-001",
      flow: "expense",
      ref,
      refSource,
      accountKeyScope: accountId,
    }).primary;
  }

  function tally(
    importHash: string | null,
    statementSource?: "camt" | "csv" | null,
  ) {
    return tallyBudgetActualsSoftIdentitySlots([
      {
        accountId,
        date,
        amount,
        flow: "expense",
        importHash,
        cleared: false,
        statementSource,
      },
    ]);
  }

  it("pin:CSV/Grok ref stored and CAMT servicer incoming skips", () => {
    const slots = tally(hash("REF000101"));
    const consumed = budgetActualsSoftSlotsConsumed({
      tally: slots.get(`${accountId}|${date}|-4.38`),
      incoming: { bucket: "camt", kind: "servicer" },
    });
    expect(consumed.count).toBe(1);
  });

  it("pin:CAMT e2e stored and CAMT servicer incoming skips", () => {
    const slots = tally(hash("REF000102", "e2e"));
    const consumed = budgetActualsSoftSlotsConsumed({
      tally: slots.get(`${accountId}|${date}|-4.38`),
      incoming: { bucket: "camt", kind: "servicer" },
    });
    expect(consumed.count).toBe(1);
  });

  it("CAMT servicer versus a different servicer ref saves", () => {
    const slots = tally(hash("REF000103", "servicer"));
    const consumed = budgetActualsSoftSlotsConsumed({
      tally: slots.get(`${accountId}|${date}|-4.38`),
      incoming: { bucket: "camt", kind: "servicer" },
    });
    expect(consumed.count).toBe(0);
  });

  it("plain ref on a camt statement counts as servicer for the slot tally only", () => {
    const plain = hash("REF000104");
    expect(classifyImportHashSlotOrigin(plain)).toEqual({ bucket: "other" });
    expect(
      classifyImportHashSlotOrigin(plain, { statementSource: "camt" }),
    ).toEqual({ bucket: "camt", kind: "servicer" });
    expect(
      classifyImportHashSlotOrigin(`bankcsv:${date}|-${amount}|SYNTH content`, {
        statementSource: "camt",
      }),
    ).toEqual({ bucket: "other" });
    expect(
      classifyImportHashSlotOrigin("bankais:finapi:tx-1", {
        statementSource: "camt",
      }),
    ).toEqual({ bucket: "other" });
    const slots = tally(plain, "camt");
    const consumed = budgetActualsSoftSlotsConsumed({
      tally: slots.get(`${accountId}|${date}|-4.38`),
      incoming: { bucket: "camt", kind: "servicer" },
    });
    expect(consumed.count).toBe(0);
    expect(slots.get(`${accountId}|${date}|-4.38`)?.refSlots.servicer).toBe(1);
  });

  it("pin: plain ref on csv or no statement stays an other slot", () => {
    const plain = hash("REF000105");
    for (const source of ["csv", null] as const) {
      expect(
        classifyImportHashSlotOrigin(plain, { statementSource: source }),
      ).toEqual({ bucket: "other" });
      const slots = tally(plain, source);
      const consumed = budgetActualsSoftSlotsConsumed({
        tally: slots.get(`${accountId}|${date}|-4.38`),
        incoming: { bucket: "camt", kind: "servicer" },
      });
      expect(consumed.count).toBe(1);
    }
  });
});
