import { describe, expect, it } from "vitest";

import {
  BUDGET_CASH_SPENT_CATEGORY,
  isAllowedBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  applyCashAutoCategoryToLegs,
  applyEqualBudgetSplitDraft,
  assertBudgetSplitGroup,
  budgetInboxCategoryCell,
  budgetInboxCategoryCellFromRow,
  budgetInboxEditIdentityId,
  budgetSplitActorCanWriteRow,
  budgetSplitAskVisibleFields,
  budgetSplitCanStartNew,
  budgetSplitCategorizeIsNoOp,
  budgetSplitDefaultFirstPartCategory,
  budgetSplitDraftFromLegs,
  budgetSplitLeaveDraftAllowed,
  budgetSplitNewSplitConflict,
  budgetSplitOpeningDraft,
  budgetSplitPatchTouchesFrozenFields,
  budgetSplitSheetWorkKind,
  budgetSplitSnapshotIssues,
  budgetTransactionCountsTowardStatement,
  budgetTransactionIsSplitIdentity,
  budgetTransactionIsSplitLeg,
  budgetTransactionMatchesCategoryFilter,
  budgetTransactionOccupiesImportSkipSlot,
  buildBudgetSplitLegs,
  cashWithdrawalUnspentEuros,
  computeBudgetSplitRemainderEuros,
  equalBudgetSplitAmounts,
  eurosToCents,
  parseActualsSplitEnabled,
} from "@/lib/captain/budget/budget-split-shared";
import {
  budgetTransactionCountsTowardRollup,
  budgetTransactionIsInboxHidden,
} from "@/lib/captain/budget/budget-transactions-shared";

const identityId = "id-amazon";

function identity(
  partial: Partial<
    Parameters<typeof budgetSplitSnapshotIssues>[0]["identity"]
  > = {},
) {
  return {
    id: identityId,
    amount: 87.43,
    flow: "expense" as const,
    date: "2026-09-01",
    accountId: "acct-1",
    importHash: "bankcsv:2026-09-01|-87.43|amazon",
    splitRole: "identity" as const,
    splitParentId: null,
    ...partial,
  };
}

function leg(
  amount: number,
  extra: Partial<
    Parameters<typeof budgetSplitSnapshotIssues>[0]["legs"][number]
  > = {},
) {
  return {
    amount,
    flow: "expense" as const,
    date: "2026-09-01",
    accountId: "acct-1",
    importHash: null,
    splitRole: "leg" as const,
    splitParentId: identityId,
    category: "Groceries",
    ...extra,
  };
}

describe("parseActualsSplitEnabled", () => {
  it("defaults on when unset or empty", () => {
    expect(parseActualsSplitEnabled(undefined)).toBe(true);
    expect(parseActualsSplitEnabled(null)).toBe(true);
    expect(parseActualsSplitEnabled("")).toBe(true);
    expect(parseActualsSplitEnabled(" true ")).toBe(true);
  });

  it("is off only for false", () => {
    expect(parseActualsSplitEnabled("false")).toBe(false);
    expect(parseActualsSplitEnabled("FALSE")).toBe(false);
  });
});

describe("equalBudgetSplitAmounts", () => {
  it("puts the leftover cent on the remainder row", () => {
    expect(equalBudgetSplitAmounts(87.43, 3)).toEqual([29.14, 29.14, 29.15]);
    expect(
      equalBudgetSplitAmounts(87.43, 3)?.reduce(
        (sum, part) => sum + eurosToCents(part),
        0,
      ),
    ).toBe(eurosToCents(87.43));
  });

  it("rejects fewer than two parts", () => {
    expect(equalBudgetSplitAmounts(87.43, 1)).toBeNull();
  });
});

