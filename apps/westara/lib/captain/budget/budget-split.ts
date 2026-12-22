import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { planCashAutoBookParts } from "@/lib/captain/budget/budget-cash-auto-book-shared";
import {
  cashSplitHandParts,
  cashSplitStepsForWrite,
  cashSplitUndoPlan,
  isCashSplitHandCategory,
} from "@/lib/captain/budget/budget-cash-split-stack-shared";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import { refreshSplitWalletHoldings } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { syncCashWithdrawalTinBalance } from "@/lib/captain/budget/budget-cash-withdrawal";
import { isCashWithdrawalSplitSource } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  BUDGET_CASH_SPENT_CATEGORY,
  isAllowedBudgetCategory,
  isBudgetAccountTransferCategory,
  isBudgetCashSpentCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { getBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories";
import {
  applyCashAutoCategoryToLegs,
  assertBudgetSplitGroup,
  budgetSplitNewSplitConflict,
  budgetSplitRoleOf,
  budgetTransactionIsSplitIdentity,
  budgetTransactionIsSplitLeg,
  buildBudgetSplitLegs,
  cashWithdrawalUnspentEuros,
  parseActualsSplitEnabled,
} from "@/lib/captain/budget/budget-split-shared";
import {
  budgetTxNum,
  mapBudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-map-shared";
import { rollupForTransaction } from "@/lib/captain/budget/budget-transactions-rollup";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { loadCashWalletSettings } from "@/lib/captain/budget/cash-wallet-settings";
import {
  loadAccountBookHouseholdIdMap,
  revealBudgetTransactionRows,
  sealBudgetBookFields,
} from "@/lib/captain/crypto/household-envelope";
import type { CaptainDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  type HouseholdLedgerScope,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import type { HouseholdRole } from "@/lib/household/roles-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import type { BudgetTransactionSplitInput } from "@/lib/validations";

export { attachBudgetSplitLegCounts } from "@/lib/captain/budget/budget-split-leg-counts";

export function isActualsSplitEnabled(): boolean {
  return parseActualsSplitEnabled(process.env.ACTUALS_SPLIT_ENABLED);
}

export type BudgetSplitPersistResult = {
  identity: BudgetTransactionRow;
  legs: BudgetTransactionRow[];
};

type SplitRow = typeof budgetTransactions.$inferSelect;

function flowOf(row: { flow: string }): "income" | "expense" {
  return row.flow === "income" ? "income" : "expense";
}

function requireSplitIdentityRow<T>(row: T | null | undefined): T {
  if (!row) {
    throw new DomainError("SPLIT_IDENTITY_MISSING", { httpStatus: 500 });
  }
  return row;
}

function splitLegOrder() {
  return [
    asc(budgetTransactions.createdAt),
    asc(budgetTransactions.id),
  ] as const;
}

async function selectSplitLegs(
  db: CaptainDb,
  userId: string,
  identityId: string,
): Promise<SplitRow[]> {
  return db
    .select()
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        eq(budgetTransactions.splitParentId, identityId),
      ),
    )
    .orderBy(...splitLegOrder());
}

function throwIfCannotWrite(input: {
  actorUserId: string;
  actorRole: HouseholdRole;
  filter: HouseholdPersonFilter;
  rowUserId: string;
}): void {
  if (input.actorRole === "viewer") {
    throw new HouseholdWriteAccessError();
  }
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      rowUserId: input.rowUserId,
      filter: input.filter,
    })
  ) {
    throw new DomainError("SPLIT_OTHER_MEMBER", { httpStatus: 409 });
  }
}

/** Payee columns are sealed. Cash detection needs the captain's text. */
async function revealedBookingText(existing: {
  accountId: string | null;
  payee: string | null;
  bankPayee: string | null;
}): Promise<{ payee: string | null; bankPayee: string | null }> {
  const [revealed] = await revealBudgetTransactionRows([
    {
      accountId: existing.accountId,
      payee: existing.payee,
      bankPayee: existing.bankPayee,
    },
  ]);
  return {
    payee: revealed?.payee ?? existing.payee,
    bankPayee: revealed?.bankPayee ?? existing.bankPayee,
  };
}

