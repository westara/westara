import { describe, expect, it } from "vitest";

import {
  bankCsvImportKeyCandidates,
  bankCsvLegacyContentHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  budgetDuplicateBulkApplyPlan,
  defaultBudgetDuplicateSelection,
  findBudgetDuplicatePairs,
  isBudgetOwnAccountTransferPair,
} from "@/lib/captain/budget/budget-duplicate-finder-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

const ACCOUNT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACCOUNT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function tx(
  partial: Partial<BudgetTransactionRow> & Pick<BudgetTransactionRow, "id">,
): BudgetTransactionRow {
  return {
    date: "2026-05-19",
    payee: "Shop",
    amount: 12.5,
    flow: "expense",
    category: "Groceries",
    notes: null,
    accountId: ACCOUNT_A,
    statementId: null,
    importHash: "bankcsv:2026-05-19|-12.5|shop",
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-05-19T10:00:00.000Z",
    updatedAt: "2026-05-19T10:00:00.000Z",
    ...partial,
  };
}

function refHash(accountId: string, ref: string, amount = 12.5): string {
  return bankCsvImportKeyCandidates({
    date: "2026-05-19",
    amount,
    description: "ignored",
    flow: "expense",
    ref,
    refSource: "servicer",
    accountKeyScope: accountId,
  }).primary;
}

function legacyHash(description: string): string {
  return bankCsvLegacyContentHash({
    date: "2026-05-19",
    amount: 12.5,
    description,
    flow: "expense",
  });
}

const GIRO_IBAN = "DE89370400440532013000";

