/**
 * Actuals split v1 — pure predicates, remainder math, snapshot invariants.
 * Persist lives in budget-split.ts. Schema: split_role / split_parent_id.
 */

import {
  BUDGET_CASH_SPENT_CATEGORY,
  type BudgetFlow,
  isBudgetAccountTransferCategory,
  isBudgetCashSpentCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export const BUDGET_SPLIT_ROLES = ["identity", "leg"] as const;
export type BudgetSplitRole = (typeof BUDGET_SPLIT_ROLES)[number];

export function isBudgetSplitRole(
  value: string | null | undefined,
): value is BudgetSplitRole {
  return value === "identity" || value === "leg";
}

export function budgetSplitRoleOf(
  value: string | null | undefined,
): BudgetSplitRole | null {
  return isBudgetSplitRole(value) ? value : null;
}

export type BudgetSplitAwareRow = {
  id?: string;
  category: string;
  amount?: number;
  flow?: BudgetFlow | string;
  date?: string;
  accountId?: string | null;
  importHash?: string | null;
  cleared?: boolean;
  transferPairId?: string | null;
  splitRole?: BudgetSplitRole | null;
  splitParentId?: string | null;
};

export function budgetTransactionIsSplitLeg(
  row: Pick<BudgetSplitAwareRow, "splitRole">,
): boolean {
  return row.splitRole === "leg";
}

export function budgetTransactionIsSplitIdentity(
  row: Pick<BudgetSplitAwareRow, "splitRole">,
): boolean {
  return row.splitRole === "identity";
}

/** Identity + unsplit occupy Holen/CSV skip maps. Legs never eat a slot. */
export function budgetTransactionOccupiesImportSkipSlot(
  row: Pick<BudgetSplitAwareRow, "splitRole">,
): boolean {
  return !budgetTransactionIsSplitLeg(row);
}

/** Statement check Σ is bank truth: identity + unsplit, never legs. */
export function budgetTransactionCountsTowardStatement(
  row: Pick<BudgetSplitAwareRow, "splitRole">,
): boolean {
  return !budgetTransactionIsSplitLeg(row);
}

export function parseActualsSplitEnabled(
  raw: string | null | undefined,
): boolean {
  if (raw == null) return true;
  const value = raw.trim().toLowerCase();
  if (value === "") return true;
  return value !== "false";
}

export type BudgetSplitNewSplitConflict = "transfer_pair" | "not_expense";

export function budgetSplitNewSplitConflict(
  row: Pick<BudgetSplitAwareRow, "flow" | "transferPairId">,
): BudgetSplitNewSplitConflict | null {
  if (row.transferPairId?.trim()) return "transfer_pair";
  if (row.flow !== "expense") return "not_expense";
  return null;
}

/** Identity amount/date/account/flow/category stay frozen; legs may change category. */
export function budgetSplitPatchTouchesFrozenFields(input: {
  splitRole?: BudgetSplitRole | null;
  patch: {
    date?: unknown;
    amount?: unknown;
    accountId?: unknown;
    flow?: unknown;
    category?: unknown;
  };
}): boolean {
  const role = input.splitRole ?? null;
  if (role !== "identity" && role !== "leg") return false;
  if (input.patch.date !== undefined) return true;
  if (input.patch.amount !== undefined) return true;
  if (input.patch.accountId !== undefined) return true;
  if (input.patch.flow !== undefined) return true;
  if (role === "identity" && input.patch.category !== undefined) return true;
  return false;
}

export const BUDGET_SPLIT_PARTS_MAX = 24;

/** Inbox category cell: legs show category + optional part count; identity never lists. */
export type BudgetInboxCategoryCell =
  | { kind: "whisper"; partCount: number }
  | { kind: "category"; category: string; partCount?: number };

export function budgetInboxCategoryCell(
  row: Pick<BudgetSplitAwareRow, "splitRole" | "category">,
  partCount: number,
): BudgetInboxCategoryCell {
  if (budgetTransactionIsSplitIdentity(row)) {
    return { kind: "whisper", partCount: Math.max(2, partCount) };
  }
  if (budgetTransactionIsSplitLeg(row) && partCount >= 2) {
    return {
      kind: "category",
      category: row.category,
      partCount: Math.max(2, partCount),
    };
  }
  return { kind: "category", category: row.category };
}

/** Open the identity sheet from a listed leg. */
export function budgetInboxEditIdentityId(
  row: Pick<BudgetSplitAwareRow, "id" | "splitRole" | "splitParentId">,
): string {
  if (budgetTransactionIsSplitLeg(row) && row.splitParentId?.trim()) {
    return row.splitParentId;
  }
  return row.id ?? "";
}

export function budgetInboxCategoryCellFromRow(
  row: Pick<BudgetSplitAwareRow, "splitRole" | "category"> & {
    splitLegCount?: number | null;
  },
): BudgetInboxCategoryCell {
  return budgetInboxCategoryCell(row, row.splitLegCount ?? 0);
}

export function budgetSplitCategorizeIsNoOp(
  row: Pick<BudgetSplitAwareRow, "splitRole">,
): boolean {
  return budgetTransactionIsSplitIdentity(row);
}

/**
 * Ask `query_actuals` must not project leftover identity.category.
 * `parts` is a projection marker — not a budget category.
 */
export function budgetSplitAskVisibleFields(
  row: Pick<BudgetSplitAwareRow, "splitRole" | "category"> & {
    splitLegCount?: number | null;
  },
): { category: string; splitPartCount?: number } {
  if (!budgetTransactionIsSplitIdentity(row)) {
    return { category: row.category };
  }
  return {
    category: "parts",
    splitPartCount: Math.max(2, row.splitLegCount ?? 0),
  };
}

export function budgetSplitCanStartNew(input: {
  enabled: boolean;
  flow?: string;
  transferPairId?: string | null;
  splitRole?: BudgetSplitRole | null;
  isTempId?: boolean;
}): boolean {
  if (!input.enabled) return false;
  if (input.isTempId) return false;
  if (budgetTransactionIsSplitLeg(input)) return false;
  if (budgetTransactionIsSplitIdentity(input)) return false;
  return budgetSplitNewSplitConflict(input) == null;
}

/** Kill-switch hides new splits; unsplit stays on identity-with-legs. */
export type BudgetSplitSheetWorkKind =
  | "split-editor"
  | "split-hydrate"
  | "unsplit-only"
  | "categorize";

export function budgetSplitSheetWorkKind(input: {
  alreadySplit: boolean;
  splitMode: boolean;
  splitHydrated: boolean;
}): BudgetSplitSheetWorkKind {
  if (input.splitMode) {
    if (input.alreadySplit && !input.splitHydrated) return "split-hydrate";
    return "split-editor";
  }
  if (input.alreadySplit) return "unsplit-only";
  return "categorize";
}

export function budgetSplitLeaveDraftAllowed(alreadySplit: boolean): boolean {
  return !alreadySplit;
}

/** All is not a license to split someone else's row. Owner/admin still need ?person=. */
export function budgetSplitActorCanWriteRow(input: {
  actorUserId?: string | null;
  rowUserId?: string | null;
  person?: string | null;
}): boolean {
  const actorUserId = input.actorUserId?.trim() ?? "";
  const rowUserId = input.rowUserId?.trim() ?? "";
  if (!actorUserId || !rowUserId) return false;
  const filter = parseHouseholdPersonFilter(input.person);
  if (rowUserId === actorUserId) {
    if (filter.kind === "person") return filter.userId === actorUserId;
    return true;
  }
  return filter.kind === "person" && filter.userId === rowUserId;
}

export type BudgetSplitEditorDraft = {
  editableParts: BudgetSplitLegDraft[];
  remainderCategory: string;
  remainderNotes: string | null;
};

export function budgetSplitFilledParts(
  parts: readonly BudgetSplitLegDraft[],
): BudgetSplitLegDraft[] {
  return parts.filter((part) => eurosToCents(part.amount) > 0);
}

export function budgetSplitDraftFromLegs(
  legs: readonly BudgetSplitLegDraft[],
): BudgetSplitEditorDraft | null {
  if (legs.length < 2) return null;
  const remainder = legs[legs.length - 1];
  if (!remainder) return null;
  return {
    editableParts: legs.slice(0, -1).map((part) => ({
      amount: part.amount,
      category: part.category,
      notes: part.notes ?? null,
    })),
    remainderCategory: remainder.category,
    remainderNotes: remainder.notes ?? null,
  };
}

export function budgetSplitInitialDraft(input: {
  identityCategory: string;
  firstPartCategory: string;
}): BudgetSplitEditorDraft {
  return {
    editableParts: [
      { amount: 0, category: input.firstPartCategory, notes: null },
    ],
    remainderCategory: input.identityCategory,
    remainderNotes: null,
  };
}

export function budgetSplitDefaultFirstPartCategory(
  identityCategory: string,
  options: readonly { value: string }[],
): string {
  const other = options.find((option) => option.value !== identityCategory);
  return other?.value ?? options[0]?.value ?? identityCategory;
}

/** A transfer is not a spending part. Fall back to the first real category. */
export function budgetSplitSpendCategory(
  category: string,
  options: readonly { value: string }[],
): string {
  if (!isBudgetAccountTransferCategory(category)) return category;
  const spend = options.find(
    (option) => !isBudgetAccountTransferCategory(option.value),
  );
  return spend?.value ?? category;
}

/**
 * Opening Aufteilen draft. A cash withdrawal keeps Kontentransfer as Rest
 * and picks a different spending category for the first part.
 */
export function budgetSplitOpeningDraft(
  identityCategory: string,
  options: readonly { value: string }[],
  allowTransferRemainder: boolean,
): BudgetSplitEditorDraft {
  const remainder = allowTransferRemainder
    ? identityCategory
    : budgetSplitSpendCategory(identityCategory, options);
  const first = budgetSplitDefaultFirstPartCategory(remainder, options);
  return budgetSplitInitialDraft({
    identityCategory: remainder,
    firstPartCategory: first,
  });
}

/** Cash still in the wallet: transfer legs, or the whole booking when unsplit. */
/**
 * Auto-category ON (Portemonnaie): the unsplit rest of an ATM withdrawal is
 * booked as system "cash_spent" instead of staying an Account transfer, so the
 * wallet = withdrawals minus everything booked as spending (rest included).
 */
export function applyCashAutoCategoryToLegs<T extends { category: string }>(
  legs: readonly T[],
): T[] {
  return legs.map((leg) =>
    isBudgetAccountTransferCategory(leg.category)
      ? { ...leg, category: BUDGET_CASH_SPENT_CATEGORY }
      : leg,
  );
}

export function cashWithdrawalUnspentEuros(
  identityAmount: number,
  legs: readonly { amount: number; category: string }[] | null,
): number {
  if (!legs) return identityAmount;
  const cents = legs.reduce((sum, leg) => {
    if (!isBudgetAccountTransferCategory(leg.category)) return sum;
    return sum + eurosToCents(leg.amount);
  }, 0);
  return centsToEuros(cents);
}

export function applyEqualBudgetSplitDraft(
  identityEuros: number,
  draft: BudgetSplitEditorDraft,
): BudgetSplitEditorDraft | null {
  const partCount = Math.max(2, draft.editableParts.length + 1);
  const amounts = equalBudgetSplitAmounts(identityEuros, partCount);
  if (!amounts) return null;
  const editableCount = partCount - 1;
  const parts = draft.editableParts.slice(0, editableCount);
  while (parts.length < editableCount) {
    const last = parts[parts.length - 1];
    parts.push({
      amount: 0,
      category: last?.category ?? draft.remainderCategory,
      notes: null,
    });
  }
  return {
    ...draft,
    editableParts: parts.map((part, index) => ({
      ...part,
      amount: amounts[index] ?? part.amount,
    })),
  };
}

/**
 * Leftover identity.category is not a filter key. Legs and unsplit rows match.
 * Pair with parent-id collection to keep the bank row visible in `?category=`.
 */
export function budgetTransactionMatchesCategoryFilter(
  row: Pick<BudgetSplitAwareRow, "splitRole" | "category">,
  category: string,
): boolean {
  if (budgetTransactionIsSplitIdentity(row)) return false;
  return row.category === category;
}

export function eurosToCents(amount: number): number {
  return Math.round(amount * 100);
}

export function centsToEuros(cents: number): number {
  return cents / 100;
}

/**
 * Equal split. Leftover cent on the remainder (last) row.
 * `87,43 / 3` → `29,14 + 29,14 + 29,15`.
 */
export function equalBudgetSplitAmounts(
  identityEuros: number,
  partCount: number,
): number[] | null {
  if (!Number.isInteger(partCount) || partCount < 2) return null;
  const total = eurosToCents(identityEuros);
  if (!Number.isFinite(total) || total <= 0) return null;
  const base = Math.floor(total / partCount);
  const leftover = total - base * partCount;
  return Array.from({ length: partCount }, (_, index) =>
    centsToEuros(base + (index === partCount - 1 ? leftover : 0)),
  );
}

/**
 * Computed remainder from editable parts. Null when remainder would be negative.
 * Zero remainder is valid only when the other parts already cover the identity.
 */
export function computeBudgetSplitRemainderEuros(
  identityEuros: number,
  otherPartEuros: readonly number[],
): number | null {
  const remainder =
    eurosToCents(identityEuros) -
    otherPartEuros.reduce((sum, part) => sum + eurosToCents(part), 0);
  if (!Number.isFinite(remainder) || remainder < 0) return null;
  return centsToEuros(remainder);
}

export type BudgetSplitLegDraft = {
  amount: number;
  category: string;
  notes?: string | null;
};

/**
 * Build the persisted leg set: editable parts + one computed remainder (dropped at 0).
 * Rejects one-leg (recategorize), negative remainder, and zero-amount legs.
 */
export function buildBudgetSplitLegs(input: {
  identityAmount: number;
  editableParts: readonly BudgetSplitLegDraft[];
  remainderCategory: string;
  remainderNotes?: string | null;
  /** Cash withdrawal only: Rest may stay Kontentransfer. */
  allowAccountTransfer?: boolean;
  /**
   * Portemonnaie auto-book only: one cash_spent leg may close the whole
   * withdrawal. Every other split still needs at least two legs.
   */
  allowSingleCashSpentLeg?: boolean;
  /**
   * Portemonnaie Ausgabe only: one real category may close the whole slip.
   * A transfer-only leg is still rejected. Partial spends stay two legs.
   */
  allowSingleSpendLeg?: boolean;
}): BudgetSplitLegDraft[] | null {
  const remainder = computeBudgetSplitRemainderEuros(
    input.identityAmount,
    input.editableParts.map((part) => part.amount),
  );
  if (remainder == null) return null;
  const legs: BudgetSplitLegDraft[] = input.editableParts.map((part) => ({
    amount: part.amount,
    category: part.category,
    notes: part.notes ?? null,
  }));
  if (eurosToCents(remainder) > 0) {
    legs.push({
      amount: remainder,
      category: input.remainderCategory,
      notes: input.remainderNotes ?? null,
    });
  }
  const singleCashSpent =
    input.allowSingleCashSpentLeg === true &&
    legs.length === 1 &&
    isBudgetCashSpentCategory(legs[0]?.category ?? "");
  const singleSpend =
    input.allowSingleSpendLeg === true &&
    legs.length === 1 &&
    !isBudgetAccountTransferCategory(legs[0]?.category ?? "");
  if (legs.length < 2 && !singleCashSpent && !singleSpend) return null;
  if (legs.some((leg) => eurosToCents(leg.amount) <= 0)) return null;
  const transferLegs = legs.filter((leg) =>
    isBudgetAccountTransferCategory(leg.category),
  );
  if (transferLegs.length === 0) return legs;
  if (!input.allowAccountTransfer) return null;
  if (transferLegs.length === legs.length) return null;
  return legs;
}

export type BudgetSplitSnapshotIssue =
  | "identity_role"
  | "identity_without_legs"
  | "too_few_legs"
  | "sum_mismatch"
  | "leg_hash_present"
  | "leg_parent_mismatch"
  | "identity_parent_set"
  | "flow_not_expense"
  | "transfer_pair"
  | "identity_fields_diverge"
  | "zero_amount_leg";

export type BudgetSplitSnapshotIdentity = {
  id: string;
  amount: number;
  flow: BudgetFlow | string;
  date: string;
  accountId: string | null;
  importHash?: string | null;
  transferPairId?: string | null;
  splitRole?: BudgetSplitRole | null;
  splitParentId?: string | null;
};

export type BudgetSplitSnapshotLeg = {
  id?: string;
  amount: number;
  flow: BudgetFlow | string;
  date: string;
  accountId: string | null;
  importHash?: string | null;
  splitRole?: BudgetSplitRole | null;
  splitParentId?: string | null;
  category: string;
};

/** Committed-group invariants. Identity with 0 legs is always an issue. */
export function budgetSplitSnapshotIssues(input: {
  identity: BudgetSplitSnapshotIdentity;
  legs: readonly BudgetSplitSnapshotLeg[];
  /** See buildBudgetSplitLegs: Portemonnaie auto-book only. */
  allowSingleCashSpentLeg?: boolean;
  /** See buildBudgetSplitLegs: Portemonnaie Ausgabe may close one slip. */
  allowSingleSpendLeg?: boolean;
}): BudgetSplitSnapshotIssue[] {
  const issues: BudgetSplitSnapshotIssue[] = [];
  const { identity, legs } = input;
  if (identity.splitRole !== "identity") issues.push("identity_role");
  if (identity.splitParentId) issues.push("identity_parent_set");
  if (identity.transferPairId?.trim()) issues.push("transfer_pair");
  if (identity.flow !== "expense") issues.push("flow_not_expense");
  if (legs.length === 0) {
    issues.push("identity_without_legs");
    return issues;
  }
  const singleCashSpent =
    input.allowSingleCashSpentLeg === true &&
    legs.length === 1 &&
    isBudgetCashSpentCategory(legs[0]?.category ?? "");
  const singleSpend =
    input.allowSingleSpendLeg === true &&
    legs.length === 1 &&
    !isBudgetAccountTransferCategory(legs[0]?.category ?? "");
  if (legs.length < 2 && !singleCashSpent && !singleSpend) {
    issues.push("too_few_legs");
  }

  let sumCents = 0;
  for (const leg of legs) {
    if (eurosToCents(leg.amount) <= 0) issues.push("zero_amount_leg");
    if (leg.importHash?.trim()) issues.push("leg_hash_present");
    if (leg.splitRole != null && leg.splitRole !== "leg") {
      issues.push("leg_parent_mismatch");
    }
    if (leg.splitParentId !== identity.id) issues.push("leg_parent_mismatch");
    if (
      leg.flow !== identity.flow ||
      leg.date !== identity.date ||
      (leg.accountId ?? null) !== (identity.accountId ?? null)
    ) {
      issues.push("identity_fields_diverge");
    }
    sumCents += eurosToCents(leg.amount);
  }
  if (sumCents !== eurosToCents(identity.amount)) issues.push("sum_mismatch");
  return [...new Set(issues)];
}

export function assertBudgetSplitGroup(input: {
  identity: BudgetSplitSnapshotIdentity;
  legs: readonly BudgetSplitSnapshotLeg[];
  allowSingleCashSpentLeg?: boolean;
  allowSingleSpendLeg?: boolean;
}): void {
  const issues = budgetSplitSnapshotIssues(input);
  if (issues.length > 0) {
    throw new Error(`budget split snapshot invalid: ${issues.join(",")}`);
  }
}
