import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { normalizeBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetRuleRow,
  isBudgetRuleSource,
  normalizeBudgetRuleDisplayPayee,
} from "@/lib/captain/budget/budget-rules-shared";
import { unusedRuleInsertValues } from "@/lib/captain/budget/budget-rules-unused-restore-shared";
import { budgetRules } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import type { BudgetRuleUnusedRestoreInput } from "@/lib/validations";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapRestoredRule(row: {
  id: string;
  payeeContains: string;
  amountMin: string | number | null;
  amountMax: string | number | null;
  displayPayee: string | null;
  destinationAccountId: string | null;
  linkedContractId: string | null;
  category: string;
  flow: string;
  priority: number;
  source: string | null;
  lastAppliedAt: Date | null;
  createdAt: Date;
}): BudgetRuleRow {
  const flow = row.flow === "income" ? "income" : "expense";
  return {
    id: row.id,
    payeeContains: row.payeeContains,
    amountMin: num(row.amountMin),
    amountMax: num(row.amountMax),
    displayPayee: normalizeBudgetRuleDisplayPayee(row.displayPayee),
    destinationAccountId: row.destinationAccountId,
    linkedContractId: row.linkedContractId,
    category: normalizeBudgetCategory(row.category, flow),
    flow,
    priority: row.priority,
    source: isBudgetRuleSource(row.source) ? row.source : null,
    lastAppliedAt: row.lastAppliedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Insert the deleted rule again. Does not read or write bookings. */
export async function restoreUnusedBudgetRule(
  actorUserId: string,
  input: BudgetRuleUnusedRestoreInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<BudgetRuleRow> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: userId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }

  const values = unusedRuleInsertValues(userId, {
    id: input.id,
    payeeContains: input.payeeContains,
    amountMin: input.amountMin ?? null,
    amountMax: input.amountMax ?? null,
    displayPayee: input.displayPayee ?? null,
    destinationAccountId: input.destinationAccountId,
    linkedContractId: input.linkedContractId,
    category: input.category,
    flow: input.flow,
    priority: input.priority,
    source: input.source,
    createdAt: input.createdAt,
    lastAppliedAt: input.lastAppliedAt,
  });
  let row: BudgetRuleRow;
  try {
    row = await withHouseholdLedgerWrite(scope, async (db) => {
      const [inserted] = await db
        .insert(budgetRules)
        .values(values)
        .returning();
      if (!inserted) throw new Error("INSERT_FAILED");
      return mapRestoredRule(inserted);
    });
  } catch (err) {
    if (isPostgresUniqueViolation(err)) {
      throw new DomainError("RULE_DUPLICATE", { httpStatus: 409 });
    }
    throw err;
  }

  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_rule.create",
    entityType: "budget_rule",
    entityId: row.id,
    metadata: {
      category: row.category,
      flow: row.flow,
      priority: row.priority,
      dataUserId: userId,
      restored: true,
    },
  });
  return row;
}