describe("computeBudgetSplitRemainderEuros / buildBudgetSplitLegs", () => {
  it("fills one computed remainder from editable parts", () => {
    expect(computeBudgetSplitRemainderEuros(87.43, [41.2, 28.9])).toBe(17.33);
    expect(
      buildBudgetSplitLegs({
        identityAmount: 87.43,
        editableParts: [
          { amount: 41.2, category: "Groceries" },
          { amount: 28.9, category: "Household" },
        ],
        remainderCategory: "Electronics",
      }),
    ).toEqual([
      { amount: 41.2, category: "Groceries", notes: null },
      { amount: 28.9, category: "Household", notes: null },
      { amount: 17.33, category: "Electronics", notes: null },
    ]);
  });

  it("rejects an account-transfer part, including the leftover", () => {
    expect(
      buildBudgetSplitLegs({
        identityAmount: 1000,
        editableParts: [{ amount: 888, category: "Groceries" }],
        remainderCategory: "Account transfer",
      }),
    ).toBeNull();
  });

  it("keeps a transfer remainder on a cash withdrawal and a different spending part", () => {
    const options = [
      { value: "Rent" },
      { value: "Groceries" },
      { value: "Account transfer" },
    ];
    const cash = budgetSplitOpeningDraft("Account transfer", options, true);
    expect(cash.remainderCategory).toBe("Account transfer");
    expect(cash.editableParts[0]?.category).toBe("Rent");
    expect(cash.editableParts[0]?.category).not.toBe(cash.remainderCategory);

    const shop = budgetSplitOpeningDraft("Account transfer", options, false);
    expect(shop.remainderCategory).toBe("Rent");
    expect(shop.editableParts[0]?.category).toBe("Groceries");
    expect(shop.editableParts[0]?.category).not.toBe(shop.remainderCategory);

    expect(
      buildBudgetSplitLegs({
        identityAmount: 1000,
        editableParts: [{ amount: 888, category: "Groceries" }],
        remainderCategory: "Account transfer",
        allowAccountTransfer: true,
      }),
    ).toEqual([
      { amount: 888, category: "Groceries", notes: null },
      { amount: 112, category: "Account transfer", notes: null },
    ]);
    expect(
      cashWithdrawalUnspentEuros(1000, [
        { amount: 888, category: "Groceries" },
        { amount: 112, category: "Account transfer" },
      ]),
    ).toBe(112);
    expect(cashWithdrawalUnspentEuros(1000, null)).toBe(1000);
  });

  it("rejects negative remainder and a single covering part", () => {
    expect(computeBudgetSplitRemainderEuros(87.43, [90])).toBeNull();
    expect(
      buildBudgetSplitLegs({
        identityAmount: 87.43,
        editableParts: [{ amount: 87.43, category: "Groceries" }],
        remainderCategory: "Other",
      }),
    ).toBeNull();
  });
});

describe("budgetSplitSnapshotIssues", () => {
  it("marks identity with 0 legs as impossible after commit", () => {
    expect(
      budgetSplitSnapshotIssues({ identity: identity(), legs: [] }),
    ).toEqual(["identity_without_legs"]);
    expect(() =>
      assertBudgetSplitGroup({ identity: identity(), legs: [] }),
    ).toThrow(/identity_without_legs/);
  });

  it("rejects a committed group whose parent is not identity", () => {
    expect(
      budgetSplitSnapshotIssues({
        identity: identity({ splitRole: null }),
        legs: [leg(40), leg(47.43)],
      }),
    ).toContain("identity_role");
  });

  it("accepts two legs that sum to the identity", () => {
    expect(
      budgetSplitSnapshotIssues({
        identity: identity(),
        legs: [leg(40), leg(47.43, { category: "Household" })],
      }),
    ).toEqual([]);
  });

  it("rejects a hashed leg, a one-leg set, and a sum miss", () => {
    expect(
      budgetSplitSnapshotIssues({
        identity: identity(),
        legs: [leg(87.43)],
      }),
    ).toContain("too_few_legs");
    expect(
      budgetSplitSnapshotIssues({
        identity: identity(),
        legs: [leg(40, { importHash: "bankcsv:nope" }), leg(47.43)],
      }),
    ).toContain("leg_hash_present");
    expect(
      budgetSplitSnapshotIssues({
        identity: identity(),
        legs: [leg(40), leg(40)],
      }),
    ).toContain("sum_mismatch");
  });
});

