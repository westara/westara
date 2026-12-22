import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  AMAZON_RECEIPT_SOURCE,
  parseAmazonOrderHistoryCsv,
} from "@/lib/captain/budget/budget-receipt-amazon-shared";
import { categorizeAmazonReceiptTitles } from "@/lib/captain/budget/budget-receipt-leftover";
import {
  type AmazonReceiptLineSnapshot,
  type AmazonReceiptProposal,
  amazonReceiptItemsInWindow,
  amazonReceiptLeftoverTitleWindow,
  amazonReceiptOrderWindow,
  matchAmazonReceipts,
} from "@/lib/captain/budget/budget-receipt-match-shared";
import {
  isActualsSplitEnabled,
  splitBudgetTransaction,
  unsplitBudgetTransaction,
} from "@/lib/captain/budget/budget-split";
import { budgetTransactionIsSplitLeg } from "@/lib/captain/budget/budget-split-shared";
import {
  getBudgetTransaction,
  getBudgetTransactions,
  updateBudgetTransaction,
} from "@/lib/captain/budget/budget-transactions";
import { encryptHouseholdBookField } from "@/lib/captain/crypto/household-envelope";
import {
  budgetReceiptLines,
  budgetReceiptMatches,
} from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import type { HouseholdRole } from "@/lib/household/roles-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import type {
  BudgetReceiptApplyInput,
  BudgetReceiptPreviewInput,
} from "@/lib/validations";

function assertReceiptEnabled(): void {
  if (!isActualsSplitEnabled()) {
    throw new DomainError("RECEIPT_DISABLED", { httpStatus: 409 });
  }
}

function throwIfCannotWriteReceipt(input: {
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

function matchSourceHash(lines: readonly AmazonReceiptLineSnapshot[]): string {
  return `amazonoh:${[...lines.map((line) => line.sourceHash)].sort().join(",")}`;
}

export async function previewAmazonReceiptMatch(
  actorUserId: string,
  input: BudgetReceiptPreviewInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ proposals: AmazonReceiptProposal[] }> {
  assertReceiptEnabled();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.role === "viewer") {
    throw new HouseholdWriteAccessError();
  }
  const parsed = parseAmazonOrderHistoryCsv(input.csvText);
  if (!parsed.ok) {
    throw new DomainError(
      parsed.error === "empty" ? "RECEIPT_EMPTY" : "RECEIPT_NOT_AMAZON",
      { httpStatus: 400 },
    );
  }
  let bookings: Awaited<ReturnType<typeof getBudgetTransactions>>;
  if (input.identityId) {
    const row = await getBudgetTransaction(
      actorUserId,
      input.identityId,
      personFilter,
    );
    bookings = row ? [row] : [];
  } else {
    if (input.year == null) {
      throw new DomainError("INVALID_DATE", { httpStatus: 400 });
    }
    bookings =
      input.month == null
        ? await getBudgetTransactions(
            actorUserId,
            {
              from: `${input.year}-01-01`,
              toExclusive: `${input.year + 1}-01-01`,
            },
            personFilter,
          )
        : await getBudgetTransactions(
            actorUserId,
            { year: input.year, month: input.month },
            personFilter,
          );
  }
  if (input.identityId && bookings.length === 0) {
    throw new DomainError("ENTRY_NOT_FOUND", { httpStatus: 404 });
  }
  if (input.identityId) {
    const row = bookings[0];
    if (row && budgetTransactionIsSplitLeg(row)) {
      throw new DomainError("SPLIT_NOT_IDENTITY", { httpStatus: 409 });
    }
    throwIfCannotWriteReceipt({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      filter: scope.filter,
      rowUserId: row?.userId ?? "",
    });
  } else {
    bookings = bookings.filter(
      (row) =>
        Boolean(row.userId) &&
        canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: row.userId ?? "",
          filter: scope.filter,
        }),
    );
  }
  const asOfDate = bookings[0]?.date ?? new Date().toISOString().slice(0, 10);
  const windowItems = amazonReceiptItemsInWindow(
    parsed.items,
    amazonReceiptOrderWindow({ bookings, asOfDate }),
  );
  const titleCategory = await categorizeAmazonReceiptTitles(
    actorUserId,
    windowItems,
    personFilter,
    amazonReceiptLeftoverTitleWindow(bookings),
  );
  const result = matchAmazonReceipts({
    items: windowItems,
    bookings,
    asOfDate,
    categorizeTitle: (_title, sourceHash) =>
      titleCategory.get(sourceHash) ?? "Other",
  });
  if (input.identityId) {
    const proposal = result.proposals.find(
      (row) => row.identityId === input.identityId,
    );
    if (!proposal) {
      throw new DomainError("RECEIPT_NO_MATCH", { httpStatus: 409 });
    }
    return { proposals: [proposal] };
  }
  if (result.proposals.length === 0) {
    throw new DomainError("RECEIPT_NO_MATCH", { httpStatus: 409 });
  }
  return { proposals: result.proposals };
}

