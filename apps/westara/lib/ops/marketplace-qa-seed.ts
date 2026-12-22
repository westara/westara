/**
 * Ops-only synthetic seed so MCP marketplace QA on an allowlisted household
 * returns rows from every read tool except cash wallets.
 *
 * - Super-admin only (route). Household must be returned by
 *   opsQaSeedHouseholdAllowlist() (frozen code set, plus
 *   PORTEMONNAIE_QA_HOUSEHOLD_IDS while that env is still set). The target
 *   user must be a member of that household. An empty env leaves only the
 *   code set.
 * - Payees and names use the prefix `QA SYNTHETIC`. Account slugs use
 *   `qa-synthetic-marketplace-`. No personal data and no demo-dataset copy.
 * - Budget plan lines are a three-month slice of the German-family builder
 *   (Aug–Oct 2026), with notes replaced by the seed marker.
 * - Sachwerte follow `user_settings.illiquid_enabled` (per captain, not a
 *   household column). Seed turns it on. Undo turns it off only when this
 *   seed was the call that turned it on. The prior bit is stored on the
 *   synthetic depot's external_account_id.
 * - Portemonnaie cash is out of scope. Undo does not delete the payee
 *   `QA SYNTHETIC` by itself, so a Portemonnaie S5 seed on the same captain
 *   stays. Cash wallets remain `POST /api/ops/budget/portemonnaie-seed`.
 * - The insert is one transaction. A repeat leaves existing rows in place.
 *   When the depot is already there and it has no qa-synthetic logbook
 *   buys, the repeat inserts only those portfolio `transactions` rows.
 * - Undo deletes only rows this seed marked, and a second undo deletes
 *   nothing. Portfolio logbook rows go first, matched by import hash,
 *   before holdings and accounts.
 */

import "server-only";

