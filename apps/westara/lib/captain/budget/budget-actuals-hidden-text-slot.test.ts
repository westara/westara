/**
 * C-1: a refless CSV line vs a cleared (inbox-hidden) bank-file row on the
 * same account + date + signed amount + payee text. Synthetic data only.
 */
import { describe, expect, it } from "vitest";

import {
  type BankCsvDupImpactExisting,
  type BankCsvDupImpactRow,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import { bankCsvImportKeyCandidates } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  budgetActualsIncomingSlotText,
  budgetActualsSoftSlotCountForLine,
  tallyBudgetActualsSoftIdentitySlots,
} from "@/lib/captain/budget/budget-actuals-identity-shared";

const accountId = "giro-synth";
const DATE = "2023-09-29";
const AMOUNT = 21.95;
const options = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: true,
  accountId,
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
    accountKeyScope: accountId,
  }).primary;
}

function stored(
  partial: Partial<BankCsvDupImpactExisting> & { payee?: string } = {},
): BankCsvDupImpactExisting {
  return {
    date: DATE,
    amount: AMOUNT,
    flow: "expense",
    accountId,
    importHash: camtHash("SYNTHREF0001"),
    cleared: true,
    // Import-impact verdict: a sound reconcile twin (keep visible on this
    // account). Broken twins take no slot (cleared-twin-shared tests).
    clearedTwinCovers: true,
    payee: "SYNTH SHOP",
    statementSource: "camt",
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

describe("refless CSV vs cleared hashed row (C-1)", () => {
  it("skips a refless line whose text matches the cleared row", () => {
    expect(markBankCsvImportRows([refless()], [stored()], options)).toEqual([
      "skip_visible_row",
    ]);
  });

  it("matches across case and spacing", () => {
    expect(
      markBankCsvImportRows([refless("synth  shop")], [stored()], options),
    ).toEqual(["skip_visible_row"]);
  });

  it("one cleared row takes one refless line only", () => {
    expect(
      markBankCsvImportRows(
        [refless(), { ...refless(), occurrence: 2 }],
        [stored()],
        options,
      ),
    ).toEqual(["skip_visible_row", "save"]);
  });

  it("control: a refless line with a different text is new", () => {
    expect(
      markBankCsvImportRows([refless("SYNTH CAFE")], [stored()], options),
    ).toEqual(["save"]);
  });

  it("keeps #359: a line with its own bank ref ignores the cleared row", () => {
    const row: BankCsvDupImpactRow = {
      ...refless(),
      ref: "SYNTHREF0002",
      refSource: "servicer",
    };
    expect(markBankCsvImportRows([row], [stored()], options)).toEqual(["save"]);
  });

  it("keeps #359: a cleared row does not raise the text-blind count", () => {
    const tally = tallyBudgetActualsSoftIdentitySlots([stored()], {
      accountId,
    }).get(`${accountId}|${DATE}|-${AMOUNT.toFixed(2)}`);
    expect(tally?.count ?? 0).toBe(0);
    expect(
      budgetActualsSoftSlotCountForLine({
        tally,
        incomingHash: camtHash("SYNTHREF0002"),
        incomingText: "SYNTH SHOP",
      }).count,
    ).toBe(0);
  });

  it("an unhashed cleared manual row stays a plain slot", () => {
    expect(
      markBankCsvImportRows(
        [refless("SYNTH CAFE")],
        [stored({ importHash: null, cleared: true })],
        options,
      ),
    ).toEqual(["skip_visible_row"]);
  });
});

describe("hidden text slots (#379 R2)", () => {
  const manual = (payee: string) =>
    stored({ importHash: null, cleared: false, payee });

  it("C1-1: a hidden drop matched by its visible keep adds no slot", () => {
    const keep = manual("SYNTH SHOP");
    const lines = [refless(), { ...refless(), occurrence: 2 }];
    expect(markBankCsvImportRows(lines, [keep, stored()], options)).toEqual([
      "skip_visible_row",
      "save",
    ]);
  });

  it("C1-2: incoming slot text is the shop line, not the processor", () => {
    const text = budgetActualsIncomingSlotText;
    expect(text({ payee: "SYNTH SHOP", bankPayee: "SYNTH PROCESSOR" })).toBe(
      "SYNTH SHOP",
    );
    expect(text({ description: " SYNTH SHOP " })).toBe("SYNTH SHOP");
    expect(text({ payee: "", bankPayee: "SYNTH PROCESSOR" })).toBe(
      "SYNTH PROCESSOR",
    );
  });

  it("C1-3: visible + hidden on one key, both orders give the same marks", () => {
    const existing = [manual("SYNTH CAFE"), stored()];
    const shopFirst = markBankCsvImportRows(
      [refless("SYNTH SHOP"), refless("SYNTH CAFE")],
      existing,
      options,
    );
    const cafeFirst = markBankCsvImportRows(
      [refless("SYNTH CAFE"), refless("SYNTH SHOP")],
      existing,
      options,
    );
    expect(shopFirst).toEqual(["skip_visible_row", "skip_visible_row"]);
    expect(cafeFirst).toEqual(shopFirst);
  });

  it("C1-3: two hidden texts on one key, both orders give the same marks", () => {
    const existing = [
      stored(),
      stored({
        importHash: camtHash("SYNTHREF0002", "SYNTH CAFE"),
        payee: "SYNTH CAFE",
      }),
    ];
    for (const order of [
      ["SYNTH SHOP", "SYNTH CAFE"],
      ["SYNTH CAFE", "SYNTH SHOP"],
    ]) {
      expect(
        markBankCsvImportRows(
          order.map((text) => refless(text)),
          existing,
          options,
        ),
      ).toEqual(["skip_visible_row", "skip_visible_row"]);
    }
  });
});
