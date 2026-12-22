/**
 * Portemonnaie S5: Ops-only synthetic seed for QA households (smoke plan Q5).
 *
 * - Super-admin only (route), and only for a household returned by
 *   opsQaSeedHouseholdAllowlist() (frozen code set, plus
 *   PORTEMONNAIE_QA_HOUSEHOLD_IDS while that env is still set). The target
 *   user must be a member. An empty env leaves only the code set.
 * - Everything it writes is synthetic and marked: a Giro account with slug
 *   `qa-synthetic-giro-seed`, ATM slips + one Bareinzahlung with the payee
 *   "QA SYNTHETIC", a CHF Sparkonto (stays in net worth) and a CHF
 *   Portemonnaie (out per D4). The synthetic Giro is a bank book, not a
 *   second Portemonnaie. The EUR wallet from the link is the one member
 *   wallet. No real names, IBANs or amounts from users.
 * - Seed rows are written in ONE transaction; the wallet link runs in the
 *   app's own transactions and a failure there undoes the whole seed.
 * - Undo removes it fully: the wallet link (rule + withdrawal deposits),
 *   any deposit booking of the synthetic credit, the seed wallet (only if the
 *   seed created it and nothing else uses it) and the synthetic Giro.
 * Running it in prod needs the owner's yes (bundled with the flag ask).
 */

import "server-only";

import { and, eq, inArray, like } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { cashDepositLogbookExternalRef } from "@/lib/captain/budget/budget-cash-deposit-shared";
import {
  createCashWalletLink,
  undoCashWalletLink,
} from "@/lib/captain/budget/budget-cash-wallet";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { postMatchedCashWithdrawalTransfers } from "@/lib/captain/budget/budget-cash-withdrawal";
import { opsQaSeedHouseholdAllowlist } from "@/lib/captain/budget/portemonnaie-enabled-shared";
import {
  finalizeLogbookAccountSymbols,
  insertLogbookTransactionInDb,
} from "@/lib/captain/reports/logbook-transactions-write";
import { withUserDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import {
  accounts,
  budgetTransactions,
  householdMembers,
  transactions,
} from "@/lib/db/domain-schema";

export const QA_SEED_GIRO_SLUG_PREFIX = "qa-synthetic-giro-";
/** Fixed slug: UNIQUE(user_id, slug) allows exactly one seed Giro per user. */
export const QA_SEED_GIRO_SLUG = `${QA_SEED_GIRO_SLUG_PREFIX}seed`;
export const QA_SEED_CHF_AMOUNT = 100;
export const QA_SEED_CHF_ACCOUNTS = [
  {
    kind: "savings",
    slug: "qa-synthetic-sparkonto-chf",
    name: "QA Sparkonto CHF (synthetisch)",
  },
  {
    kind: "wallet",
    slug: "qa-synthetic-wallet-chf",
    name: "QA Portemonnaie CHF (synthetisch)",
  },
] as const;
export const QA_SEED_GIRO_NAME = "QA Giro (synthetisch)";
export const QA_SEED_WALLET_NAME = "QA Portemonnaie (synthetisch)";
export const QA_SEED_PAYEE = "QA SYNTHETIC";
/** Two withdrawals (open2 state) + one deposit (Offen deposit with picker). */
export const QA_SEED_WITHDRAWALS = [120, 50] as const;
export const QA_SEED_DEPOSIT = 200;
/**
 * A Giro with no link younger than this is the winner's phase B, not a dead
 * half seed. Older than this, a crashed seed may be cleared.
 */
export const QA_SEED_HALF_SEED_STALE_MS = 2 * 60 * 1000;

function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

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

async function halfSeedIsStale(
  userId: string,
  giroIds: readonly string[],
): Promise<boolean> {
  const rows = await withUserDb(userId, (db) =>
    db
      .select({ createdAt: accounts.createdAt })
      .from(accounts)
      .where(
        and(eq(accounts.userId, userId), inArray(accounts.id, [...giroIds])),
      ),
  );
  if (rows.length === 0) return false;
  const oldest = rows.reduce(
    (min, row) => Math.min(min, row.createdAt.getTime()),
    Number.POSITIVE_INFINITY,
  );
  return Date.now() - oldest >= QA_SEED_HALF_SEED_STALE_MS;
}

async function syntheticGiroIds(userId: string): Promise<string[]> {
  const rows = await withUserDb(userId, (db) =>
    db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          like(accounts.slug, `${QA_SEED_GIRO_SLUG_PREFIX}%`),
        ),
      ),
  );
  return rows.map((row) => row.id);
}