export async function commitAmazonReceiptEvidence(
  actorUserId: string,
  identityId: string,
  lines: readonly AmazonReceiptLineSnapshot[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  if (lines.length === 0) return;
  assertReceiptEnabled();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const identity = await getBudgetTransaction(
    actorUserId,
    identityId,
    personFilter,
  );
  if (!identity?.userId) {
    throw new DomainError("ENTRY_NOT_FOUND", { httpStatus: 404 });
  }
  throwIfCannotWriteReceipt({
    actorUserId: scope.actorUserId,
    actorRole: scope.role,
    filter: scope.filter,
    rowUserId: identity.userId,
  });
  const ownerUserId = identity.userId;
  const householdId = scope.householdId;
  await withHouseholdLedgerWrite(scope, async (db) => {
    const [match] = await db
      .insert(budgetReceiptMatches)
      .values({
        userId: ownerUserId,
        identityId,
        source: AMAZON_RECEIPT_SOURCE,
        sourceHash: matchSourceHash(lines).slice(0, 500),
      })
      .onConflictDoNothing()
      .returning({
        id: budgetReceiptMatches.id,
        userId: budgetReceiptMatches.userId,
      });
    if (!match) return;
    const sealed = await Promise.all(
      lines.map(async (line) => ({
        matchId: match.id,
        userId: match.userId,
        orderId: line.orderId || null,
        orderDate: line.orderDate || null,
        asin: line.asin || null,
        title: householdId
          ? ((await encryptHouseholdBookField(householdId, line.title)) ??
            line.title)
          : line.title,
        quantity: String(line.quantity),
        amount: String(line.amount),
        status: line.status || null,
        sourceHash: line.sourceHash,
      })),
    );
    if (sealed.length > 0) {
      await db.insert(budgetReceiptLines).values(sealed);
    }
  });
  logger.info("budget.receipt.commit", {
    userId: actorUserId,
    identityId,
    lineCount: lines.length,
  });
  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_tx.receipt",
    entityType: "budget_transaction",
    entityId: identityId,
    metadata: { lineCount: lines.length, source: AMAZON_RECEIPT_SOURCE },
  });
}

export async function applyAmazonReceiptProposal(
  actorUserId: string,
  input: BudgetReceiptApplyInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<
  Omit<AmazonReceiptProposal, "payee" | "date" | "amount" | "coverage"> & {
    identityId: string;
  }
> {
  assertReceiptEnabled();
  const existing = await getBudgetTransaction(
    actorUserId,
    input.identityId,
    personFilter,
  );
  if (!existing) {
    throw new DomainError("ENTRY_NOT_FOUND", { httpStatus: 404 });
  }
  if (budgetTransactionIsSplitLeg(existing)) {
    throw new DomainError("SPLIT_NOT_IDENTITY", { httpStatus: 409 });
  }
  let splitApplied = false;
  const previousCategory = existing.category;
  try {
    if (input.kind === "recategorize") {
      await updateBudgetTransaction(
        actorUserId,
        input.identityId,
        { category: input.remainderCategory },
        personFilter,
      );
    } else {
      await splitBudgetTransaction(
        actorUserId,
        input.identityId,
        {
          parts: input.parts,
          remainderCategory: input.remainderCategory,
          remainderNotes: input.remainderNotes,
          mode: "replace",
        },
        personFilter,
      );
      splitApplied = true;
    }
    await commitAmazonReceiptEvidence(
      actorUserId,
      input.identityId,
      input.lines,
      personFilter,
    );
  } catch (error) {
    if (splitApplied) {
      await unsplitBudgetTransaction(
        actorUserId,
        input.identityId,
        personFilter,
      ).catch(() => undefined);
    } else if (input.kind === "recategorize") {
      await updateBudgetTransaction(
        actorUserId,
        input.identityId,
        { category: previousCategory },
        personFilter,
      ).catch(() => undefined);
    }
    throw error;
  }
  return {
    identityId: input.identityId,
    kind: input.kind,
    parts: input.parts.map((part) => ({
      amount: part.amount,
      category: part.category,
      notes: part.notes ?? null,
    })),
    remainderCategory: input.remainderCategory,
    remainderNotes: input.remainderNotes ?? null,
    itemSourceHashes: input.lines.map((line) => line.sourceHash),
    lines: input.lines,
  };
}