describe("skip maps / rollup / inbox / statement", () => {
  it("does not let a €40 leg occupy an import skip slot", () => {
    expect(budgetTransactionOccupiesImportSkipSlot({ splitRole: "leg" })).toBe(
      false,
    );
    expect(
      budgetTransactionOccupiesImportSkipSlot({ splitRole: "identity" }),
    ).toBe(true);
    expect(budgetTransactionOccupiesImportSkipSlot({ splitRole: null })).toBe(
      true,
    );
  });

  it("excludes identity-with-legs from rollup and lists legs in the inbox", () => {
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Groceries",
        cleared: false,
        importHash: "bankcsv:amazon",
        splitRole: "identity",
      }),
    ).toBe(false);
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Groceries",
        cleared: false,
        importHash: null,
        splitRole: "leg",
      }),
    ).toBe(true);
    expect(
      budgetTransactionIsInboxHidden({
        cleared: false,
        importHash: null,
        splitRole: "leg",
      }),
    ).toBe(false);
    expect(
      budgetTransactionIsInboxHidden({
        cleared: false,
        importHash: "bankcsv:amazon",
        splitRole: "identity",
      }),
    ).toBe(true);
  });

  it("statement Σ uses identity + unsplit only", () => {
    expect(budgetTransactionCountsTowardStatement({ splitRole: "leg" })).toBe(
      false,
    );
    expect(
      budgetTransactionCountsTowardStatement({ splitRole: "identity" }),
    ).toBe(true);
  });

  it("category filter ignores leftover identity.category", () => {
    expect(
      budgetTransactionMatchesCategoryFilter(
        { splitRole: "identity", category: "Groceries" },
        "Groceries",
      ),
    ).toBe(false);
    expect(
      budgetTransactionMatchesCategoryFilter(
        { splitRole: "leg", category: "Groceries" },
        "Groceries",
      ),
    ).toBe(true);
  });

  it("inbox category cell lists the leg category with a part count", () => {
    expect(
      budgetInboxCategoryCell(
        { splitRole: "identity", category: "Groceries" },
        3,
      ),
    ).toEqual({ kind: "whisper", partCount: 3 });
    expect(
      budgetInboxCategoryCell({ splitRole: null, category: "Groceries" }, 3),
    ).toEqual({ kind: "category", category: "Groceries" });
    expect(
      budgetInboxCategoryCell({ splitRole: "leg", category: "Groceries" }, 2),
    ).toEqual({ kind: "category", category: "Groceries", partCount: 2 });
    expect(
      budgetInboxCategoryCellFromRow({
        splitRole: "identity",
        category: "Groceries",
        splitLegCount: 0,
      }),
    ).toEqual({ kind: "whisper", partCount: 2 });
    expect(
      budgetInboxEditIdentityId({
        id: "leg-1",
        splitRole: "leg",
        splitParentId: "id-amazon",
      }),
    ).toBe("id-amazon");
    expect(
      budgetInboxEditIdentityId({
        id: "plain",
        splitRole: null,
        splitParentId: null,
      }),
    ).toBe("plain");
  });

  it("Ask projection never sends leftover identity.category", () => {
    expect(
      budgetSplitAskVisibleFields({
        splitRole: "identity",
        category: "Other",
        splitLegCount: 3,
      }),
    ).toEqual({ category: "parts", splitPartCount: 3 });
    expect(
      budgetSplitAskVisibleFields({
        splitRole: null,
        category: "Groceries",
      }),
    ).toEqual({ category: "Groceries" });
  });

  it("no-ops categorize on identity-with-legs and hides new splits when off", () => {
    expect(budgetSplitCategorizeIsNoOp({ splitRole: "identity" })).toBe(true);
    expect(budgetSplitCategorizeIsNoOp({ splitRole: null })).toBe(false);
    expect(
      budgetSplitCanStartNew({
        enabled: true,
        flow: "expense",
        transferPairId: null,
      }),
    ).toBe(true);
    expect(
      budgetSplitCanStartNew({
        enabled: false,
        flow: "expense",
        transferPairId: null,
      }),
    ).toBe(false);
    expect(budgetSplitLeaveDraftAllowed(false)).toBe(true);
    expect(budgetSplitLeaveDraftAllowed(true)).toBe(false);
    expect(
      budgetSplitSheetWorkKind({
        alreadySplit: true,
        splitMode: false,
        splitHydrated: false,
      }),
    ).toBe("unsplit-only");
    expect(
      budgetSplitSheetWorkKind({
        alreadySplit: true,
        splitMode: true,
        splitHydrated: false,
      }),
    ).toBe("split-hydrate");
    expect(
      budgetSplitSheetWorkKind({
        alreadySplit: true,
        splitMode: true,
        splitHydrated: true,
      }),
    ).toBe("split-editor");
    expect(
      budgetSplitSheetWorkKind({
        alreadySplit: false,
        splitMode: true,
        splitHydrated: true,
      }),
    ).toBe("split-editor");
    expect(
      budgetSplitSheetWorkKind({
        alreadySplit: false,
        splitMode: false,
        splitHydrated: true,
      }),
    ).toBe("categorize");
    expect(
      budgetSplitCanStartNew({
        enabled: true,
        flow: "income",
        transferPairId: null,
      }),
    ).toBe(false);
    expect(
      budgetSplitCanStartNew({
        enabled: true,
        flow: "expense",
        transferPairId: null,
        splitRole: "identity",
      }),
    ).toBe(false);
    expect(
      budgetSplitActorCanWriteRow({
        actorUserId: "actor",
        rowUserId: "actor",
        person: "all",
      }),
    ).toBe(true);
    expect(
      budgetSplitActorCanWriteRow({
        actorUserId: "actor",
        rowUserId: "other",
        person: "all",
      }),
    ).toBe(false);
    const otherId = "11111111-1111-4111-8111-111111111111";
    expect(
      budgetSplitActorCanWriteRow({
        actorUserId: "actor",
        rowUserId: otherId,
        person: otherId,
      }),
    ).toBe(true);
    expect(
      budgetSplitActorCanWriteRow({
        actorUserId: "",
        rowUserId: "other",
        person: "all",
      }),
    ).toBe(false);
    expect(
      budgetSplitActorCanWriteRow({
        actorUserId: "actor",
        rowUserId: "",
        person: "all",
      }),
    ).toBe(false);
  });

  it("rebuilds an editor draft from legs and equal-splits leftover onto remainder", () => {
    expect(
      budgetSplitDraftFromLegs([
        { amount: 41.2, category: "Groceries" },
        { amount: 28.9, category: "Home & Repairs" },
        { amount: 17.33, category: "Clothing" },
      ]),
    ).toEqual({
      editableParts: [
        { amount: 41.2, category: "Groceries", notes: null },
        { amount: 28.9, category: "Home & Repairs", notes: null },
      ],
      remainderCategory: "Clothing",
      remainderNotes: null,
    });
    expect(
      applyEqualBudgetSplitDraft(87.43, {
        editableParts: [
          { amount: 0, category: "Groceries" },
          { amount: 0, category: "Home & Repairs" },
        ],
        remainderCategory: "Clothing",
        remainderNotes: null,
      }),
    ).toEqual({
      editableParts: [
        { amount: 29.14, category: "Groceries" },
        { amount: 29.14, category: "Home & Repairs" },
      ],
      remainderCategory: "Clothing",
      remainderNotes: null,
    });
    expect(
      budgetSplitDefaultFirstPartCategory("Groceries", [
        { value: "Groceries" },
        { value: "Clothing" },
      ]),
    ).toBe("Clothing");
  });

  it("freezes identity amount/date/account/flow/category", () => {
    expect(
      budgetSplitPatchTouchesFrozenFields({
        splitRole: "identity",
        patch: { amount: 10 },
      }),
    ).toBe(true);
    expect(
      budgetSplitPatchTouchesFrozenFields({
        splitRole: "leg",
        patch: { category: "Household" },
      }),
    ).toBe(false);
    expect(
      budgetSplitPatchTouchesFrozenFields({
        splitRole: null,
        patch: { amount: 10 },
      }),
    ).toBe(false);
  });

  it("refuses new split on transfer pairs and income", () => {
    expect(
      budgetSplitNewSplitConflict({
        flow: "expense",
        transferPairId: "pair-1",
      }),
    ).toBe("transfer_pair");
    expect(
      budgetSplitNewSplitConflict({ flow: "income", transferPairId: null }),
    ).toBe("not_expense");
    expect(
      budgetSplitNewSplitConflict({ flow: "expense", transferPairId: null }),
    ).toBeNull();
  });

  it("role predicates", () => {
    expect(budgetTransactionIsSplitLeg({ splitRole: "leg" })).toBe(true);
    expect(budgetTransactionIsSplitIdentity({ splitRole: "identity" })).toBe(
      true,
    );
  });
});