describe("findBudgetDuplicatePairs", () => {
  it("does not flag two different content hashes that share a day and amount", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "a",
        payee: "SG-VR Payment GmbH",
        importHash: legacyHash("giro long label"),
        importNote: "Giro long label",
        category: "Uncategorized",
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      tx({
        id: "b",
        payee: "Bakery",
        importHash: legacyHash("giro plain"),
        importNote: "Giro plain",
        category: "Groceries",
        createdAt: "2026-02-01T00:00:00.000Z",
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("pairs the same content hash on two accounts", () => {
    const hash = legacyHash("shop");
    const pairs = findBudgetDuplicatePairs([
      tx({ id: "wrong", accountId: ACCOUNT_A, payee: "One", importHash: hash }),
      tx({ id: "right", accountId: ACCOUNT_B, payee: "Two", importHash: hash }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("cross-account");
    expect(pairs[0]?.score).toBe(0.9);
  });

  it("pairs a legacy content hash with a ref key for the same day and amount", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "old",
        importHash: legacyHash("shop"),
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      tx({
        id: "ref",
        importHash: refHash(ACCOUNT_A, "REF0103"),
        createdAt: "2026-02-01T00:00:00.000Z",
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.score).toBe(0.9);
    expect(pairs[0]?.keepId).toBe("ref");
  });

  it("does not pair a content hash with its own occurrence suffix", () => {
    const base = legacyHash("shop");
    expect(
      findBudgetDuplicatePairs([
        tx({ id: "first", importHash: base }),
        tx({ id: "second", importHash: `${base}#2` }),
      ]),
    ).toEqual([]);
    expect(
      findBudgetDuplicatePairs([
        tx({ id: "n2", importHash: `${base}#2` }),
        tx({ id: "n3", importHash: `${base}#3` }),
      ]),
    ).toEqual([]);
  });

  it("does not pair two Open Banking rows with different provider ids", () => {
    expect(
      findBudgetDuplicatePairs([
        tx({ id: "ais-1", importHash: "bankais:finapi:PA:1:99" }),
        tx({ id: "ais-2", importHash: "bankais:finapi:PA:1:100" }),
      ]),
    ).toEqual([]);
  });

  it("does not pair two manual rows with no import identity", () => {
    expect(
      findBudgetDuplicatePairs([
        tx({ id: "cash", importHash: null }),
        tx({ id: "card", importHash: null }),
      ]),
    ).toEqual([]);
  });

  it("does not pair two legs of the same split", () => {
    expect(
      findBudgetDuplicatePairs([
        tx({ id: "leg-a", importHash: null, splitParentId: "split-1" }),
        tx({ id: "leg-b", importHash: null, splitParentId: "split-1" }),
      ]),
    ).toEqual([]);
  });

  it("does not keep the counterparty IBAN that appears in booking text", () => {
    const hash = legacyHash("shop");
    const pairs = findBudgetDuplicatePairs(
      [
        tx({
          id: "copy",
          accountId: ACCOUNT_A,
          importHash: hash,
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
        tx({
          id: "home",
          accountId: ACCOUNT_B,
          importHash: hash,
          notes: GIRO_IBAN,
          createdAt: "2026-06-01T00:00:00.000Z",
        }),
      ],
      { accounts: [{ id: ACCOUNT_B, iban: GIRO_IBAN }] },
    );
    expect(pairs[0]?.ownerKnown).toBe(false);
    expect(pairs[0]?.keepId).toBe("copy");
    expect(pairs[0]?.dropId).toBe("home");
  });

  it("does not flag two same-day amounts with different bank refs", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "r1",
        importHash: refHash(ACCOUNT_A, "REF0001"),
      }),
      tx({
        id: "r2",
        importHash: refHash(ACCOUNT_A, "REF0002"),
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("does not flag same-day amounts whose refs differ after a colon", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "r1",
        importHash: refHash(ACCOUNT_A, "INV:001"),
      }),
      tx({
        id: "r2",
        importHash: refHash(ACCOUNT_A, "INV:002"),
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("flags two rows that share a colon-containing bank ref", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "a",
        importHash: refHash(ACCOUNT_A, "INV:001"),
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      tx({
        id: "b",
        importHash: refHash(ACCOUNT_A, "INV:001"),
        createdAt: "2026-02-01T00:00:00.000Z",
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.score).toBe(1);
    expect(pairs[0]?.kind).toBe("same-account");
  });

  it("flags two rows that share a bank ref even across accounts", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "copy",
        accountId: ACCOUNT_A,
        importHash: refHash(ACCOUNT_A, "REF0099"),
      }),
      tx({
        id: "home",
        accountId: ACCOUNT_B,
        importHash: refHash(ACCOUNT_B, "REF0099"),
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.kind).toBe("cross-account");
    expect(pairs[0]?.score).toBe(1);
  });

  it("does not treat opposite-sign transfer-category rows as duplicates", () => {
    const left = tx({
      id: "out",
      flow: "expense",
      category: "Account transfer",
      accountId: ACCOUNT_A,
    });
    const right = tx({
      id: "in",
      flow: "income",
      category: "Account transfer",
      accountId: ACCOUNT_B,
    });
    expect(isBudgetOwnAccountTransferPair(left, right)).toBe(true);
    expect(findBudgetDuplicatePairs([left, right])).toEqual([]);
  });
});

describe("budget duplicate apply helpers", () => {
  it("ticks only score-1 pairs whose keep side is reliable", () => {
    const sameAccount = findBudgetDuplicatePairs([
      tx({
        id: "older",
        importHash: refHash(ACCOUNT_A, "REF0008"),
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      tx({
        id: "newer",
        importHash: refHash(ACCOUNT_A, "REF0008"),
        createdAt: "2026-02-01T00:00:00.000Z",
      }),
    ]);
    const crossRef = findBudgetDuplicatePairs([
      tx({ id: "r1", importHash: refHash(ACCOUNT_A, "REF0007") }),
      tx({
        id: "r2",
        accountId: ACCOUNT_B,
        importHash: refHash(ACCOUNT_B, "REF0007"),
      }),
    ]);
    const content = findBudgetDuplicatePairs([
      tx({ id: "c1", importHash: legacyHash("shop") }),
      tx({
        id: "c2",
        accountId: ACCOUNT_B,
        importHash: legacyHash("shop"),
      }),
    ]);
    expect(sameAccount[0]?.kind).toBe("same-account");
    expect(sameAccount[0]?.score).toBe(1);
    expect(sameAccount[0]?.ownerKnown).toBe(true);
    expect(crossRef[0]?.score).toBe(1);
    expect(crossRef[0]?.ownerKnown).toBe(false);
    expect(content[0]?.score).toBe(0.9);
    expect(
      defaultBudgetDuplicateSelection([
        ...sameAccount,
        ...crossRef,
        ...content,
      ]),
    ).toEqual([`${sameAccount[0]?.keepId}:${sameAccount[0]?.dropId}`]);
  });

  it("ticks a same-ref cross-account pair only when the statement owner matches", () => {
    const rows = [
      tx({
        id: "copy",
        accountId: ACCOUNT_A,
        importHash: refHash(ACCOUNT_A, "REF0099"),
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      tx({
        id: "home",
        accountId: ACCOUNT_B,
        importHash: refHash(ACCOUNT_B, "REF0099"),
        notes: GIRO_IBAN,
        createdAt: "2026-06-01T00:00:00.000Z",
      }),
    ];
    const unknown = findBudgetDuplicatePairs(rows, {
      accounts: [{ id: ACCOUNT_B, iban: GIRO_IBAN }],
    });
    expect(unknown[0]?.score).toBe(1);
    expect(unknown[0]?.kind).toBe("cross-account");
    expect(unknown[0]?.ownerKnown).toBe(false);
    expect(unknown[0]?.keepId).toBe("copy");
    expect(defaultBudgetDuplicateSelection(unknown)).toEqual([]);

    const owned = findBudgetDuplicatePairs(rows, {
      accounts: [{ id: ACCOUNT_B, iban: GIRO_IBAN }],
      ibanOwnerAccountId: ACCOUNT_B,
    });
    expect(owned[0]?.ownerKnown).toBe(true);
    expect(owned[0]?.keepId).toBe("home");
    expect(owned[0]?.dropId).toBe("copy");
    expect(defaultBudgetDuplicateSelection(owned)).toEqual([
      `${owned[0]?.keepId}:${owned[0]?.dropId}`,
    ]);
  });

  it("builds a delete-only apply plan for cross-account twins", () => {
    const hash = legacyHash("shop");
    const pairs = findBudgetDuplicatePairs([
      tx({ id: "keep", accountId: ACCOUNT_A, importHash: hash }),
      tx({ id: "drop", accountId: ACCOUNT_B, importHash: hash }),
    ]);
    expect(pairs[0]?.kind).toBe("cross-account");
    expect(
      budgetDuplicateBulkApplyPlan(
        pairs.map((pair) => ({ right: { id: pair.dropId } })),
      ),
    ).toEqual({ deleteIds: [pairs[0]?.dropId] });
  });
});

describe("findBudgetDuplicatePairs — F7b linked slot rows (P-1)", () => {
  // Cross-account (household): `import_hash` is unique per user only.
  const holen = "bankais:synth:tx-shared";

  it("does not pair two Holen rows linked to two different bank lines", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "holen-1",
        importHash: holen,
        linkedImportHash: refHash(ACCOUNT_A, "SYNTHREF0001"),
      }),
      tx({
        id: "holen-2",
        accountId: ACCOUNT_B,
        importHash: holen,
        linkedImportHash: refHash(ACCOUNT_B, "SYNTHREF0002"),
      }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("does not pair a linked row with an unlinked twin", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({
        id: "linked",
        importHash: holen,
        linkedImportHash: refHash(ACCOUNT_A, "SYNTHREF0001"),
      }),
      tx({ id: "free", accountId: ACCOUNT_B, importHash: holen }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("still pairs two rows that carry the same link (true double)", () => {
    const link = refHash(ACCOUNT_A, "SYNTHREF0001");
    const pairs = findBudgetDuplicatePairs([
      tx({ id: "one", importHash: holen, linkedImportHash: link }),
      tx({
        id: "two",
        accountId: ACCOUNT_B,
        importHash: holen,
        linkedImportHash: ` ${link} `,
      }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.score).toBe(1);
  });

  it("control: two unlinked rows with one Open Banking id still pair", () => {
    const pairs = findBudgetDuplicatePairs([
      tx({ id: "one", importHash: holen }),
      tx({ id: "two", accountId: ACCOUNT_B, importHash: holen }),
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.score).toBe(1);
  });
});