import { and, eq, inArray, like, or } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  illiquidIncludeInTotalDefault,
  isIlliquidAccountType,
} from "@/lib/captain/accounts/illiquid-shared";
import { opsQaSeedHouseholdAllowlist } from "@/lib/captain/budget/portemonnaie-enabled-shared";
import { getIlliquidEnabled } from "@/lib/captain/profile/user-settings";
import { withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import {
  accounts,
  budgetEntries,
  budgetRules,
  budgetTransactions,
  holdings,
  householdContracts,
  householdMembers,
  transactions,
} from "@/lib/db/domain-schema";
import {
  marketplaceQaAccounts,
  marketplaceQaBudgetEntries,
  marketplaceQaContracts,
  marketplaceQaHoldings,
  marketplaceQaIlliquidPriorMarker,
  marketplaceQaImportHash,
  marketplaceQaLogbookBuys,
  marketplaceQaRules,
  marketplaceQaTransactions,
  parseMarketplaceQaIlliquidPrior,
  QA_MARKETPLACE_DEPOT_SLUG,
  QA_MARKETPLACE_GIRO_SLUG,
  QA_MARKETPLACE_NOTE,
  QA_MARKETPLACE_PAYEE_PREFIX,
  QA_MARKETPLACE_RULE_PATTERN_PREFIX,
  QA_MARKETPLACE_SLUG_PREFIX,
} from "@/lib/ops/marketplace-qa-seed-shared";

export type MarketplaceQaSeedResult = {
  created: boolean;
  budgetEntries: number;
  transactions: number;
  rules: number;
  contracts: number;
  holdings: number;
  /** Portfolio `transactions` buys this seed marked. Not budget txs. */
  logbookBuys: number;
  illiquidAssets: number;
  /**
   * Sachwerte flag before the rows were inserted.
   * On a repeat, the bit stored on the depot (the original prior).
   */
  illiquidEnabledPrior: boolean | null;
  /** Sachwerte flag after this call. A repeat does not change it. */
  illiquidEnabled: boolean;
};

export type MarketplaceQaUndoResult = {
  removedAccounts: number;
  removedRows: number;
  /** True when undo turned Sachwerte back off. */
  illiquidEnabledRestored: boolean;
};

class MarketplaceQaSeedRace extends Error {
  constructor() {
    super("MARKETPLACE_QA_SEED_RACE");
    this.name = "MarketplaceQaSeedRace";
  }
}

/**
 * Same gate as the Portemonnaie S5 seed: opsQaSeedHouseholdAllowlist().
 */
async function assertQaTarget(householdId: string, userId: string) {
  const allowlist = opsQaSeedHouseholdAllowlist();
  if (!allowlist.has(householdId.toLowerCase())) {
    throw new DomainError("FORBIDDEN", { httpStatus: 403 });
  }
  const [member] = await withUserDb(userId, (db) =>
    db
      .select({ userId: householdMembers.userId })
      .from(householdMembers)
      .where(
        and(
          eq(householdMembers.householdId, householdId),
          eq(householdMembers.userId, userId),
        ),
      )
      .limit(1),
  );
  if (!member) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
}

async function seedAccountIds(userId: string) {
  return withUserDb(userId, (db) =>
    db
      .select({
        id: accounts.id,
        slug: accounts.slug,
        externalAccountId: accounts.externalAccountId,
        accountType: accounts.accountType,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          like(accounts.slug, `${QA_MARKETPLACE_SLUG_PREFIX}%`),
        ),
      ),
  );
}

async function countSeedRows(
  userId: string,
  accountIds: readonly string[],
): Promise<
  Pick<
    MarketplaceQaSeedResult,
    | "budgetEntries"
    | "transactions"
    | "rules"
    | "contracts"
    | "holdings"
    | "logbookBuys"
    | "illiquidAssets"
  >
> {
  return withUserDb(userId, async (db) => {
    const [entries, txs, rules, contracts, holdingRows, logbookBuys, illiquid] =
      await Promise.all([
        db
          .select({ id: budgetEntries.id })
          .from(budgetEntries)
          .where(
            and(
              eq(budgetEntries.userId, userId),
              eq(budgetEntries.notes, QA_MARKETPLACE_NOTE),
            ),
          ),
        db
          .select({ id: budgetTransactions.id })
          .from(budgetTransactions)
          .where(
            and(
              eq(budgetTransactions.userId, userId),
              like(budgetTransactions.importHash, "qa-synthetic-marketplace:%"),
            ),
          ),
        db
          .select({ id: budgetRules.id })
          .from(budgetRules)
          .where(
            and(
              eq(budgetRules.userId, userId),
              like(
                budgetRules.normalizedPattern,
                `${QA_MARKETPLACE_RULE_PATTERN_PREFIX}%`,
              ),
            ),
          ),
        db
          .select({ id: householdContracts.id })
          .from(householdContracts)
          .where(
            and(
              eq(householdContracts.userId, userId),
              eq(householdContracts.notes, QA_MARKETPLACE_NOTE),
            ),
          ),
        accountIds.length === 0
          ? Promise.resolve([])
          : db
              .select({ id: holdings.id })
              .from(holdings)
              .where(
                and(
                  eq(holdings.userId, userId),
                  inArray(holdings.accountId, [...accountIds]),
                ),
              ),
        db
          .select({ id: transactions.id })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              like(transactions.importHash, "qa-synthetic-marketplace:%"),
            ),
          ),
        db
          .select({ accountType: accounts.accountType })
          .from(accounts)
          .where(
            and(
              eq(accounts.userId, userId),
              like(accounts.slug, `${QA_MARKETPLACE_SLUG_PREFIX}%`),
            ),
          ),
      ]);
    return {
      budgetEntries: entries.length,
      transactions: txs.length,
      rules: rules.length,
      contracts: contracts.length,
      holdings: holdingRows.length,
      logbookBuys: logbookBuys.length,
      illiquidAssets: illiquid.filter((row) =>
        isIlliquidAccountType(row.accountType),
      ).length,
    };
  });
}

function emptyCounts(): Pick<
  MarketplaceQaSeedResult,
  | "budgetEntries"
  | "transactions"
  | "rules"
  | "contracts"
  | "holdings"
  | "logbookBuys"
  | "illiquidAssets"