async function mapSplitRows(rows: SplitRow[]): Promise<BudgetTransactionRow[]> {
  const revealed = await revealBudgetTransactionRows(
    rows.map((row) => ({ ...row, date: String(row.date) })),
  );
  return revealed.map((row) => mapBudgetTransactionRow(row));
}

function withSplitLegCount(
  identity: BudgetTransactionRow,
  legs: BudgetTransactionRow[],
): BudgetTransactionRow {
  return {
    ...identity,
    splitLegCount: legs.length,
    splitLegCategories: Array.from(
      new Set(legs.map((leg) => leg.category).filter(Boolean)),
    ),
  };
}

export async function getBudgetSplitGroup(
  actorUserId: string,
  identityId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetSplitPersistResult | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, identityId),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!existing) return null;
    if (
      budgetTransactionIsSplitLeg({
        splitRole: budgetSplitRoleOf(existing.splitRole),
      })
    ) {
      throw new DomainError("SPLIT_NOT_IDENTITY", { httpStatus: 409 });
    }
    const legs = budgetTransactionIsSplitIdentity({
      splitRole: budgetSplitRoleOf(existing.splitRole),
    })
      ? await selectSplitLegs(db, existing.userId, identityId)
      : [];
    const mapped = await mapSplitRows([existing, ...legs]);
    const identity = mapped.find((row) => row.id === identityId);
    if (!identity) return null;
    const mappedLegs = mapped
      .filter((row) => row.id !== identityId)
      .toSorted(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      );
    return {
      identity: withSplitLegCount(identity, mappedLegs),
      legs: mappedLegs,
    };
  });
}