export type QaSeedResult = {
  giroAccountId: string;
  linkId: string;
  withdrawals: number;
  deposits: number;
  created: boolean;
};

export async function seedPortemonnaieQa(input: {
  householdId: string;
  userId: string;
}): Promise<QaSeedResult> {
  await assertQaTarget(input.householdId, input.userId);
  const { userId } = input;
  const existing = await syntheticGiroIds(userId);
  if (existing.length > 0) {
    const [link] = await withUserDb(userId, (db) =>
      db
        .select({ id: cashWalletLinks.id })
        .from(cashWalletLinks)
        .where(inArray(cashWalletLinks.bankAccountId, existing))
        .limit(1),
    );
    if (link) {
      return {
        giroAccountId: existing[0] as string,
        linkId: link.id,
        withdrawals: 0,
        deposits: 0,
        created: false,
      };
    }
    // Giro without a link: either phase B is still running, or a crashed
    // seed. Do not undo an in-flight seed (that deletes the winner).
    if (!(await halfSeedIsStale(userId, existing))) {
      return {
        giroAccountId: existing[0] as string,
        linkId: "",
        withdrawals: 0,
        deposits: 0,
        created: false,
      };
    }
    await undoPortemonnaieQaSeed(input, { onlyGiroIds: existing });
  }
  const today = berlinToday();
  // Phase A, ONE transaction: every seed row (Giro, slips, CHF accounts and
  // their opening balances). The fixed Giro slug + UNIQUE(user_id, slug) makes
  // a parallel seed lose here (ON CONFLICT DO NOTHING) → it creates nothing.
  const phaseA = await withUserDb(userId, async (db) => {
    const [account] = await db
      .insert(accounts)
      .values({
        userId,
        name: QA_SEED_GIRO_NAME,
        slug: QA_SEED_GIRO_SLUG,
        accountType: "bank_cash",
        nativeCurrency: "EUR",
      })
      .onConflictDoNothing({ target: [accounts.userId, accounts.slug] })
      .returning({ id: accounts.id });
    if (!account) return null;
    const giroId = account.id;
    const inserted = await db
      .insert(budgetTransactions)
      .values([
        ...QA_SEED_WITHDRAWALS.map((amount) => ({
          userId,
          accountId: giroId,
          date: today,
          payee: QA_SEED_PAYEE,
          bankPayee: `Bargeldauszahlung GA 00000000 ${QA_SEED_PAYEE}`,
          amount: amount.toFixed(2),
          flow: "expense" as const,
          category: "Miscellaneous",
        })),
        {
          userId,
          accountId: giroId,
          date: today,
          payee: QA_SEED_PAYEE,
          bankPayee: `Bareinzahlung ${QA_SEED_PAYEE}`,
          amount: QA_SEED_DEPOSIT.toFixed(2),
          flow: "income" as const,
          category: "Miscellaneous",
        },
      ])
      .returning({
        id: budgetTransactions.id,
        amount: budgetTransactions.amount,
        flow: budgetTransactions.flow,
        bankPayee: budgetTransactions.bankPayee,
      });
    // D2 smoke §3 (D4): a CHF Sparkonto stays IN net worth; a CHF
    // Portemonnaie (is_portemonnaie) stays OUT. Both synthetic, CHF 100.
    for (const chf of QA_SEED_CHF_ACCOUNTS) {
      const [row] = await db
        .insert(accounts)
        .values({
          userId,
          name: chf.name,
          slug: chf.slug,
          accountType: "bank_cash",
          nativeCurrency: "CHF",
          ...(chf.kind === "savings"
            ? { savingsAccount: true }
            : { isPortemonnaie: true }),
        })
        .returning({ id: accounts.id });
      const id = row?.id as string;
      await insertLogbookTransactionInDb(db, userId, {
        accountId: id,
        symbol: "CHF",
        name: "Start",
        transactionType: "transfer_in",
        transactionDate: today,
        quantity: QA_SEED_CHF_AMOUNT,
        amountEur: QA_SEED_CHF_AMOUNT,
        currency: "CHF",
        deferSideEffects: true,
      });
      await finalizeLogbookAccountSymbols(db, userId, [
        { accountId: id, symbol: "CHF" },
      ]);
      await refreshWalletHoldingWithDb(db, userId, id);
    }
    return { giro: giroId, slips: inserted };
  });
  if (!phaseA) {
    // Lost the race: the winner's seed stands.
    const [giro] = await syntheticGiroIds(userId);
    return {
      giroAccountId: giro ?? "",
      linkId: "",
      withdrawals: 0,
      deposits: 0,
      created: false,
    };
  }
  const { giro, slips } = phaseA;
  // Phase B: wallet link + withdrawal postings use the app's own transactions
  // (shared code). Any failure → full undo, so no half seed is ever left.
  try {
    const token = await createCashWalletLink(
      userId,
      { bankAccountId: giro, walletName: QA_SEED_WALLET_NAME },
      { kind: "me" },
    );
    const withdrawals = slips.filter((slip) => slip.flow === "expense");
    await withUserDb(userId, (db) =>
      postMatchedCashWithdrawalTransfers(
        db,
        userId,
        withdrawals.map((slip) => ({
          budgetTransactionId: slip.id,
          accountId: giro,
          date: today,
          amount: Number(slip.amount),
          payee: QA_SEED_PAYEE,
          bankPayee: slip.bankPayee,
          flow: "expense" as const,
        })),
      ),
    );
    return {
      giroAccountId: giro,
      linkId: token.linkId,
      withdrawals: withdrawals.length,
      deposits: slips.length - withdrawals.length,
      created: true,
    };
  } catch (error) {
    // Only the Giro this call inserted. A slug-wide undo can delete the
    // other call's replacement seed.
    await undoPortemonnaieQaSeed(input, { onlyGiroIds: [giro] }).catch(
      () => undefined,
    );
    throw error;
  }
}