> {
  return {
    budgetEntries: 0,
    transactions: 0,
    rules: 0,
    contracts: 0,
    holdings: 0,
    logbookBuys: 0,
    illiquidAssets: 0,
  };
}

function logbookBuyRows(userId: string, depotId: string) {
  return marketplaceQaLogbookBuys().map((row) => ({
    userId,
    accountId: depotId,
    symbol: row.symbol,
    name: row.name,
    transactionType: row.transactionType,
    quantity: row.quantity,
    price: row.price,
    amount: row.amount,
    amountEur: row.amountEur,
    currency: row.currency,
    fxRate: row.fxRate,
    transactionDate: row.transactionDate,
    importHash: marketplaceQaImportHash(row.key),
    notes: QA_MARKETPLACE_NOTE,
    fee: "0",
    tax: "0",
  }));
}

/**
 * qa1 was seeded before logbook buys existed. A later seed inserts them
 * when this depot has none. It does not rewrite holdings or budget rows.
 */
async function fillLogbookBuysIfEmpty(userId: string, depotId: string) {
  await withUserDb(userId, async (db) => {
    const existing = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, depotId),
          like(transactions.importHash, "qa-synthetic-marketplace:%"),
        ),
      );
    if (existing.length > 0) return;
    await db
      .insert(transactions)
      .values(logbookBuyRows(userId, depotId))
      .onConflictDoNothing();
  });
}

async function resultForExistingSeed(
  userId: string,
  existing: readonly {
    id: string;
    slug: string;
    externalAccountId: string | null;
  }[],
): Promise<MarketplaceQaSeedResult> {
  const depot = existing.find((row) => row.slug === QA_MARKETPLACE_DEPOT_SLUG);
  if (depot) await fillLogbookBuysIfEmpty(userId, depot.id);
  const counts =
    existing.length === 0
      ? emptyCounts()
      : await countSeedRows(
          userId,
          existing.map((row) => row.id),
        );
  return {
    created: false,
    ...counts,
    illiquidEnabledPrior: parseMarketplaceQaIlliquidPrior(
      depot?.externalAccountId,
    ),
    illiquidEnabled: await getIlliquidEnabled(userId),
  };
}