async function rollupBuckets(
  db: CaptainDb,
  userId: string,
  buckets: readonly {
    date: string;
    category: string;
    flow: string;
  }[],
): Promise<void> {
  const seen = new Set<string>();
  for (const bucket of buckets) {
    const flow = flowOf(bucket);
    const key = `${bucket.date}|${bucket.category}|${flow}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await rollupForTransaction(db, userId, bucket.date, bucket.category, flow);
  }
}

export type CashStackUndoOutcome = {
  undone: "none" | "unsplit" | "step";
  linesLeft: number;
};

export type SplitBudgetTransactionOptions = {
  planCashAutoFromOpenAmount?: number;
  /** Undo writes the previous remainder back. Do not rewrite it to cash_spent. */
  skipCashAutoCategory?: boolean;
  /** Sheet append/replace: store cash_split_steps in this same transaction. */
  recordCashStack?: boolean;
  /** Undo the last cash stack step under the identity row lock. */
  undoCashStack?: boolean;
  cashStackOutcome?: CashStackUndoOutcome;
  /**
   * Ausgabe: one real category may close an ATM slip. The unspent rest stays
   * Kontentransfer because skipCashAutoCategory is set on that path.
   */
  allowSingleSpendLeg?: boolean;
};

export async function splitBudgetTransaction(
  actorUserId: string,
  identityId: string,
  input: BudgetTransactionSplitInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  options?: SplitBudgetTransactionOptions,
): Promise<BudgetSplitPersistResult> {
  if (!isActualsSplitEnabled()) {
    throw new DomainError("SPLIT_DISABLED", { httpStatus: 409 });
  }
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const result = await withHouseholdLedgerWrite(scope, (db) =>
    splitBudgetTransactionInDb(
      db,
      scope,
      actorUserId,
      identityId,
      input,
      options,
    ),
  );
  if (!result) {
    throw new DomainError("ENTRY_NOT_FOUND", { httpStatus: 404 });
  }
  if (options?.cashStackOutcome?.undone === "none") {
    return result;
  }
  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_tx.split",
    entityType: "budget_transaction",
    entityId: result.identity.id,
    metadata: {
      category: result.identity.category,
      flow: result.identity.flow,
      legCount: result.legs.length,
    },
  });
  logger.info("budget.tx.split", {
    userId: actorUserId,
    identityId,
    category: result.identity.category,
    flow: result.identity.flow,
    legs: result.legs.length,
  });
  return result;
}

/**
 * The split inside an existing transaction. Callers that must hold a lock
 * across the split and another write (the Portemonnaie spend) join them
 * here, so the lock spans both.
 */
export async function splitBudgetTransactionInDb(
  db: CaptainDb,
  scope: HouseholdLedgerScope,
  _actorUserId: string,
  identityId: string,
  input: BudgetTransactionSplitInput,
  options?: SplitBudgetTransactionOptions,
): Promise<BudgetSplitPersistResult | null> {
  {
    const [existing] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, identityId),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1)
      .for("update");
    if (!existing) return null;
    throwIfCannotWrite({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      filter: scope.filter,
      rowUserId: existing.userId,
    });
    if (
      budgetTransactionIsSplitLeg({
        splitRole: budgetSplitRoleOf(existing.splitRole),
      })
    ) {
      throw new DomainError("SPLIT_NOT_IDENTITY", { httpStatus: 409 });
    }
    const conflict = budgetSplitNewSplitConflict({
      flow: flowOf(existing),
      transferPairId: existing.transferPairId,
    });
    if (conflict === "transfer_pair") {
      throw new DomainError("SPLIT_TRANSFER_PAIR", { httpStatus: 409 });
    }
    if (conflict === "not_expense") {
      throw new DomainError("SPLIT_NOT_EXPENSE", { httpStatus: 409 });
    }
    if (!existing.accountId) {
      throw new DomainError("ACCOUNT_REQUIRED");
    }
    await assertCashWalletWriteAllowed(db, {
      actorUserId: scope.actorUserId,
      personFilter: scope.filter,
      memberUserIds: scope.memberUserIds,
      accountId: existing.accountId,
    });

    const userId = existing.userId;
    const custom = await getBudgetCustomCategories(userId);
    const flow = flowOf(existing);
    const identityAmount = budgetTxNum(existing.amount) ?? 0;
    const bookingText = await revealedBookingText(existing);
    const cashSplit = isCashWithdrawalSplitSource(
      bookingText.payee,
      bookingText.bankPayee,
    );
    // Lock held: re-read legs here so auto-book cannot overwrite a concurrent
    // manual Aufteilen planned from a stale outside read.
    const lockedLegs = await selectSplitLegs(db, userId, identityId);
    const lockedHand = cashSplitHandParts(
      lockedLegs.map((leg) => ({
        amount: budgetTxNum(leg.amount) ?? 0,
        category: String(leg.category ?? ""),
        notes: leg.notes ?? null,
      })),
    );
    let activeInput = input;
    let skipCashAutoCategory = options?.skipCashAutoCategory === true;
    let stackSteps: number[] | null | undefined;
    if (options?.undoCashStack && cashSplit) {
      const plan = cashSplitUndoPlan(
        existing.cashSplitSteps,
        lockedHand.length,
      );
      if (plan.kind === "none") {
        if (options.cashStackOutcome) {
          options.cashStackOutcome.undone = "none";
          options.cashStackOutcome.linesLeft = 0;
        }
        const mapped = await mapSplitRows([existing, ...lockedLegs]);
        const identity = requireSplitIdentityRow(
          mapped.find((row) => row.id === identityId),
        );
        const mappedLegs = mapped.filter((row) => row.id !== identityId);
        return {
          identity: withSplitLegCount(identity, mappedLegs),
          legs: mappedLegs,
        };
      }
      if (plan.kind === "unsplit") {
        await db
          .delete(budgetTransactions)
          .where(
            and(
              eq(budgetTransactions.userId, userId),
              eq(budgetTransactions.splitParentId, identityId),
            ),
          );
        const [identityFetched] = await db
          .update(budgetTransactions)
          .set({
            splitRole: null,
            splitParentId: null,
            cashSplitSteps: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(budgetTransactions.id, identityId),
              eq(budgetTransactions.userId, userId),
            ),
          )
          .returning();
        const identityRow = requireSplitIdentityRow(identityFetched);
        await rollupBuckets(db, userId, [
          {
            date: String(existing.date),
            category: existing.category,
            flow,
          },
          ...lockedLegs.map((leg) => ({
            date: String(leg.date),
            category: leg.category,
            flow: flowOf(leg),
          })),
        ]);
        await syncCashWithdrawalTinBalance(
          db,
          userId,
          {
            id: existing.id,
            amount: identityAmount,
            date: String(existing.date),
            payee: bookingText.payee,
            bankPayee: bookingText.bankPayee,
            accountId: existing.accountId,
          },
          cashWithdrawalUnspentEuros(identityAmount, null),
        );
        await refreshSplitWalletHoldings(
          db,
          userId,
          existing.id,
          existing.accountId,
          bookingText,
        );
        if (options.cashStackOutcome) {
          options.cashStackOutcome.undone = "unsplit";
          options.cashStackOutcome.linesLeft = 0;
        }
        const [row] = await mapSplitRows([identityRow]);
        const identity = requireSplitIdentityRow(row);
        return { identity: withSplitLegCount(identity, []), legs: [] };
      }
      if (plan.kind === "restore-auto") {
        activeInput = {
          mode: "replace",
          parts: [
            {
              amount: identityAmount,
              category: BUDGET_CASH_SPENT_CATEGORY,
              notes: null,
            },
          ],
          remainderCategory: BUDGET_CASH_SPENT_CATEGORY,
        };
        skipCashAutoCategory = true;
        stackSteps = null;
        if (options.cashStackOutcome) {
          options.cashStackOutcome.undone = "step";
          options.cashStackOutcome.linesLeft = 0;
        }
      } else {
        activeInput = {
          mode: "replace",
          parts: lockedHand.slice(0, plan.keep),
          remainderCategory:
            plan.remainder === "cash_spent"
              ? BUDGET_CASH_SPENT_CATEGORY
              : BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        };
        skipCashAutoCategory = true;
        stackSteps = plan.steps.length > 0 ? plan.steps : null;
        if (options.cashStackOutcome) {
          options.cashStackOutcome.undone = "step";
          options.cashStackOutcome.linesLeft = plan.keep;
        }
      }
    }
    const openAuto = options?.planCashAutoFromOpenAmount;
    const plannedAuto =
      openAuto != null
        ? planCashAutoBookParts(
            openAuto,
            lockedLegs.map((leg) => ({
              amount: budgetTxNum(leg.amount) ?? 0,
              category: String(leg.category ?? ""),
              notes: leg.notes ?? null,
            })),
          )
        : null;
    if (openAuto != null && !plannedAuto) return null;
    // Only the Portemonnaie auto-book path may close a withdrawal with a
    // single cash_spent leg; manual splits keep the two-leg minimum.
    // Undo of a pure auto-book restores that one cash_spent leg.
    const allowSingleCashSpentLeg =
      (openAuto != null && cashSplit) ||
      (options?.undoCashStack === true &&
        activeInput.parts.length === 1 &&
        isBudgetCashSpentCategory(activeInput.parts[0]?.category ?? ""));
    const allowSingleSpendLeg = options?.allowSingleSpendLeg === true;
    // S0 hotfix: a cash sheet sends only the new lines. Keep the earlier
    // non-remainder legs unless the caller explicitly replaces the split.
    const mode =
      activeInput.mode ??
      (cashSplit && lockedLegs.length > 0 ? "append" : "replace");
    const keptParts =
      plannedAuto == null && mode === "append" && lockedLegs.length > 0
        ? (await mapSplitRows(lockedLegs))
            .filter((leg) => !isBudgetAccountTransferCategory(leg.category))
            .map((leg) => ({
              amount: Math.abs(leg.amount),
              category: leg.category,
              notes: leg.notes ?? null,
            }))
        : [];
    const requestedParts = plannedAuto ?? [...keptParts, ...activeInput.parts];
    const editableParts = requestedParts.map((part) => ({
      amount: part.amount,
      category: normalizeBudgetCategory(part.category, flow),
      notes: part.notes ?? null,
    }));
    const built = buildBudgetSplitLegs({
      identityAmount,
      editableParts,
      remainderCategory: normalizeBudgetCategory(
        activeInput.remainderCategory,
        flow,
      ),
      remainderNotes: activeInput.remainderNotes ?? null,
      allowAccountTransfer: cashSplit,
      allowSingleCashSpentLeg,
      allowSingleSpendLeg,
    });
    if (!built) {
      throw new DomainError("SPLIT_INVALID");
    }
    // Portemonnaie auto-category (0171): the ATM rest is cash spent, not a
    // transfer that stays in the wallet. Forward-only: undo skips this so
    // the previous Kontentransfer remainder is written back.
    const autoCashSpent =
      !skipCashAutoCategory &&
      cashSplit &&
      flow === "expense" &&
      (await loadCashWalletSettings(db, userId)).autoCategory;
    const drafts = autoCashSpent ? applyCashAutoCategoryToLegs(built) : built;
    if (options?.recordCashStack && stackSteps === undefined) {
      const priorAutoBook =
        lockedHand.length === 0 &&
        lockedLegs.some((leg) =>
          isBudgetCashSpentCategory(String(leg.category ?? "")),
        );
      stackSteps = cashSplitStepsForWrite({
        mode: activeInput.mode === "replace" ? "replace" : "append",
        steps: existing.cashSplitSteps,
        handLinesBefore: lockedHand.length,
        handLinesAfter: drafts.filter((draft) =>
          isCashSplitHandCategory(draft.category),
        ).length,
        priorAutoBook,
      });
    }
    for (const draft of drafts) {
      if (!isAllowedBudgetCategory(draft.category, flow, custom)) {
        throw new DomainError("INVALID_CATEGORY");
      }
    }

    const oldLegs = lockedLegs;

    assertBudgetSplitGroup({
      allowSingleCashSpentLeg,
      allowSingleSpendLeg,
      identity: {
        id: existing.id,
        amount: budgetTxNum(existing.amount) ?? 0,
        flow,
        date: String(existing.date),
        accountId: existing.accountId,
        importHash: existing.importHash,
        transferPairId: existing.transferPairId,
        splitRole: "identity",
        splitParentId: null,
      },
      legs: drafts.map((draft) => ({
        amount: draft.amount,
        flow,
        date: String(existing.date),
        accountId: existing.accountId,
        importHash: null,
        splitRole: "leg",
        splitParentId: existing.id,
        category: draft.category,
      })),
    });

    await db
      .update(budgetTransactions)
      .set({
        splitRole: "identity",
        splitParentId: null,
        updatedAt: new Date(),
        ...(stackSteps !== undefined
          ? {
              cashSplitSteps:
                stackSteps == null || stackSteps.length === 0
                  ? null
                  : [...stackSteps],
            }
          : {}),
      })
      .where(
        and(
          eq(budgetTransactions.id, identityId),
          eq(budgetTransactions.userId, userId),
        ),
      );

    if (oldLegs.length > 0) {
      await db
        .delete(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            eq(budgetTransactions.splitParentId, identityId),
          ),
        );
    }

    const insertedAt = Date.now();
    const bookHouseholdId = existing.accountId
      ? ((await loadAccountBookHouseholdIdMap([existing.accountId])).get(
          existing.accountId,
        ) ?? null)
      : null;
    const sealedNotes = await Promise.all(
      drafts.map(async (draft) => {
        const sealed = await sealBudgetBookFields(bookHouseholdId, {
          notes: draft.notes ?? null,
        });
        return sealed.notes ?? null;
      }),
    );
    const inserted = await db
      .insert(budgetTransactions)
      .values(
        drafts.map((draft, index) => ({
          // Postgres now() is per-transaction; stagger so remainder stays last.
          userId,
          accountId: existing.accountId,
          date: String(existing.date),
          payee: existing.payee,
          bankPayee: existing.bankPayee,
          amount: String(draft.amount),
          flow,
          category: draft.category,
          notes: sealedNotes[index] ?? null,
          importHash: null,
          importNote: existing.importNote,
          cleared: false,
          splitRole: "leg" as const,
          splitParentId: identityId,
          createdAt: new Date(insertedAt + index),
        })),
      )
      .returning();

    const [identityFetched] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, identityId),
          eq(budgetTransactions.userId, userId),
        ),
      )
      .limit(1);
    const identityRow = requireSplitIdentityRow(identityFetched);

    assertBudgetSplitGroup({
      allowSingleCashSpentLeg,
      allowSingleSpendLeg,
      identity: {
        id: identityRow.id,
        amount: budgetTxNum(identityRow.amount) ?? 0,
        flow: flowOf(identityRow),
        date: String(identityRow.date),
        accountId: identityRow.accountId,
        importHash: identityRow.importHash,
        transferPairId: identityRow.transferPairId,
        splitRole: budgetSplitRoleOf(identityRow.splitRole),
        splitParentId: identityRow.splitParentId,
      },
      legs: inserted.map((leg) => ({
        id: leg.id,
        amount: budgetTxNum(leg.amount) ?? 0,
        flow: flowOf(leg),
        date: String(leg.date),
        accountId: leg.accountId,
        importHash: leg.importHash,
        splitRole: budgetSplitRoleOf(leg.splitRole),
        splitParentId: leg.splitParentId,
        category: leg.category,
      })),
    });

    await rollupBuckets(db, userId, [
      {
        date: String(existing.date),
        category: existing.category,
        flow,
      },
      ...oldLegs.map((leg) => ({
        date: String(leg.date),
        category: leg.category,
        flow: flowOf(leg),
      })),
      ...inserted.map((leg) => ({
        date: String(leg.date),
        category: leg.category,
        flow: flowOf(leg),
      })),
    ]);

    const mapped = await mapSplitRows([identityRow, ...inserted]);
    const identity = requireSplitIdentityRow(
      mapped.find((row) => row.id === identityId),
    );
    const mappedLegs = mapped
      .filter((row) => row.id !== identityId)
      .toSorted(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      );
    await syncCashWithdrawalTinBalance(
      db,
      userId,
      {
        id: existing.id,
        amount: identityAmount,
        date: String(existing.date),
        payee: bookingText.payee,
        bankPayee: bookingText.bankPayee,
        accountId: existing.accountId,
      },
      cashWithdrawalUnspentEuros(identityAmount, drafts),
    );
    await refreshSplitWalletHoldings(
      db,
      userId,
      existing.id,
      existing.accountId,
      bookingText,
    );
    return {
      identity: withSplitLegCount(identity, mappedLegs),
      legs: mappedLegs,
    };
  }
}

export async function unsplitBudgetTransaction(
  actorUserId: string,
  identityId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const mapped = await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, identityId),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!existing) return null;
    throwIfCannotWrite({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      filter: scope.filter,
      rowUserId: existing.userId,
    });
    if (
      budgetTransactionIsSplitLeg({
        splitRole: budgetSplitRoleOf(existing.splitRole),
      })
    ) {
      throw new DomainError("SPLIT_NOT_IDENTITY", { httpStatus: 409 });
    }
    if (
      !budgetTransactionIsSplitIdentity({
        splitRole: budgetSplitRoleOf(existing.splitRole),
      })
    ) {
      throw new DomainError("SPLIT_NOT_SPLIT", { httpStatus: 409 });
    }

    const userId = existing.userId;
    const oldLegs = await selectSplitLegs(db, userId, identityId);

    await db
      .delete(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.splitParentId, identityId),
        ),
      );

    const [identityFetched] = await db
      .update(budgetTransactions)
      .set({
        splitRole: null,
        splitParentId: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(budgetTransactions.id, identityId),
          eq(budgetTransactions.userId, userId),
        ),
      )
      .returning();
    const identityRow = requireSplitIdentityRow(identityFetched);

    await rollupBuckets(db, userId, [
      {
        date: String(existing.date),
        category: existing.category,
        flow: flowOf(existing),
      },
      ...oldLegs.map((leg) => ({
        date: String(leg.date),
        category: leg.category,
        flow: flowOf(leg),
      })),
    ]);

    const [row] = await mapSplitRows([identityRow]);
    const fullAmount = budgetTxNum(existing.amount) ?? 0;
    const bookingText = await revealedBookingText(existing);
    await syncCashWithdrawalTinBalance(
      db,
      userId,
      {
        id: existing.id,
        amount: fullAmount,
        date: String(existing.date),
        payee: bookingText.payee,
        bankPayee: bookingText.bankPayee,
        accountId: existing.accountId,
      },
      cashWithdrawalUnspentEuros(fullAmount, null),
    );
    await refreshSplitWalletHoldings(
      db,
      userId,
      existing.id,
      existing.accountId,
      bookingText,
    );
    return row ?? null;
  });

  if (!mapped) {
    throw new DomainError("ENTRY_NOT_FOUND", { httpStatus: 404 });
  }

  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_tx.unsplit",
    entityType: "budget_transaction",
    entityId: mapped.id,
    metadata: {
      category: mapped.category,
      flow: mapped.flow,
    },
  });
  logger.info("budget.tx.unsplit", {
    userId: actorUserId,
    identityId: mapped.id,
  });
  return mapped;
}
