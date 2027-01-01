import "server-only";

import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { lockAccountMergeTx } from "@/lib/captain/accounts/account-merge-lock";
import { resolveMergedAccountTargets } from "@/lib/captain/accounts/account-merge-redirect";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import { collectBankCsvClaimedExistingHashes } from "@/lib/captain/ai/bank-csv-periods-shared";
import { bankCsvStoredTexts } from "@/lib/captain/ai/bank-csv-stored-text-shared";
import {
  bankCsvImportHashLookupKeys,
  bankCsvReplaceDeleteHashes,
  bankCsvReplaceKeepHashes,
  budgetActualsContentKey,
  collectBankCsvReplacePlan,
  findStoredBankCsvImportHash,
  isBankCsvImportHash,
  isBankCsvLegacyContentHash,
  rewriteBankCsvRefKeyAccount,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  bankAisStoredHashSetHasCousin,
  isBankAisContentImportHash,
  isBankAisImportHash,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { loadStoredImportHashesForSkip } from "@/lib/captain/bank-ais/bank-ais-skip-hash-lookup";
import { bankBookingCategorizeText } from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  budgetActualsClaimedCoverTexts,
  budgetActualsLineLookupDates,
  budgetActualsTakeSoftSlotWithCardSlip,
} from "@/lib/captain/budget/budget-actuals-card-date-slot-shared";
import { loadClearedTwinPartners } from "@/lib/captain/budget/budget-actuals-cleared-twin";
import {
  type BudgetActualsAisIdentityRow,
  budgetActualsDropBrokenClearedTwins,
  budgetActualsHolenDedupeIndex,
} from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import {
  type BudgetActualsSoftIdentitySlotTally,
  bankCsvLineCanLinkSlot,
  budgetActualsAisIdentityImportShouldSkip,
  budgetActualsAisImportPayeeText,
  budgetActualsIncomingSlotText,
  budgetActualsShouldSkipFileAgainstAis,
  budgetActualsSoftIdentityKey,
  budgetActualsSoftSlotsConsumed,
  findBankCsvLinkedSlot,
  tallyBudgetActualsSoftIdentitySlots,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { assertDesignatedPortemonnaieNonNegative } from "@/lib/captain/budget/budget-cash-floor";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import { postMatchedCashWithdrawalTransfers } from "@/lib/captain/budget/budget-cash-withdrawal";
import { CASH_WITHDRAWAL_SPENDING_CATEGORY } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { getBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories";
import { checkImportBalanceParity } from "@/lib/captain/budget/budget-import-balance-parity";
import type { ImportBalanceParityResult } from "@/lib/captain/budget/budget-import-balance-parity-shared";
import { upgradeStoredBankCsvImportHash } from "@/lib/captain/budget/budget-import-hash-upgrade";
import { assertBankImportStatementAccountGate } from "@/lib/captain/budget/budget-import-iban-gate";
import {
  buildImportSlotLinkQueues,
  claimLinkedSlotsForLines,
  linkImportSlotRow,
  loadLinkedImportSlots,
  upgradeLinkedSlotAlias,
} from "@/lib/captain/budget/budget-import-slot-link";
import {
  applyUniqueInternalTransferPairsInDb,
  healLeftoverInternalTransferCategories,
  loadTransferMatchAccounts,
} from "@/lib/captain/budget/budget-internal-transfer";
import {
  internalTransferCategoryForBooking,
  isInternalTransferLeftoverCategory,
} from "@/lib/captain/budget/budget-internal-transfer-shared";
import { applyBudgetRulesToCreateInputs } from "@/lib/captain/budget/budget-rules";
import { ensureStarterBudgetRules } from "@/lib/captain/budget/budget-rules-starter";
import { budgetSplitRoleOf } from "@/lib/captain/budget/budget-split-shared";
import {
  type AccountStatementRow,
  isAccountStatementSource,
} from "@/lib/captain/budget/budget-statement-shared";
import { insertAccountStatementInDb } from "@/lib/captain/budget/budget-statements";
import { mapBudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  normalizeCreateInput,
  requireBudgetTransactionAccountId,
  tenantAccountExists,
  tenantAccountType,
} from "@/lib/captain/budget/budget-transactions-normalize";
import {
  occupiesImportSkipSlotClause,
  pruneSupersededLegacyBucketMigrationsForBuckets,
  rollupForTransaction,
} from "@/lib/captain/budget/budget-transactions-rollup";
import {
  type BudgetTransactionRow,
  monthDateBoundsFromIsoDates,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  loadBudgetBookKeys,
  revealBudgetTransactionRows,
  sealBudgetBookFieldsWithDek,
} from "@/lib/captain/crypto/household-envelope";
import { accountStatements, budgetTransactions } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { recordRealDataActivation } from "@/lib/onboarding/activation-analytics";
import type { BudgetTransactionBulkCreateInput } from "@/lib/validations";

const mapRow = mapBudgetTransactionRow;

export async function createBudgetTransactionsBulk(
  actorUserId: string,
  input: BudgetTransactionBulkCreateInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  created: BudgetTransactionRow[];
  skipped: number;
  replaced: number;
  statement: AccountStatementRow | null;
  /** Matching file-import lines whose bank text was rewritten under Replace. */
  refreshed: number;
  /** Holen/manual slot rows linked to one skipped bank line (F7b). */
  linked: number;
  /** Row-local failures. Not "already there". SQL abort still fails the batch. */
  failed: number;
  starterRulesCreated: number;
  /** Westara balance vs statement closing after the save (null: no statement). */
  balanceParity: ImportBalanceParityResult | null;
}> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const actorId = scope.actorUserId;
  const starter = await ensureStarterBudgetRules(
    actorUserId,
    personFilter,
    "bank_ingest",
  );
  const custom = await getBudgetCustomCategories(userId);
  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    await lockAccountMergeTx(db, userId);
    // Write to a merged-away account lands on the survivor, deduped there.
    const mergedTargets = await resolveMergedAccountTargets(db, userId, [
      ...input.transactions.map((tx) => tx.accountId),
      input.statement?.accountId ?? "",
    ]);
    const retarget = (accountId: string | null | undefined) =>
      accountId ? (mergedTargets.get(accountId) ?? accountId) : accountId;
    const writeTransactions = input.transactions.map((tx) => {
      const accountId = mergedTargets.get(tx.accountId) ?? tx.accountId;
      if (accountId === tx.accountId) return tx;
      const importHash = tx.importHash
        ? rewriteBankCsvRefKeyAccount(tx.importHash, tx.accountId, accountId)
        : tx.importHash;
      return { ...tx, accountId, importHash };
    });
    const writeStatement = input.statement
      ? { ...input.statement, accountId: retarget(input.statement.accountId) }
      : undefined;
    const created: BudgetTransactionRow[] = [];
    let skipped = 0;
    let refreshed = 0;
    let failed = 0;
    const claimedLegacy = new Set<string>();
    const keepLegacyHashes = new Set<string>();
    const rollupBuckets = new Map<
      string,
      { date: string; category: string; flow: "income" | "expense" }
    >();

    let statement: AccountStatementRow | null = null;
    let batchStatementId: string | null = null;
    if (writeStatement) {
      const env = writeStatement;
      await assertBankImportStatementAccountGate(db, userId, env);
      statement = await insertAccountStatementInDb(db, userId, {
        accountId: env.accountId ?? null,
        periodStart: env.periodStart ?? null,
        periodEnd: env.periodEnd ?? null,
        openingBalance: env.opening,
        closingBalance: env.closing,
        currency: env.currency ?? "EUR",
        source: env.source,
        integrityStatus: env.integrityStatus,
        integrityDelta: env.integrityDelta,
        signedTxSum: env.signedTxSum,
        txCount: env.txCount,
        iban: env.iban ?? null,
        multiStatement: env.multiStatement === true,
        fileLabel: env.fileLabel ?? null,
      });
      batchStatementId = statement.id;
    }

    const listedAccounts = await loadTransferMatchAccounts(db, userId);
    const healedLeftover = await healLeftoverInternalTransferCategories({
      db,
      userId,
      listedAccounts,
    });
    const ruledTransactions = (
      await applyBudgetRulesToCreateInputs(db, userId, writeTransactions)
    ).map((tx) => {
      const flow = tx.flow === "income" ? "income" : "expense";
      if (!isInternalTransferLeftoverCategory(tx.category, flow)) {
        return tx;
      }
      const transfer = internalTransferCategoryForBooking({
        text: bankBookingCategorizeText(tx.payee),
        flow,
        listedAccounts,
        hostAccountId: tx.accountId,
      });
      if (!transfer) return tx;
      return { ...tx, category: BUDGET_ACCOUNT_TRANSFER_CATEGORY };
    });

    const accountIds = new Set<string>();
    for (const tx of ruledTransactions) {
      accountIds.add(requireBudgetTransactionAccountId(tx.accountId));
    }
    const skipAccountIds = new Set<string>();
    for (const accountId of accountIds) {
      if (!(await tenantAccountExists(db, userId, accountId))) {
        throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
      }
      await assertCashWalletWriteAllowed(db, {
        actorUserId: actorId,
        personFilter: scope.filter,
        memberUserIds: scope.memberUserIds,
        accountId,
      });
      if (
        !accountTypeFeedsActuals(await tenantAccountType(db, userId, accountId))
      ) {
        skipAccountIds.add(accountId);
      }
    }

    const bookKeys = await loadBudgetBookKeys([...accountIds]);
    const { householdByAccount } = bookKeys;
    const bookDekFor = (householdId: string | null) =>
      householdId ? (bookKeys.deks.get(householdId) ?? null) : null;

    const lookupAccountIds = new Set<string>();
    const lookupDates = new Set<string>();
    for (const tx of ruledTransactions) {
      lookupAccountIds.add(requireBudgetTransactionAccountId(tx.accountId));
      // C-1 card: plus the card slip window (hidden CAMT twin may sit there).
      for (const day of budgetActualsLineLookupDates(tx)) lookupDates.add(day);
    }
    const contentSeen = new Map<string, Set<string>>();
    const aisIdentityRows = new Map<string, BudgetActualsAisIdentityRow[]>();
    const aisRemintMatched = new Map<string, number>();
    const storedHashes = new Set<string>();
    const storedHashIds = new Map<string, string>();
    const storedByHash = await loadStoredImportHashesForSkip(
      db,
      userId,
      ruledTransactions.flatMap((tx) => {
        // Servicer lines also look up their old plain-`ref:` stored form.
        const hashes = bankCsvImportHashLookupKeys(tx.importHash);
        if (
          tx.legacyImportHash &&
          isBankCsvLegacyContentHash(tx.legacyImportHash)
        ) {
          hashes.push(tx.legacyImportHash);
        }
        return hashes;
      }),
    );
    const storedAccountIdByHash = new Map<string, string | null>();
    for (const [hash, hit] of storedByHash) {
      storedHashes.add(hash);
      storedHashIds.set(hash, hit.id);
      storedAccountIdByHash.set(hash, hit.accountId);
    }
    // F7b: lines a Holen/manual row already stands for are stored matches.
    const linkedSlots = await loadLinkedImportSlots(
      db,
      userId,
      ruledTransactions.flatMap((tx) =>
        isBankCsvImportHash(tx.importHash)
          ? bankCsvImportHashLookupKeys(tx.importHash)
          : [],
      ),
    );
    let linkQueues = new Map<string, string[]>();
    let linked = 0;
    const claimedSoftSlotHashes = collectBankCsvClaimedExistingHashes({
      lines: ruledTransactions.map((tx) => ({
        primary: tx.importHash,
        legacyClaim: tx.legacyImportHash,
        accountId: tx.accountId,
      })),
      storedHashes,
      storedAccountIdByHash,
    });
    claimLinkedSlotsForLines(
      ruledTransactions,
      storedHashes,
      linkedSlots,
      claimedSoftSlotHashes,
    );
    const claimedCoverTexts = budgetActualsClaimedCoverTexts(
      ruledTransactions,
      (tx) => findStoredBankCsvImportHash(tx.importHash, storedHashes),
    );
    let softSlots = new Map<string, BudgetActualsSoftIdentitySlotTally>();
    if (lookupAccountIds.size > 0 && lookupDates.size > 0) {
      const existing = await db
        .select({
          id: budgetTransactions.id,
          accountId: budgetTransactions.accountId,
          date: budgetTransactions.date,
          flow: budgetTransactions.flow,
          amount: budgetTransactions.amount,
          payee: budgetTransactions.payee,
          bankPayee: budgetTransactions.bankPayee,
          importHash: budgetTransactions.importHash,
          linkedImportHash: budgetTransactions.linkedImportHash,
          splitRole: budgetTransactions.splitRole,
          cleared: budgetTransactions.cleared,
          transferPairId: budgetTransactions.transferPairId,
          createdAt: budgetTransactions.createdAt,
          statementSource: accountStatements.source,
        })
        .from(budgetTransactions)
        .leftJoin(
          accountStatements,
          and(
            eq(budgetTransactions.statementId, accountStatements.id),
            eq(accountStatements.userId, userId),
          ),
        )
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            inArray(budgetTransactions.accountId, [...lookupAccountIds]),
            inArray(budgetTransactions.date, [...lookupDates]),
            occupiesImportSkipSlotClause(),
          ),
        )
        // Link queues take the oldest slot row first: created_at (µs), then id.
        .orderBy(asc(budgetTransactions.createdAt), asc(budgetTransactions.id));
      const revealedExisting = await revealBudgetTransactionRows(
        existing,
        bookKeys,
      );
      // Broken hidden twins (orphan, cross-account, no pair) are no slot,
      // C-1 text slot, content key or Holen identity. Exact hashes above stay.
      const slotRows = budgetActualsDropBrokenClearedTwins(
        revealedExisting,
        await loadClearedTwinPartners(db, [userId], revealedExisting),
      );
      budgetActualsHolenDedupeIndex(slotRows, { contentSeen, aisIdentityRows });
      if (input.replaceFileImport) {
        // Rows this Replace deletes below are not slots (same helper as preview).
        for (const hash of bankCsvReplaceDeleteHashes({
          existing: revealedExisting.map((row) => ({
            date: String(row.date),
            accountId: row.accountId,
            importHash: row.importHash,
            splitRole: row.splitRole,
          })),
          keepImportHashes: bankCsvReplaceKeepHashes(
            writeTransactions.map((tx) => tx.importHash),
            claimedSoftSlotHashes,
          ),
          monthKeys:
            monthDateBoundsFromIsoDates(input.transactions.map((tx) => tx.date))
              ?.monthKeys ?? new Set<string>(),
          accountIds: lookupAccountIds,
        })) {
          claimedSoftSlotHashes.add(hash);
        }
      }
      softSlots = tallyBudgetActualsSoftIdentitySlots(
        slotRows.map((row) => ({
          ...row, // payee + bankPayee feed the C-1 cleared-row text slot
          date: String(row.date),
          amount: Number(row.amount),
          statementSource: isAccountStatementSource(row.statementSource)
            ? row.statementSource
            : null,
        })),
        { claimedImportHashes: claimedSoftSlotHashes, claimedCoverTexts },
      );
      linkQueues = buildImportSlotLinkQueues(
        revealedExisting.map((row) => ({
          ...row,
          date: String(row.date),
          amount: Number(row.amount),
        })),
        claimedSoftSlotHashes,
      );
    }
    const aisMatched = new Map<string, number>();
    const hiddenSlotsUsed = new Map<string, Set<number>>();
    for (const tx of ruledTransactions) {
      try {
        const hostId = requireBudgetTransactionAccountId(tx.accountId);
        if (skipAccountIds.has(hostId)) {
          skipped += 1;
          continue;
        }
        const normalized = normalizeCreateInput(
          {
            ...tx,
            statementId: tx.statementId ?? batchStatementId,
          },
          custom,
        );
        // Written texts only. Rules and duplicate checks read `normalized`.
        const fullText = tx.slotMatchText;
        const stored = bankCsvStoredTexts({ ...normalized, fullText });
        if (normalized.importHash) {
          let storedMatch = findStoredBankCsvImportHash(
            normalized.importHash,
            storedHashes,
          );
          const aliasHit =
            storedMatch && storedMatch !== normalized.importHash
              ? storedByHash.get(storedMatch)
              : undefined;
          if (
            storedMatch &&
            aliasHit &&
            aliasHit.accountId === normalized.accountId &&
            (await upgradeStoredBankCsvImportHash(
              db,
              userId,
              aliasHit.id,
              normalized.importHash,
            ))
          ) {
            // Alias hit: upgrade the old plain `ref:` row like a legacy claim.
            storedHashes.delete(storedMatch);
            storedByHash.delete(storedMatch);
            storedHashIds.delete(storedMatch);
            storedMatch = normalized.importHash;
            storedHashes.add(storedMatch);
            storedByHash.set(storedMatch, aliasHit);
            storedHashIds.set(storedMatch, aliasHit.id);
          }
          if (
            storedMatch ||
            bankAisStoredHashSetHasCousin(normalized.importHash, storedHashes)
          ) {
            const refreshId =
              input.replaceFileImport &&
              storedMatch &&
              isBankCsvImportHash(normalized.importHash)
                ? storedHashIds.get(storedMatch)
                : undefined;
            if (refreshId) {
              const householdId =
                householdByAccount.get(normalized.accountId) ?? null;
              const sealed = sealBudgetBookFieldsWithDek(
                householdId,
                bookDekFor(householdId),
                {
                  payee: stored.payee,
                  bankPayee: stored.bankPayee,
                },
              );
              await db
                .update(budgetTransactions)
                .set({
                  payee: sealed.payee ?? stored.payee,
                  bankPayee: sealed.bankPayee,
                  importNote: normalized.importNote,
                  ...(normalized.statementId
                    ? { statementId: normalized.statementId }
                    : {}),
                  updatedAt: new Date(),
                })
                .where(
                  and(
                    eq(budgetTransactions.id, refreshId),
                    eq(budgetTransactions.userId, userId),
                  ),
                );
              refreshed += 1;
              continue;
            }
            skipped++;
            continue;
          }
          if (
            isBankCsvImportHash(normalized.importHash) &&
            findBankCsvLinkedSlot(
              normalized.importHash,
              linkedSlots,
              normalized.accountId,
            )
          ) {
            await upgradeLinkedSlotAlias(
              db,
              userId,
              linkedSlots,
              normalized.importHash,
            );
            // Never refreshed under Replace: the row is Holen/manual.
            skipped++;
            continue;
          }
          const legacy = tx.legacyImportHash?.trim() ?? "";
          if (
            isBankCsvImportHash(normalized.importHash) &&
            isBankCsvLegacyContentHash(legacy) &&
            !claimedLegacy.has(legacy)
          ) {
            const legacyHit = storedByHash.get(legacy);
            if (legacyHit && legacyHit.accountId === normalized.accountId) {
              claimedLegacy.add(legacy);
              keepLegacyHashes.add(legacy);
              await db
                .update(budgetTransactions)
                .set({
                  importHash: normalized.importHash,
                  ...(normalized.statementId
                    ? { statementId: normalized.statementId }
                    : {}),
                  updatedAt: new Date(),
                })
                .where(
                  and(
                    eq(budgetTransactions.id, legacyHit.id),
                    eq(budgetTransactions.userId, userId),
                  ),
                );
              storedHashes.delete(legacy);
              storedHashes.add(normalized.importHash);
              storedByHash.delete(legacy);
              storedByHash.set(normalized.importHash, {
                id: legacyHit.id,
                accountId: legacyHit.accountId,
              });
              storedHashIds.delete(legacy);
              storedHashIds.set(normalized.importHash, legacyHit.id);
              skipped++;
              continue;
            }
          }
          if (
            isBankAisImportHash(normalized.importHash) &&
            !isBankAisContentImportHash(normalized.importHash)
          ) {
            const ident = budgetActualsSoftIdentityKey({
              accountId: normalized.accountId,
              date: tx.date,
              amount: Number(normalized.amount),
              flow: normalized.flow,
            });
            if (ident) {
              const matchedInBatch = aisRemintMatched.get(ident) ?? 0;
              if (
                budgetActualsAisIdentityImportShouldSkip({
                  incomingHash: normalized.importHash,
                  incomingPayee: normalized.bankPayee ?? normalized.payee,
                  matchPayee: budgetActualsAisImportPayeeText(normalized),
                  incomingAccountId: normalized.accountId,
                  existing: aisIdentityRows.get(ident) ?? [],
                  matchedInBatch,
                })
              ) {
                skipped++;
                aisRemintMatched.set(ident, matchedInBatch + 1);
                continue;
              }
            }
          }
          if (isBankCsvImportHash(normalized.importHash)) {
            const ident = budgetActualsSoftIdentityKey({
              accountId: normalized.accountId,
              date: tx.date,
              amount: Number(normalized.amount),
              flow: normalized.flow,
            });
            if (ident) {
              if (
                budgetActualsTakeSoftSlotWithCardSlip({
                  ident,
                  slots: softSlots,
                  incomingHash: normalized.importHash,
                  incomingText: budgetActualsIncomingSlotText(normalized),
                  slotMatchText: tx.slotMatchText,
                  use: { matched: aisMatched, hiddenUsed: hiddenSlotsUsed },
                })
              ) {
                skipped++;
                const rowId = bankCsvLineCanLinkSlot(normalized.importHash)
                  ? linkQueues.get(ident)?.shift()
                  : undefined;
                if (
                  rowId &&
                  (await linkImportSlotRow(
                    db,
                    userId,
                    rowId,
                    normalized.importHash,
                  ))
                ) {
                  linked += 1;
                  linkedSlots.set(normalized.importHash, {
                    accountId: normalized.accountId,
                    openBanking: false,
                  });
                }
                continue;
              }
            }
          }
          if (isBankAisContentImportHash(normalized.importHash)) {
            const contentKey = budgetActualsContentKey({
              date: tx.date,
              amount: Number(normalized.amount),
              description: normalized.bankPayee ?? normalized.payee,
              flow: normalized.flow,
            });
            if (contentSeen.get(normalized.accountId)?.has(contentKey)) {
              skipped++;
              continue;
            }
            const ident = budgetActualsSoftIdentityKey({
              accountId: normalized.accountId,
              date: tx.date,
              amount: Number(normalized.amount),
              flow: normalized.flow,
            });
            if (ident) {
              // Holen content hash has no CAMT ref — consume every slot.
              const existingAisCount = budgetActualsSoftSlotsConsumed({
                tally: softSlots.get(ident),
                incoming: { bucket: "other" },
              }).count;
              const matchedInBatch = aisMatched.get(ident) ?? 0;
              if (
                budgetActualsShouldSkipFileAgainstAis({
                  existingAisCount,
                  matchedInBatch,
                })
              ) {
                skipped++;
                aisMatched.set(ident, matchedInBatch + 1);
                continue;
              }
            }
            const seen =
              contentSeen.get(normalized.accountId) ?? new Set<string>();
            seen.add(contentKey);
            contentSeen.set(normalized.accountId, seen);
          }
        }

        const householdId =
          householdByAccount.get(normalized.accountId) ?? null;
        const sealed = sealBudgetBookFieldsWithDek(
          householdId,
          bookDekFor(householdId),
          {
            payee: stored.payee,
            bankPayee: stored.bankPayee,
            notes: normalized.notes,
          },
        );
        const [row] = await db
          .insert(budgetTransactions)
          .values({
            userId,
            date: tx.date,
            payee: sealed.payee ?? stored.payee,
            bankPayee: sealed.bankPayee,
            amount: String(normalized.amount),
            flow: normalized.flow,
            category: normalized.category,
            notes: sealed.notes,
            accountId: normalized.accountId,
            statementId: normalized.statementId,
            importHash: normalized.importHash,
            importNote: normalized.importNote,
            cleared: normalized.cleared ?? false,
          })
          .returning();

        if (!row) {
          skipped++;
          continue;
        }

        const mapped = mapRow({
          ...row,
          date: String(row.date),
          payee: stored.payee,
          bankPayee: stored.bankPayee,
          notes: normalized.notes,
        });
        created.push(mapped);
        if (normalized.importHash) {
          storedHashes.add(normalized.importHash);
        }
        if (isBankAisImportHash(normalized.importHash)) {
          const ident = budgetActualsSoftIdentityKey({
            accountId: normalized.accountId,
            date: tx.date,
            amount: Number(normalized.amount),
            flow: normalized.flow,
          });
          if (ident) {
            // A Holen row saved in this batch is an "other" slot.
            const prev = softSlots.get(ident);
            softSlots.set(ident, {
              ...prev, // keep C-1 hidden / visible texts
              count: (prev?.count ?? 0) + 1,
              openBanking: true,
              otherSlots: (prev?.otherSlots ?? 0) + 1,
              otherOpenBanking: true,
              refSlots: { ...(prev?.refSlots ?? {}) },
            });
            if (
              normalized.importHash &&
              !isBankAisContentImportHash(normalized.importHash)
            ) {
              const list = aisIdentityRows.get(ident) ?? [];
              list.push({
                importHash: normalized.importHash,
                payee: normalized.payee,
                bankPayee: normalized.bankPayee,
                accountId: normalized.accountId,
              });
              aisIdentityRows.set(ident, list);
            }
          }
        }
        const key = `${tx.date}|${normalized.category}|${normalized.flow}`;
        rollupBuckets.set(key, {
          date: tx.date,
          category: normalized.category,
          flow: normalized.flow,
        });
      } catch (err) {
        if (err instanceof DomainError) {
          failed += 1;
          continue;
        }
        throw err;
      }
    }

    let replaced = 0;
    if (input.replaceFileImport) {
      // Keep old plain-`ref:` rows of servicer lines too (dual lookup).
      const keep = bankCsvReplaceKeepHashes(
        writeTransactions.map((tx) => tx.importHash),
        keepLegacyHashes,
      );
      const bounds = monthDateBoundsFromIsoDates(
        input.transactions.map((tx) => tx.date),
      );
      if (keep.size > 0 && bounds) {
        const existing = await db
          .select({
            id: budgetTransactions.id,
            importHash: budgetTransactions.importHash,
            date: budgetTransactions.date,
            category: budgetTransactions.category,
            flow: budgetTransactions.flow,
            accountId: budgetTransactions.accountId,
            splitRole: budgetTransactions.splitRole,
            splitParentId: budgetTransactions.splitParentId,
          })
          .from(budgetTransactions)
          .where(
            and(
              eq(budgetTransactions.userId, userId),
              gte(budgetTransactions.date, bounds.start),
              lte(budgetTransactions.date, bounds.end),
            ),
          );
        const { orphanIds, rollupKeys } = collectBankCsvReplacePlan(
          existing.map((row) => ({
            id: row.id,
            importHash: row.importHash,
            date: String(row.date),
            category: row.category,
            flow: row.flow,
            accountId: row.accountId,
            splitRole: budgetSplitRoleOf(row.splitRole),
            splitParentId: row.splitParentId,
          })),
          keep,
          bounds.monthKeys,
          new Set(
            writeTransactions
              .map((tx) => tx.accountId?.trim())
              .filter((id): id is string => Boolean(id)),
          ),
        );
        if (orphanIds.length > 0) {
          await db
            .delete(budgetTransactions)
            .where(
              and(
                eq(budgetTransactions.userId, userId),
                inArray(budgetTransactions.id, orphanIds),
              ),
            );
          replaced = orphanIds.length;
          for (const bucket of rollupKeys) {
            const key = `${bucket.date}|${bucket.category}|${bucket.flow}`;
            if (!rollupBuckets.has(key)) {
              rollupBuckets.set(key, bucket);
            }
          }
        }
      }
    }

    for (const bucket of healedLeftover.rollupKeys) {
      const key = `${bucket.date}|${bucket.category}|${bucket.flow}`;
      rollupBuckets.set(key, bucket);
    }

    if (created.length > 0) {
      const paired = await applyUniqueInternalTransferPairsInDb({
        db,
        userId,
        created,
        listedAccounts,
      });
      if (paired.recategorizedIds.length > 0) {
        const recategorized = new Set(paired.recategorizedIds);
        for (let i = 0; i < created.length; i++) {
          const row = created[i];
          if (!row || !recategorized.has(row.id)) continue;
          created[i] = {
            ...row,
            category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          };
        }
        for (const bucket of paired.rollupKeys) {
          const key = `${bucket.date}|${bucket.category}|${bucket.flow}`;
          rollupBuckets.set(key, bucket);
        }
      }
    }

    await pruneSupersededLegacyBucketMigrationsForBuckets(
      db,
      userId,
      rollupBuckets.values(),
    );

    for (const bucket of rollupBuckets.values()) {
      await rollupForTransaction(
        db,
        userId,
        bucket.date,
        bucket.category,
        bucket.flow,
      );
    }

    if (created.length > 0) {
      void recordRealDataActivation(actorId, "budget_actual");
      const cashPost = await postMatchedCashWithdrawalTransfers(
        db,
        userId,
        created.map((row) => ({
          budgetTransactionId: row.id,
          accountId: row.accountId,
          date: row.date,
          amount: row.amount,
          payee: row.payee,
          bankPayee: row.bankPayee,
          flow: row.flow,
          cleared: row.cleared,
          splitRole: row.splitRole,
        })),
      );
      if (cashPost.blockedIds.length > 0) {
        const blocked = new Set(cashPost.blockedIds);
        await db
          .update(budgetTransactions)
          .set({ category: "Other", updatedAt: new Date() })
          .where(
            and(
              eq(budgetTransactions.userId, userId),
              inArray(budgetTransactions.id, cashPost.blockedIds),
              eq(budgetTransactions.category, BUDGET_ACCOUNT_TRANSFER_CATEGORY),
            ),
          );
        const reroll: {
          date: string;
          category: string;
          flow: "income" | "expense";
        }[] = [];
        for (const row of created) {
          if (!blocked.has(row.id)) continue;
          if (row.category !== BUDGET_ACCOUNT_TRANSFER_CATEGORY) continue;
          const flow = row.flow;
          reroll.push({ date: row.date, category: row.category, flow });
          reroll.push({ date: row.date, category: "Other", flow });
          row.category = "Other";
        }
        for (const bucket of reroll) {
          await rollupForTransaction(
            db,
            userId,
            bucket.date,
            bucket.category,
            bucket.flow,
          );
        }
      }
      if (cashPost.heldIds.length > 0) {
        const held = new Set(cashPost.heldIds);
        await db
          .update(budgetTransactions)
          .set({
            category: CASH_WITHDRAWAL_SPENDING_CATEGORY,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(budgetTransactions.userId, userId),
              inArray(budgetTransactions.id, cashPost.heldIds),
              eq(budgetTransactions.category, BUDGET_ACCOUNT_TRANSFER_CATEGORY),
            ),
          );
        for (const row of created) {
          if (!held.has(row.id)) continue;
          if (row.category !== BUDGET_ACCOUNT_TRANSFER_CATEGORY) continue;
          const flow = row.flow;
          await rollupForTransaction(db, userId, row.date, row.category, flow);
          row.category = CASH_WITHDRAWAL_SPENDING_CATEGORY;
          await rollupForTransaction(db, userId, row.date, row.category, flow);
        }
      }
    }

    await assertDesignatedPortemonnaieNonNegative(
      db,
      userId,
      created.map((row) => row.accountId),
    );
    const checked = await checkImportBalanceParity(db, userId, {
      envelope: writeStatement,
      statement,
      createdRows: created,
    });
    return {
      created,
      skipped,
      replaced,
      refreshed,
      linked,
      failed,
      ...checked,
    };
  });

  if (
    result.created.length > 0 ||
    result.refreshed > 0 ||
    result.replaced > 0 ||
    result.linked > 0
  ) {
    await recordStaffDomainMutation({
      actorUserId: actorId,
      action: "data.budget_tx.bulk_create",
      entityType: "budget_transaction",
      metadata: {
        createdCount: result.created.length,
        skipped: result.skipped,
        failed: result.failed,
        replaced: result.replaced,
        refreshed: result.refreshed,
        linked: result.linked,
        dataUserId: userId,
      },
    });
  }
  return { ...result, starterRulesCreated: starter.created };
}