export async function seedMarketplaceQa(input: {
  householdId: string;
  userId: string;
}): Promise<MarketplaceQaSeedResult> {
  await assertQaTarget(input.householdId, input.userId);
  const { userId, householdId } = input;
  const existing = await seedAccountIds(userId);
  if (existing.length > 0) return resultForExistingSeed(userId, existing);

  try {
    const created = await withUserDb(userId, async (db) => {
      const [settings] = await db
        .select({ illiquidEnabled: userSettings.illiquidEnabled })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      const prior = settings?.illiquidEnabled === true;
      const specs = marketplaceQaAccounts();
      const depotSpec = specs.find(
        (row) => row.slug === QA_MARKETPLACE_DEPOT_SLUG,
      );
      if (!depotSpec) throw new Error("marketplace depot spec missing");
      const [depot] = await db
        .insert(accounts)
        .values({
          userId,
          householdId,
          name: depotSpec.name,
          slug: depotSpec.slug,
          accountType: depotSpec.accountType,
          attribution: "mine",
          nativeCurrency: "EUR",
          connectionStatus: "manual",
          isActive: true,
          isPortemonnaie: false,
          statementBook: false,
          includeInTotal: false,
          externalAccountId: marketplaceQaIlliquidPriorMarker(prior),
        })
        .onConflictDoNothing({ target: [accounts.userId, accounts.slug] })
        .returning({ id: accounts.id });
      if (!depot) return null;

      const rest = specs.filter(
        (row) => row.slug !== QA_MARKETPLACE_DEPOT_SLUG,
      );
      const insertedAccounts = await db
        .insert(accounts)
        .values(
          rest.map((spec) => ({
            userId,
            householdId,
            name: spec.name,
            slug: spec.slug,
            accountType: spec.accountType,
            attribution: "mine" as const,
            nativeCurrency: "EUR",
            connectionStatus: "manual" as const,
            isActive: true,
            isPortemonnaie: false,
            statementBook: false,
            includeInTotal: illiquidIncludeInTotalDefault(spec.accountType),
            yourValue: spec.yourValue,
            valueAsOf: spec.yourValue ? "2026-10-01" : null,
          })),
        )
        .onConflictDoNothing({ target: [accounts.userId, accounts.slug] })
        .returning({ id: accounts.id, slug: accounts.slug });
      if (insertedAccounts.length !== rest.length) {
        throw new MarketplaceQaSeedRace();
      }
      const accountIdBySlug = new Map<string, string>([
        [QA_MARKETPLACE_DEPOT_SLUG, depot.id],
        ...insertedAccounts.map((row) => [row.slug, row.id] as const),
      ]);

      const depotId = accountIdBySlug.get(QA_MARKETPLACE_DEPOT_SLUG);
      const giroId = accountIdBySlug.get(QA_MARKETPLACE_GIRO_SLUG);
      if (!depotId || !giroId) throw new MarketplaceQaSeedRace();

      const holdingRows = await db
        .insert(holdings)
        .values(
          marketplaceQaHoldings().map((holding) => ({
            userId,
            accountId: depotId,
            symbol: holding.symbol,
            name: holding.name,
            assetClass: holding.assetClass,
            currency: "EUR",
            quantity: holding.quantity,
            lastPrice: holding.lastPrice,
            lastPriceNative: holding.lastPrice,
            marketValue: holding.marketValue,
            priceUpdatedAt: new Date("2026-10-01T00:00:00.000Z"),
          })),
        )
        .returning({ id: holdings.id });

      const logbookRows = await db
        .insert(transactions)
        .values(logbookBuyRows(userId, depotId))
        .returning({ id: transactions.id });

      const entryPlan = marketplaceQaBudgetEntries();
      const entryRows =
        entryPlan.length === 0
          ? []
          : await db
              .insert(budgetEntries)
              .values(
                entryPlan.map((row) => ({
                  userId,
                  year: row.year,
                  month: row.month,
                  category: row.category,
                  entryKind: row.entryKind,
                  flow: row.flow,
                  recurrence: row.recurrence,
                  planned: row.planned.toFixed(2),
                  actual: row.actual.toFixed(2),
                  notes: QA_MARKETPLACE_NOTE,
                })),
              )
              .onConflictDoNothing()
              .returning({ id: budgetEntries.id });

      const txPlan = marketplaceQaTransactions();
      const txRows = await db
        .insert(budgetTransactions)
        .values(
          txPlan.map((row) => ({
            userId,
            accountId: giroId,
            date: row.date,
            payee: row.payee,
            bankPayee: row.payee,
            amount: row.amount,
            flow: row.flow,
            category: row.category,
            importHash: marketplaceQaImportHash(row.key),
            notes: QA_MARKETPLACE_NOTE,
          })),
        )
        .returning({ id: budgetTransactions.id });

      const ruleRows = await db
        .insert(budgetRules)
        .values(
          marketplaceQaRules().map((rule) => ({
            userId,
            payeeContains: rule.payeeContains,
            displayPayee: rule.displayPayee,
            normalizedPattern: rule.normalizedPattern,
            category: rule.category,
            flow: rule.flow,
            source: "user",
          })),
        )
        .returning({ id: budgetRules.id });

      const contractRows = await db
        .insert(householdContracts)
        .values(
          marketplaceQaContracts().map((contract) => ({
            userId,
            displayName: contract.displayName,
            category: contract.category,
            lastAmount: contract.lastAmount,
            monthlyEquivalent: contract.lastAmount,
            currency: "EUR",
            cadence: contract.cadence,
            source: "user",
            status: "active",
            nextRenewal: contract.nextRenewal,
            notes: QA_MARKETPLACE_NOTE,
          })),
        )
        .returning({ id: householdContracts.id });

      if (!prior) {
        await db
          .insert(userSettings)
          .values({
            userId,
            illiquidEnabled: true,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: userSettings.userId,
            set: { illiquidEnabled: true, updatedAt: new Date() },
          });
      }

      return {
        created: true as const,
        budgetEntries: entryRows.length,
        transactions: txRows.length,
        rules: ruleRows.length,
        contracts: contractRows.length,
        holdings: holdingRows.length,
        logbookBuys: logbookRows.length,
        illiquidAssets: specs.filter((row) =>
          isIlliquidAccountType(row.accountType),
        ).length,
        illiquidEnabledPrior: prior,
        illiquidEnabled: true,
      };
    });
    if (created) return created;
  } catch (error) {
    if (!(error instanceof MarketplaceQaSeedRace)) throw error;
  }

  return resultForExistingSeed(userId, await seedAccountIds(userId));
}