export type QaUndoResult = { removedAccounts: number; removedRows: number };

export async function undoPortemonnaieQaSeed(
  input: {
    householdId: string;
    userId: string;
  },
  options?: { onlyGiroIds?: readonly string[] },
): Promise<QaUndoResult> {
  await assertQaTarget(input.householdId, input.userId);
  const { userId } = input;
  const known = await syntheticGiroIds(userId);
  const giros = options?.onlyGiroIds
    ? known.filter((id) => options.onlyGiroIds?.includes(id))
    : known;
  if (giros.length === 0) return { removedAccounts: 0, removedRows: 0 };
  const links = await withUserDb(userId, (db) =>
    db
      .select({
        id: cashWalletLinks.id,
        walletAccountId: cashWalletLinks.walletAccountId,
      })
      .from(cashWalletLinks)
      .where(inArray(cashWalletLinks.bankAccountId, giros)),
  );
  for (const link of links) {
    await undoCashWalletLink(userId, { linkId: link.id }, { kind: "me" });
  }
  return withUserDb(userId, async (db) => {
    let removedRows = 0;
    const credits = await db
      .select({ id: budgetTransactions.id })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          inArray(budgetTransactions.accountId, giros),
        ),
      );
    const refs = credits.map((row) => cashDepositLogbookExternalRef(row.id));
    if (refs.length > 0) {
      const gone = await db
        .delete(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            inArray(transactions.externalRef, refs),
          ),
        )
        .returning({
          id: transactions.id,
          accountId: transactions.accountId,
        });
      removedRows += gone.length;
      const refreshed = new Set<string>();
      for (const row of gone) {
        if (refreshed.has(row.accountId)) continue;
        refreshed.add(row.accountId);
        await refreshWalletHoldingWithDb(db, userId, row.accountId);
      }
    }
    const slips = await db
      .delete(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          inArray(budgetTransactions.accountId, giros),
        ),
      )
      .returning({ id: budgetTransactions.id });
    removedRows += slips.length;
    const chfRows = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          inArray(
            accounts.slug,
            QA_SEED_CHF_ACCOUNTS.map((a) => a.slug),
          ),
        ),
      );
    const accountIds = [...giros, ...chfRows.map((row) => row.id)];
    for (const walletId of new Set(links.map((l) => l.walletAccountId))) {
      const [wallet] = await db
        .select({ name: accounts.name })
        .from(accounts)
        .where(and(eq(accounts.id, walletId), eq(accounts.userId, userId)));
      if (wallet?.name !== QA_SEED_WALLET_NAME) continue;
      const [otherLink] = await db
        .select({ id: cashWalletLinks.id })
        .from(cashWalletLinks)
        .where(eq(cashWalletLinks.walletAccountId, walletId))
        .limit(1);
      const [otherRow] = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.accountId, walletId))
        .limit(1);
      if (!otherLink && !otherRow) accountIds.push(walletId);
    }
    const removed = await db
      .delete(accounts)
      .where(and(eq(accounts.userId, userId), inArray(accounts.id, accountIds)))
      .returning({ id: accounts.id });
    return { removedAccounts: removed.length, removedRows };
  });
}
