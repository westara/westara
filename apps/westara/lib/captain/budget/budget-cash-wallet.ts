/**
 * Bargeld P0 server side: card overview, one-tap wallet + link, undo.
 * Deposits stay with postMatchedCashWithdrawalTransfers / syncCashWithdrawalTinBalance.
 */

import "server-only";

import { and, desc, eq, gte, inArray, like, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  accountCreateContext,
  insertAccountSettingsInDb,
} from "@/lib/captain/accounts/accounts-settings-write";
import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  CASH_DEPOSIT_LOGBOOK_REF_PREFIX,
  type CashDepositItem,
  cashDepositItems,
} from "@/lib/captain/budget/budget-cash-deposit-shared";
import { assertPortemonnaieBalance } from "@/lib/captain/budget/budget-cash-floor";
import { linkedAccountIds } from "@/lib/captain/budget/budget-cash-linked-accounts";
import { canWriteCashWalletAccount } from "@/lib/captain/budget/budget-cash-members-shared";
import {
  type CashDoneSplit,
  cashDoneSplits,
  recentCashChipCategories,
} from "@/lib/captain/budget/budget-cash-split-s3-shared";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import {
  berlinCashToday,
  buildCashOverview,
  CASH_SETUP_LOOKBACK_DAYS,
  type CashBookingRow,
  type CashOverview,
  type CashScope,
  cashUndoDepositRefs,
  planCashWalletLink,
  planCashWalletUndo,
  portemonnaieReuseAccounts,
  selectFxCashWallets,
  topCashSplitCategories,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import {
  BUDGET_RULE_CASH_WITHDRAWAL_PRIORITY,
  CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX,
  cashWithdrawalClusterNeedle,
  isCashWithdrawalSplitSource,
  isEligibleCashTinAccount,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { createBudgetRule } from "@/lib/captain/budget/budget-rules";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { loadCashWalletSettings } from "@/lib/captain/budget/cash-wallet-settings";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { revalidateFleetBridgeCachesAsync } from "@/lib/captain/fleet/invalidate-fleet-caches";
import type { CaptainDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import {
  accounts,
  budgetRules,
  budgetTransactions,
  transactions,
} from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

/** Suggestions look back further than the card. */
const CASH_SUGGESTION_LOOKBACK_DAYS = 365;
const CASH_BOOKING_ROW_CAP = 2000;

export type CashOverviewPayload = CashOverview & {
  /** D7: the viewer's 5 most recently used expense categories. */
  suggestions: string[];
  /** S3: the viewer's split withdrawals, undoable from the Verlauf. */
  splits: CashDoneSplit[];
  /** S4 D2 (flag on): Offen deposits / deposits found without a wallet. */
  deposits?: { open: CashDepositItem[]; noWalletOffer: CashDepositItem[] };
  /** S4-c (D4, flag on): manual non-EUR wallets, shown dimmed, never in totals. */
  fxWallets?: CashFxWallet[];
};

export type CashFxWallet = {
  id: string;
  name: string;
  currency: string;
  balance: number;
};

/** The client only ever names the link; undo reads everything else from it. */
export type CashWalletUndoToken = {
  linkId: string;
};

function berlinToday(now = new Date()): string {
  return berlinCashToday(now);
}

function shiftDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function num(value: string | number | null | undefined): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function isoCreated(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

async function loadScopedAccounts(db: CaptainDb, userIds: readonly string[]) {
  return db
    .select({
      id: accounts.id,
      userId: accounts.userId,
      householdId: accounts.householdId,
      ownerLabel: accounts.ownerLabel,
      name: accounts.name,
      accountType: accounts.accountType,
      isActive: accounts.isActive,
      connectionStatus: accounts.connectionStatus,
      nativeCurrency: accounts.nativeCurrency,
      attribution: accounts.attribution,
      createdAt: accounts.createdAt,
      cashOrigin: accounts.cashOrigin,
      isPortemonnaie: accounts.isPortemonnaie,
      cashExplainerDismissedAt: accounts.cashExplainerDismissedAt,
    })
    .from(accounts)
    .where(ledgerUserIdPredicate(accounts.userId, userIds));
}

/** Card balances: the shared Bargeld balance (logbook + bookings). */
async function walletBalances(
  db: CaptainDb,
  userIds: readonly string[],
  walletIds: readonly string[],
): Promise<Map<string, number>> {
  return loadCashWalletBalances(db, userIds, walletIds);
}

/**
 * Portemonnaie writes need an explicit same-household ?person= pick when the
 * wallet is not the actor's. Outside the household → 403.
 */
export async function assertCashWalletWriteAllowed(
  db: CaptainDb,
  input: {
    actorUserId: string;
    personFilter: HouseholdPersonFilter;
    memberUserIds: readonly string[];
    accountId: string | null | undefined;
  },
): Promise<void> {
  if (!input.accountId) return;
  const [row] = await db
    .select({
      userId: accounts.userId,
      isPortemonnaie: accounts.isPortemonnaie,
    })
    .from(accounts)
    .where(eq(accounts.id, input.accountId))
    .limit(1);
  if (!row) return;
  if (
    !canWriteCashWalletAccount({
      actorUserId: input.actorUserId,
      accountUserId: row.userId,
      isPortemonnaie: row.isPortemonnaie,
      personFilter: input.personFilter,
      householdMemberUserIds: input.memberUserIds,
    })
  ) {
    throw new DomainError("CASH_WALLET_OWN_ONLY", { httpStatus: 403 });
  }
}

/** Übersicht Bargeld card. Household + member scoped (B3). */
export async function loadCashOverview(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<CashOverviewPayload> {
  const portemonnaieOn = await isPortemonnaieEnabledForUser(actorUserId);
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const scope: CashScope = {
    householdId: ledger.householdId,
    userIds: ledger.filterUserIds,
  };
  const today = berlinToday();
  return withHouseholdLedgerDb(ledger, async (db) => {
    const userIds = scope.userIds;
    const [links, accountRows] = await Promise.all([
      db
        .select()
        .from(cashWalletLinks)
        .where(ledgerUserIdPredicate(cashWalletLinks.userId, userIds)),
      loadScopedAccounts(db, userIds),
    ]);
    const walletIds = [...new Set(links.map((link) => link.walletAccountId))];
    const cashRows = accountRows.filter(
      (row) =>
        row.accountType === "bank_cash" &&
        row.isActive &&
        !walletIds.includes(row.id),
    );
    const bankLinked = new Set<string>();
    for (const userId of userIds) {
      const ids = accountRows
        .filter((row) => row.userId === userId)
        .map((row) => row.id);
      for (const id of await linkedAccountIds(db, userId, ids)) {
        bankLinked.add(id);
      }
    }
    const balanceIds = [...walletIds, ...cashRows.map((row) => row.id)];
    const [balances, deposits, rawBookings] = await Promise.all([
      walletBalances(db, userIds, balanceIds),
      walletIds.length === 0
        ? Promise.resolve([])
        : db
            .select({
              externalRef: transactions.externalRef,
              accountId: transactions.accountId,
              amount: transactions.amountEur,
            })
            .from(transactions)
            .where(
              and(
                ledgerUserIdPredicate(transactions.userId, userIds),
                inArray(transactions.accountId, walletIds),
                like(
                  transactions.externalRef,
                  `${CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX}%`,
                ),
              ),
            ),
      db
        .select({
          id: budgetTransactions.id,
          userId: budgetTransactions.userId,
          accountId: budgetTransactions.accountId,
          date: budgetTransactions.date,
          amount: budgetTransactions.amount,
          payee: budgetTransactions.payee,
          bankPayee: budgetTransactions.bankPayee,
          flow: budgetTransactions.flow,
          splitRole: budgetTransactions.splitRole,
          splitParentId: budgetTransactions.splitParentId,
          category: budgetTransactions.category,
          notes: budgetTransactions.notes,
        })
        .from(budgetTransactions)
        .where(
          and(
            ledgerUserIdPredicate(budgetTransactions.userId, userIds),
            // Income only with the flag on: S4 D2 Giro deposits.
            portemonnaieOn
              ? inArray(budgetTransactions.flow, ["expense", "income"])
              : eq(budgetTransactions.flow, "expense"),
            gte(
              budgetTransactions.date,
              shiftDays(today, -CASH_SUGGESTION_LOOKBACK_DAYS),
            ),
            // A reconciled-away twin is never a second open ATM slip.
            notClearedHashedTwinClause(),
          ),
        )
        // Newest first so the cap never drops a fresh ATM slip.
        .orderBy(desc(budgetTransactions.date))
        .limit(CASH_BOOKING_ROW_CAP),
    ]);
    const revealed = await revealBudgetTransactionRows(
      rawBookings.map((row) => ({ ...row })),
    );
    const incomeRows = revealed.filter((row) => row.flow === "income");
    const expenseRevealed = revealed.filter((row) => row.flow !== "income");
    const bookings: CashBookingRow[] = expenseRevealed.map((row) => ({
      id: row.id,
      userId: row.userId,
      accountId: row.accountId,
      date: String(row.date),
      amount: num(row.amount),
      payee: row.payee,
      bankPayee: row.bankPayee,
      flow: row.flow,
      splitRole: row.splitRole,
      category: row.category,
      splitParentId: row.splitParentId,
      notes: row.notes ?? null,
    }));
    const comingEnabled = portemonnaieOn;
    const atmIdentityIds = new Set(
      bookings
        .filter(
          (row) =>
            row.splitRole === "identity" &&
            isCashWithdrawalSplitSource(row.payee, row.bankPayee),
        )
        .map((row) => row.id),
    );
    // D7 (flag on): chips follow the viewing person's own expense bookings.
    // Flag off: main's top past-split categories, unchanged.
    const suggestions = comingEnabled
      ? recentCashChipCategories(
          revealed.map((row) => ({
            userId: row.userId,
            date: String(row.date),
            flow: row.flow,
            category: row.category,
            splitRole: row.splitRole,
          })),
          actorUserId,
        )
      : topCashSplitCategories(
          revealed
            .filter(
              (row) =>
                row.splitRole === "leg" &&
                row.splitParentId != null &&
                atmIdentityIds.has(row.splitParentId),
            )
            .map((row) => ({ category: row.category, date: String(row.date) })),
        );
    const splitLinks = links.map((link) => ({
      bankAccountId: link.bankAccountId,
      applyFrom: String(link.applyFrom).slice(0, 10),
    }));
    // Verlauf undo list: flag on only.
    const splits = comingEnabled
      ? cashDoneSplits(
          bookings.map((row) => ({ ...row, amount: row.amount })),
          actorUserId,
          (row) => {
            const accountId = (row as { accountId?: string | null }).accountId;
            return (
              splitLinks
                .filter((link) => link.bankAccountId === accountId)
                .map((link) => link.applyFrom)
                .sort()[0] ?? null
            );
          },
        )
      : [];
    const walletSet = new Set(walletIds);
    const overview = buildCashOverview({
      scope,
      today,
      forwardOnlyCutOff: comingEnabled,
      autoRestOpen: comingEnabled,
      bookings,
      deposits: deposits.map((row) => ({
        externalRef: row.externalRef,
        accountId: row.accountId,
        amount: num(row.amount),
      })),
      wallets: accountRows
        .filter((row) => walletSet.has(row.id) && row.isActive)
        .map((row) => ({
          id: row.id,
          userId: row.userId,
          householdId: row.householdId,
          ownerLabel: row.ownerLabel,
          name: row.name,
          balance: balances.get(row.id) ?? 0,
          createdAt: isoCreated(row.createdAt),
          isPortemonnaie: row.isPortemonnaie,
          hasBankLink: bankLinked.has(row.id),
          connectionStatus: row.connectionStatus,
          nativeCurrency: row.nativeCurrency,
          accountType: row.accountType,
          // S4-a (D1): "first" only for an auto-created, undismissed wallet.
          ...(comingEnabled &&
          row.cashOrigin === "auto" &&
          !row.cashExplainerDismissedAt
            ? { firstExplainer: true as const }
            : {}),
        })),
      bankAccounts: accountRows.filter((row) => !walletSet.has(row.id)),
      cashAccounts: cashRows.map((row) => ({
        id: row.id,
        userId: row.userId,
        householdId: row.householdId,
        ownerLabel: row.ownerLabel,
        name: row.name,
        balance: balances.get(row.id) ?? 0,
        createdAt: isoCreated(row.createdAt),
        accountType: row.accountType,
        isActive: row.isActive,
        connectionStatus: row.connectionStatus,
        nativeCurrency: row.nativeCurrency,
        hasBankLink: bankLinked.has(row.id),
        isPortemonnaie: row.isPortemonnaie,
      })),
      links: links.map((link) => ({
        id: link.id,
        userId: link.userId,
        bankAccountId: link.bankAccountId,
        walletAccountId: link.walletAccountId,
        applyFrom: String(link.applyFrom),
      })),
      ...(personFilter.kind === "all" ? { openActorUserId: actorUserId } : {}),
    });
    // the sheet's undo after an append restores these lines.
    const open = comingEnabled
      ? overview.open.map((row) =>
          row.partlySplit
            ? {
                ...row,
                existingParts: revealed
                  .filter(
                    (leg) =>
                      leg.splitRole === "leg" &&
                      leg.splitParentId === row.budgetTransactionId &&
                      leg.category !== BUDGET_ACCOUNT_TRANSFER_CATEGORY,
                  )
                  .map((leg) => ({
                    amount: Math.abs(num(leg.amount)),
                    category: leg.category ?? "",
                    notes: leg.notes ?? null,
                  })),
              }
            : row,
        )
      : overview.open;
    const bookedDepositRefs = comingEnabled
      ? await db
          .select({ externalRef: transactions.externalRef })
          .from(transactions)
          .where(
            and(
              ledgerUserIdPredicate(transactions.userId, userIds),
              like(
                transactions.externalRef,
                `${CASH_DEPOSIT_LOGBOOK_REF_PREFIX}%`,
              ),
            ),
          )
      : [];
    const giroDeposits = comingEnabled
      ? cashDepositItems({
          assigned: new Set(
            bookedDepositRefs.map((row) =>
              (row.externalRef ?? "").slice(
                CASH_DEPOSIT_LOGBOOK_REF_PREFIX.length,
              ),
            ),
          ),
          bookings: incomeRows.map((row) => ({
            id: row.id,
            userId: row.userId,
            accountId: row.accountId,
            date: String(row.date),
            amount: num(row.amount),
            flow: row.flow,
            payee: row.payee,
            bankPayee: row.bankPayee,
            splitRole: row.splitRole,
          })),
          banks: accountRows
            .filter((row) => !walletSet.has(row.id) && row.isActive)
            .map((row) => ({
              id: row.id,
              userId: row.userId,
              attribution: row.attribution,
              accountType: row.accountType,
            })),
          links: links.map((link) => ({
            bankAccountId: link.bankAccountId,
            walletAccountId: link.walletAccountId,
            applyFrom: String(link.applyFrom).slice(0, 10),
          })),
          actorUserId,
          hasWallet: overview.wallets.some((w) => w.userId === actorUserId),
          today,
        })
      : undefined;
    const fxWallets: CashFxWallet[] | undefined = comingEnabled
      ? selectFxCashWallets(
          accountRows
            .filter((row) => row.accountType === "bank_cash")
            .map((row) => ({
              id: row.id,
              name: row.name,
              balance: balances.get(row.id) ?? 0,
              accountType: row.accountType,
              nativeCurrency: row.nativeCurrency,
              connectionStatus: row.connectionStatus,
              isActive: row.isActive,
              hasBankLink: bankLinked.has(row.id),
              isPortemonnaie: row.isPortemonnaie,
              isLinkedWallet: walletSet.has(row.id),
            })),
        )
      : undefined;
    return {
      ...overview,
      open,
      suggestions,
      splits,
      ...(giroDeposits ? { deposits: giroDeposits } : {}),
      ...(fxWallets && fxWallets.length > 0 ? { fxWallets } : {}),
    };
  });
}

function isUniqueViolation(err: unknown): boolean {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur && typeof cur === "object"; i += 1) {
    if ((cur as { code?: string }).code === "23505") return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

/** Sentinel: another call linked this bank first; roll this tx back. */
class CashWalletLinkLostRace extends Error {}

/** Default wallet name in an explicit locale (no request scope needed). */
export function cashWalletDefaultName(
  locale: string | null | undefined,
  ownerLabel: string | null,
): string {
  const template =
    (
      productMessagesForLocale(locale) as {
        cash?: { wallet?: { defaultName?: string } };
      }
    ).cash?.wallet?.defaultName ?? "Wallet {ownerLabel}";
  return template
    .replace("{ownerLabel}", ownerLabel ?? "")
    .trim()
    .slice(0, 80);
}

/**
 * Turn one manual EUR Bargeld account into this member's Portemonnaie.
 * Refuses a Giro/savings/card title, open banking, and a second EUR wallet.
 */
export async function promoteCashAccountToPortemonnaie(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<void> {
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);
  await withHouseholdLedgerWrite(ledger, async (db) => {
    const [row] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        name: accounts.name,
        accountType: accounts.accountType,
        isActive: accounts.isActive,
        connectionStatus: accounts.connectionStatus,
        nativeCurrency: accounts.nativeCurrency,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
      .limit(1);
    if (!row) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    if (row.isPortemonnaie) return;
    const linked = await linkedAccountIds(db, userId, [row.id]);
    if (
      !isEligibleCashTinAccount({ ...row, hasBankLink: linked.has(row.id) })
    ) {
      throw new DomainError("PORTEMONNAIE_NOT_CASH", { httpStatus: 409 });
    }
    const [other] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.isPortemonnaie, true),
          sql`upper(${accounts.nativeCurrency}) = 'EUR'`,
          sql`${accounts.id} <> ${row.id}`,
        ),
      )
      .limit(1);
    if (other)
      throw new DomainError("PORTEMONNAIE_EXISTS", { httpStatus: 409 });
    const balance =
      (await loadCashWalletBalances(db, [userId], [row.id])).get(row.id) ?? 0;
    assertPortemonnaieBalance(balance);
    await db
      .update(accounts)
      .set({ isPortemonnaie: true })
      .where(and(eq(accounts.id, row.id), eq(accounts.userId, userId)));
    await refreshWalletHoldingWithDb(db, userId, row.id);
  });
}

/**
 * One tap: the bank owner's wallet (existing one of the same owner, else a new
 * manual Bargeld at 0) + link from today on + ATM rules. Forward-only (B1).
 */
export async function createCashWalletLink(
  actorUserId: string,
  input: { bankAccountId: string; walletName?: string | null },
  personFilter: HouseholdPersonFilter = { kind: "me" },
  options?: { origin?: "manual" | "auto" },
): Promise<CashWalletUndoToken> {
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);
  const today = berlinToday();
  const prepared = await withHouseholdLedgerDb(ledger, async (db) => {
    const accountRows = await loadScopedAccounts(db, [userId]);
    const bank = accountRows.find((row) => row.id === input.bankAccountId);
    if (!bank) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    const links = await db
      .select()
      .from(cashWalletLinks)
      .where(eq(cashWalletLinks.userId, userId));
    // Idempotent per (user, bank account): a retry gets the same link back.
    const already = links.find((link) => link.bankAccountId === bank.id);
    if (already) return { existingLinkId: already.id } as const;
    const walletIds = new Set(links.map((link) => link.walletAccountId));
    // Reuse this member's Portemonnaie, or the wallet a link already points
    // at. A plain Bargeld book is not adopted. Open banking is never reused.
    const reuseIds = accountRows
      .filter((row) => row.id !== bank.id && row.accountType === "bank_cash")
      .map((row) => row.id);
    const bankLinked = await linkedAccountIds(db, userId, reuseIds);
    const plan = planCashWalletLink({
      bank,
      wallets: portemonnaieReuseAccounts(
        accountRows
          .filter((row) => reuseIds.includes(row.id))
          .map((row) => ({ ...row, hasBankLink: bankLinked.has(row.id) })),
        walletIds,
      ),
    });
    const slips = await db
      .select({
        accountId: budgetTransactions.accountId,
        payee: budgetTransactions.payee,
        bankPayee: budgetTransactions.bankPayee,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.accountId, bank.id),
          eq(budgetTransactions.flow, "expense"),
          gte(
            budgetTransactions.date,
            shiftDays(today, -CASH_SETUP_LOOKBACK_DAYS),
          ),
        ),
      )
      .limit(CASH_BOOKING_ROW_CAP);
    const revealed = await revealBudgetTransactionRows(slips);
    const needles = new Set<string>();
    for (const row of revealed) {
      const needle =
        cashWithdrawalClusterNeedle(row.bankPayee) ??
        cashWithdrawalClusterNeedle(row.payee);
      if (needle) needles.add(needle);
    }
    const existingRules = await db
      .select({ id: budgetRules.id })
      .from(budgetRules)
      .where(eq(budgetRules.userId, userId));
    const settings = await loadCashWalletSettings(db, userId);
    return {
      existingLinkId: null,
      bank,
      plan,
      locale: settings.locale,
      needles: [...needles],
      existingRuleIds: new Set(existingRules.map((row) => row.id)),
    };
  });
  if (prepared.existingLinkId) return { linkId: prepared.existingLinkId };
  const prep = prepared as Exclude<typeof prepared, { existingLinkId: string }>;
  const plan = prep.plan;
  if (prep.needles.length === 0) {
    throw new DomainError("CASH_NO_WITHDRAWALS", { httpStatus: 409 });
  }

  // One transaction (race fix): create the wallet only together with a link
  // that won ON CONFLICT (user_id, bank_account_id). A losing concurrent call
  // rolls its wallet back and returns the winner's link: no orphan 0 € wallet.
  // The wallet belongs to the household the member is acting in (the ledger
  // scope /cash reads), not to a personal household the member may still own.
  // Otherwise a member's new Portemonnaie lands outside their own /cash view.
  const createContext =
    prep.plan.kind === "create"
      ? {
          ...(await accountCreateContext(userId, "bank_cash")),
          ...(ledger.householdId ? { householdId: ledger.householdId } : {}),
        }
      : null;
  const walletName =
    input.walletName?.trim().slice(0, 80) ||
    cashWalletDefaultName(
      prep.locale,
      prep.plan.kind === "create" ? prep.plan.ownerLabel : null,
    );
  let won: { linkId: string; walletAccountId: string; walletCreated: boolean };
  try {
    won = await withHouseholdLedgerWrite(ledger, async (db) => {
      let walletAccountId: string;
      let walletCreated = false;
      if (plan.kind === "link") {
        walletAccountId = plan.walletAccountId;
      } else {
        const wallet = await insertAccountSettingsInDb(
          db,
          userId,
          createContext as NonNullable<typeof createContext>,
          {
            name: walletName,
            accountType: "bank_cash",
            ownerLabel: plan.ownerLabel,
            nativeCurrency: "EUR",
          },
        );
        walletAccountId = wallet.id;
        walletCreated = true;
        // S4-a (D1): only the auto-create path marks the wallet auto.
        if (options?.origin === "auto") {
          await db
            .update(accounts)
            .set({ cashOrigin: "auto" })
            .where(
              and(eq(accounts.id, wallet.id), eq(accounts.userId, userId)),
            );
        }
      }
      // One EUR Portemonnaie per member. A reused wallet is flagged too,
      // unless this member already has one. Open banking is cleared by the
      // database trigger. Savepoint: a concurrent flag must not abort the link.
      try {
        await db.transaction(async (sp) => {
          await sp
            .update(accounts)
            .set({ isPortemonnaie: true })
            .where(
              and(
                eq(accounts.id, walletAccountId),
                eq(accounts.userId, userId),
                sql`not exists (
                  select 1 from ${accounts} as a2
                  where a2.user_id = "accounts"."user_id"
                    and a2.id <> "accounts"."id"
                    and a2.is_portemonnaie
                    and upper(a2.base_currency) = 'EUR'
                )`,
              ),
            );
        });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
      // Link first: the rules below then only ever deposit from today on.
      const [link] = await db
        .insert(cashWalletLinks)
        .values({
          userId,
          bankAccountId: prep.bank.id,
          walletAccountId,
          applyFrom: today,
          walletCreated,
        })
        .onConflictDoNothing({
          target: [cashWalletLinks.userId, cashWalletLinks.bankAccountId],
        })
        .returning({ id: cashWalletLinks.id });
      if (!link) throw new CashWalletLinkLostRace();
      return { linkId: link.id, walletAccountId, walletCreated };
    });
  } catch (error) {
    // Lost the link, or a concurrent wallet took the same slug: the winner's
    // link is committed by now (its insert blocked ours until commit).
    if (
      !(error instanceof CashWalletLinkLostRace) &&
      !isUniqueViolation(error)
    ) {
      throw error;
    }
    const [winner] = await withHouseholdLedgerDb(ledger, (db) =>
      db
        .select({ id: cashWalletLinks.id })
        .from(cashWalletLinks)
        .where(
          and(
            eq(cashWalletLinks.userId, userId),
            eq(cashWalletLinks.bankAccountId, prep.bank.id),
          ),
        )
        .limit(1),
    );
    if (!winner) throw new DomainError("CASH_WALLET_LINK_FAILED");
    return { linkId: winner.id };
  }
  const link = { id: won.linkId };
  const walletAccountId = won.walletAccountId;
  if (won.walletCreated) {
    await recordStaffDomainMutation({
      actorUserId: ledger.actorUserId,
      action: "data.account.create",
      entityType: "account",
      entityId: walletAccountId,
      metadata: { accountType: "bank_cash", dataUserId: userId },
    });
  }

  const ruleIds: string[] = [];
  for (const needle of prep.needles) {
    const { row } = await createBudgetRule(
      actorUserId,
      {
        payeeContains: needle,
        category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        flow: "expense",
        destinationAccountId: walletAccountId,
        hostAccountIds: [prep.bank.id],
        priority: BUDGET_RULE_CASH_WITHDRAWAL_PRIORITY,
        source: "user",
        onConflict: "use_existing",
      },
      personFilter,
    );
    if (!prep.existingRuleIds.has(row.id)) ruleIds.push(row.id);
  }
  if (ruleIds.length > 0) {
    await withHouseholdLedgerWrite(ledger, (db) =>
      db
        .update(cashWalletLinks)
        .set({ createdRuleIds: ruleIds })
        .where(
          and(
            eq(cashWalletLinks.userId, userId),
            eq(cashWalletLinks.id, link.id),
          ),
        ),
    );
  }
  await revalidateFleetBridgeCachesAsync(userId);
  return { linkId: link.id };
}

/**
 * Undo: drop the link, the rules it made, its deposits since applyFrom and a
 * wallet it created. Only server-stored link state decides (never the client).
 */
export async function undoCashWalletLink(
  actorUserId: string,
  token: CashWalletUndoToken,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{ removedDeposits: number }> {
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);
  const removed = await withHouseholdLedgerWrite(ledger, async (db) => {
    const [link] = await db
      .select()
      .from(cashWalletLinks)
      .where(
        and(
          eq(cashWalletLinks.userId, userId),
          eq(cashWalletLinks.id, token.linkId),
        ),
      )
      .limit(1);
    if (!link) {
      throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    }
    const deposits = await db
      .select({
        id: transactions.id,
        externalRef: transactions.externalRef,
        accountId: transactions.accountId,
        symbol: transactions.symbol,
        amount: transactions.amountEur,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, link.walletAccountId),
          like(
            transactions.externalRef,
            `${CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX}%`,
          ),
        ),
      );
    const bookingIds = deposits
      .map((row) =>
        (row.externalRef ?? "").slice(
          CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX.length,
        ),
      )
      .filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    const bookingRows =
      bookingIds.length === 0
        ? []
        : await db
            .select({
              id: budgetTransactions.id,
              accountId: budgetTransactions.accountId,
              date: budgetTransactions.date,
            })
            .from(budgetTransactions)
            .where(
              and(
                eq(budgetTransactions.userId, userId),
                inArray(budgetTransactions.id, bookingIds),
              ),
            );
    const refs = new Set(
      cashUndoDepositRefs({
        link: { ...link, applyFrom: String(link.applyFrom) },
        deposits: deposits.map((row) => ({
          externalRef: row.externalRef,
          accountId: row.accountId,
          amount: num(row.amount),
        })),
        bookingById: new Map(
          bookingRows.map((row) => [
            row.id,
            { accountId: row.accountId, date: String(row.date) },
          ]),
        ),
      }),
    );
    const doomed = deposits.filter((row) => refs.has(row.externalRef ?? ""));
    if (doomed.length > 0) {
      await db.delete(transactions).where(
        and(
          eq(transactions.userId, userId),
          inArray(
            transactions.id,
            doomed.map((row) => row.id),
          ),
        ),
      );
    }
    await db.delete(cashWalletLinks).where(eq(cashWalletLinks.id, link.id));
    const rules = await db
      .select({
        id: budgetRules.id,
        destinationAccountId: budgetRules.destinationAccountId,
      })
      .from(budgetRules)
      .where(eq(budgetRules.userId, userId));
    const plan = planCashWalletUndo({
      link: {
        ...link,
        applyFrom: String(link.applyFrom),
        createdRuleIds: link.createdRuleIds ?? [],
      },
      rules,
    });
    if (plan.deleteRuleIds.length > 0) {
      await db
        .delete(budgetRules)
        .where(
          and(
            eq(budgetRules.userId, userId),
            inArray(budgetRules.id, plan.deleteRuleIds),
          ),
        );
    }
    if (plan.deleteWalletAccountId) {
      await db
        .delete(accounts)
        .where(
          and(
            eq(accounts.userId, userId),
            eq(accounts.id, plan.deleteWalletAccountId),
          ),
        );
    } else if (doomed.length > 0) {
      await refreshWalletHoldingWithDb(db, userId, link.walletAccountId);
    }
    return doomed.length;
  });
  await revalidateFleetBridgeCachesAsync(userId);
  return { removedDeposits: removed };
}