export async function undoMarketplaceQaSeed(input: {
  householdId: string;
  userId: string;
}): Promise<MarketplaceQaUndoResult> {
  await assertQaTarget(input.householdId, input.userId);
  const { userId } = input;
  return withUserDb(userId, async (db) => {
    const seedAccounts = await db
      .select({
        id: accounts.id,
        slug: accounts.slug,
        externalAccountId: accounts.externalAccountId,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          like(accounts.slug, `${QA_MARKETPLACE_SLUG_PREFIX}%`),
        ),
      );
    const depot = seedAccounts.find(
      (row) => row.slug === QA_MARKETPLACE_DEPOT_SLUG,
    );
    const prior = parseMarketplaceQaIlliquidPrior(depot?.externalAccountId);
    const accountIds = seedAccounts.map((row) => row.id);

    const removedLogbook = await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          like(transactions.importHash, "qa-synthetic-marketplace:%"),
        ),
      )
      .returning({ id: transactions.id });

    const removedTx = await db
      .delete(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          accountIds.length === 0
            ? like(budgetTransactions.importHash, "qa-synthetic-marketplace:%")
            : or(
                like(
                  budgetTransactions.importHash,
                  "qa-synthetic-marketplace:%",
                ),
                inArray(budgetTransactions.accountId, accountIds),
              ),
        ),
      )
      .returning({ id: budgetTransactions.id });

    const removedEntries = await db
      .delete(budgetEntries)
      .where(
        and(
          eq(budgetEntries.userId, userId),
          eq(budgetEntries.notes, QA_MARKETPLACE_NOTE),
        ),
      )
      .returning({ id: budgetEntries.id });

    const removedRules = await db
      .delete(budgetRules)
      .where(
        and(
          eq(budgetRules.userId, userId),
          like(
            budgetRules.normalizedPattern,
            `${QA_MARKETPLACE_RULE_PATTERN_PREFIX}%`,
          ),
        ),
      )
      .returning({ id: budgetRules.id });

    const removedContracts = await db
      .delete(householdContracts)
      .where(
        and(
          eq(householdContracts.userId, userId),
          eq(householdContracts.notes, QA_MARKETPLACE_NOTE),
          like(
            householdContracts.displayName,
            `${QA_MARKETPLACE_PAYEE_PREFIX} %`,
          ),
        ),
      )
      .returning({ id: householdContracts.id });

    const removedHoldings =
      accountIds.length === 0
        ? []
        : await db
            .delete(holdings)
            .where(
              and(
                eq(holdings.userId, userId),
                inArray(holdings.accountId, accountIds),
              ),
            )
            .returning({ id: holdings.id });

    if (accountIds.length > 0) {
      await db
        .delete(accounts)
        .where(
          and(eq(accounts.userId, userId), inArray(accounts.id, accountIds)),
        );
    }

    let illiquidEnabledRestored = false;
    if (prior === false) {
      await db
        .insert(userSettings)
        .values({
          userId,
          illiquidEnabled: false,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userSettings.userId,
          set: { illiquidEnabled: false, updatedAt: new Date() },
        });
      illiquidEnabledRestored = true;
    }

    return {
      removedAccounts: accountIds.length,
      removedRows:
        removedLogbook.length +
        removedTx.length +
        removedEntries.length +
        removedRules.length +
        removedContracts.length +
        removedHoldings.length,
      illiquidEnabledRestored,
    };
  });
}