describe("cash auto-category (Portemonnaie step 1)", () => {
  it("moves the Account-transfer remainder to cash_spent, keeps the rest", () => {
    const legs = applyCashAutoCategoryToLegs([
      { amount: 75, category: "Groceries" },
      { amount: 45, category: "Account transfer" },
    ]);
    expect(legs.map((leg) => leg.category)).toEqual([
      "Groceries",
      BUDGET_CASH_SPENT_CATEGORY,
    ]);
    expect(legs.reduce((sum, leg) => sum + leg.amount, 0)).toBe(120);
  });

  it("allows cash_spent for expenses only", () => {
    expect(isAllowedBudgetCategory("cash_spent", "expense")).toBe(true);
    expect(isAllowedBudgetCategory("cash_spent", "income")).toBe(false);
  });
});

describe("single cash_spent leg (Portemonnaie auto-book only)", () => {
  const one = [{ amount: 120, category: "cash_spent" }];

  it("a normal single-part split is still rejected (SPLIT_INVALID)", () => {
    expect(
      buildBudgetSplitLegs({
        identityAmount: 120,
        editableParts: one,
        remainderCategory: "Account transfer",
        allowAccountTransfer: true,
      }),
    ).toBeNull();
    expect(
      buildBudgetSplitLegs({
        identityAmount: 120,
        editableParts: [{ amount: 120, category: "Groceries" }],
        remainderCategory: "Groceries",
      }),
    ).toBeNull();
  });

  it("the cash flag allows exactly one cash_spent leg", () => {
    expect(
      buildBudgetSplitLegs({
        identityAmount: 120,
        editableParts: one,
        remainderCategory: "Account transfer",
        allowAccountTransfer: true,
        allowSingleCashSpentLeg: true,
      }),
    ).toEqual([{ amount: 120, category: "cash_spent", notes: null }]);
  });

  it("the cash flag does not allow a single leg of another category", () => {
    expect(
      buildBudgetSplitLegs({
        identityAmount: 120,
        editableParts: [{ amount: 120, category: "Groceries" }],
        remainderCategory: "Groceries",
        allowSingleCashSpentLeg: true,
      }),
    ).toBeNull();
  });

  it("Ausgabe may close a slip as one real category", () => {
    expect(
      buildBudgetSplitLegs({
        identityAmount: 120,
        editableParts: [{ amount: 120, category: "Groceries" }],
        remainderCategory: "Account transfer",
        allowAccountTransfer: true,
        allowSingleSpendLeg: true,
      }),
    ).toEqual([{ amount: 120, category: "Groceries", notes: null }]);
    expect(
      buildBudgetSplitLegs({
        identityAmount: 120,
        editableParts: [{ amount: 120, category: "Account transfer" }],
        remainderCategory: "Account transfer",
        allowAccountTransfer: true,
        allowSingleSpendLeg: true,
      }),
    ).toBeNull();
    expect(
      buildBudgetSplitLegs({
        identityAmount: 120,
        editableParts: [{ amount: 40, category: "Groceries" }],
        remainderCategory: "Account transfer",
        allowAccountTransfer: true,
        allowSingleSpendLeg: true,
      }),
    ).toEqual([
      { amount: 40, category: "Groceries", notes: null },
      { amount: 80, category: "Account transfer", notes: null },
    ]);
  });

  it("snapshot check flags one leg unless the cash flag is set", () => {
    const identity = {
      id: "id-1",
      amount: 120,
      flow: "expense",
      date: "2026-10-18",
      accountId: "acc-1",
      importHash: null,
      transferPairId: null,
      splitRole: "identity" as const,
      splitParentId: null,
    };
    const legs = [
      {
        amount: 120,
        flow: "expense",
        date: "2026-10-18",
        accountId: "acc-1",
        importHash: null,
        splitRole: "leg" as const,
        splitParentId: "id-1",
        category: "cash_spent",
      },
    ];
    expect(budgetSplitSnapshotIssues({ identity, legs })).toContain(
      "too_few_legs",
    );
    expect(
      budgetSplitSnapshotIssues({
        identity,
        legs,
        allowSingleCashSpentLeg: true,
      }),
    ).toEqual([]);
  });
});
