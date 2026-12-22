import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { normalizeRulePattern } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import type { BudgetRuleCandidate } from "@/lib/captain/budget/budget-rules-shared";
import {
  mergeStarterBudgetRulesOffered,
  normalizeStarterBudgetRulesOffered,
  planStarterBudgetRules,
  type StarterBudgetRulesMode,
} from "@/lib/captain/budget/budget-rules-starter-shared";
import { ensureCaptainProfileShell } from "@/lib/captain/profile/ensure-captain-profile";
import type { CaptainDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import { accounts, budgetRules } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

/** Partial unique index predicate — must match domain-schema / migration 0152. */
const BUDGET_RULES_ACTIVE_PATTERN_WHERE = sql`${budgetRules.superseded} = false AND ${budgetRules.normalizedPattern} is not null AND char_length(${budgetRules.normalizedPattern}) > 0`;

/** Serialize starter seeding per user inside the ledger write transaction. */
async function lockStarterBudgetRulesSeed(
  db: CaptainDb,
  userId: string,
): Promise<void> {
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`budget-rules-starter:${userId}`}))`,
  );
}

export type EnsureStarterBudgetRulesResult = {
  created: number;
  transferCreated: number;
  categoryCreated: number;
};

const EMPTY_STARTER: EnsureStarterBudgetRulesResult = {
  created: 0,
  transferCreated: 0,
  categoryCreated: 0,
};

export async function ensureStarterBudgetRules(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
  mode: StarterBudgetRulesMode = "bank_ingest",
): Promise<EnsureStarterBudgetRulesResult> {
  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
    const userId = assertLedgerWriteUserId(scope);
    await ensureCaptainProfileShell(userId);

    const result = await withHouseholdLedgerWrite(scope, async (db) => {
      await lockStarterBudgetRulesSeed(db, userId);

      const [settingsRow] = await db
        .select({ offered: userSettings.budgetRulesStarterOffered })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      const offered = normalizeStarterBudgetRulesOffered(settingsRow?.offered);

      const [accountRows, ruleRows] = await Promise.all([
        db
          .select({
            name: accounts.name,
            accountType: accounts.accountType,
            isActive: accounts.isActive,
          })
          .from(accounts)
          .where(eq(accounts.userId, userId)),
        db
          .select({
            payeeContains: budgetRules.payeeContains,
            amountMin: budgetRules.amountMin,
            amountMax: budgetRules.amountMax,
            category: budgetRules.category,
            flow: budgetRules.flow,
          })
          .from(budgetRules)
          .where(
            and(
              ledgerUserIdPredicate(budgetRules.userId, [userId]),
              eq(budgetRules.superseded, false),
            ),
          ),
      ]);

      const existingRules: BudgetRuleCandidate[] = ruleRows.map((row) => ({
        payeeContains: row.payeeContains,
        amountMin: row.amountMin == null ? null : Number(row.amountMin),
        amountMax: row.amountMax == null ? null : Number(row.amountMax),
        category: row.category,
        flow: row.flow === "income" ? "income" : "expense",
      }));

      const plan = planStarterBudgetRules({
        mode,
        accounts: accountRows,
        offered,
        existingRules,
      });

      let insertedCount = 0;
      let transferCreated = 0;
      let categoryCreated = 0;

      if (plan.toInsert.length > 0) {
        const inserted = await db
          .insert(budgetRules)
          .values(
            plan.toInsert.map((candidate) => ({
              userId,
              payeeContains: candidate.payeeContains,
              category: candidate.category,
              flow: candidate.flow,
              priority: candidate.priority,
              displayPayee: candidate.displayPayee,
              source: "starter" as const,
              normalizedPattern:
                normalizeRulePattern(candidate.payeeContains) || null,
              superseded: false,
            })),
          )
          .onConflictDoNothing({
            target: [
              budgetRules.userId,
              budgetRules.flow,
              budgetRules.normalizedPattern,
              budgetRules.category,
              budgetRules.amountMin,
              budgetRules.amountMax,
            ],
            where: BUDGET_RULES_ACTIVE_PATTERN_WHERE,
          })
          .returning({
            id: budgetRules.id,
            category: budgetRules.category,
            flow: budgetRules.flow,
            payeeContains: budgetRules.payeeContains,
          });

        insertedCount = inserted.length;
        const insertedKeys = new Set(
          inserted.map(
            (row) =>
              `${row.flow}:${normalizeRulePattern(row.payeeContains)}:${row.category}`,
          ),
        );
        for (const candidate of plan.toInsert) {
          const key = `${candidate.flow}:${normalizeRulePattern(candidate.payeeContains)}:${candidate.category}`;
          if (!insertedKeys.has(key)) continue;
          if (
            candidate.kind === "transfer" ||
            candidate.kind === "settlement"
          ) {
            transferCreated += 1;
          } else if (candidate.kind === "category") {
            categoryCreated += 1;
          }
        }
      }

      if (plan.offeredKeys.length > 0) {
        const next = mergeStarterBudgetRulesOffered(offered, plan.offeredKeys);
        await db
          .insert(userSettings)
          .values({
            userId,
            budgetRulesStarterOffered: next,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: userSettings.userId,
            set: {
              budgetRulesStarterOffered: next,
              updatedAt: new Date(),
            },
          });
      }

      return {
        created: insertedCount,
        transferCreated,
        categoryCreated,
      };
    });

    if (result.created > 0) {
      await recordStaffDomainMutation({
        actorUserId: scope.actorUserId,
        action: "data.budget_rule.starter_seed",
        entityType: "budget_rule",
        metadata: {
          createdCount: result.created,
          transferCount: result.transferCreated,
          categoryCount: result.categoryCreated,
          dataUserId: userId,
        },
      });
      logger.info("budget.rules.starter_seeded", {
        userId,
        created: result.created,
        transferCreated: result.transferCreated,
        categoryCreated: result.categoryCreated,
        mode,
      });
    }

    return result;
  } catch (err) {
    if (err instanceof HouseholdWriteAccessError) throw err;
    logger.warn("budget.rules.starter_seed_failed", {
      actorUserId,
      mode,
      message: err instanceof Error ? err.message : "error",
    });
    return EMPTY_STARTER;
  }
}
