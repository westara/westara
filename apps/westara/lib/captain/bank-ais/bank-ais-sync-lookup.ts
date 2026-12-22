import "server-only";

import { and, eq, inArray, like } from "drizzle-orm";

import {
  type BankAisConnectionStatus,
  bankAisDuplicateLinksByAccount,
  parseBankAisRemoteKind,
  pickUniqueAisIbanSibling,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { revealRowsBookIban } from "@/lib/captain/crypto/household-envelope";
import { withServiceDb } from "@/lib/db";
import {
  accounts,
  bankAisConnections,
  budgetTransactions,
} from "@/lib/db/domain-schema";

export async function accountHasAisBookings(
  userId: string,
  accountId: string,
): Promise<boolean> {
  return withServiceDb(async (db) => {
    const [hit] = await db
      .select({ id: budgetTransactions.id })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.accountId, accountId),
          like(budgetTransactions.importHash, "bankais:%"),
        ),
      )
      .limit(1);
    return Boolean(hit);
  });
}

export async function findAisBookingsOnIbanSibling(
  userId: string,
  accountId: string,
  identity: { last4: string | null; iban?: string | null },
): Promise<{ id: string; name: string } | null> {
  if (!identity.last4) return null;
  return withServiceDb(async (db) => {
    const ownAis = await db
      .select({ id: budgetTransactions.id })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.accountId, accountId),
        ),
      )
      .limit(1);
    if (ownAis[0]) return null;

    const siblings = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        householdId: accounts.householdId,
        ibanLast4: accounts.ibanLast4,
        iban: accounts.iban,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          inArray(accounts.accountType, ["bank_cash", "credit_card"]),
        ),
      );
    // Full IBAN + live links: a last-4 shared by sub-products of one bank
    // login (Sparkonto, Termineinlage, card) must not skip this import.
    const links = await db
      .select({
        id: bankAisConnections.id,
        accountId: bankAisConnections.accountId,
        status: bankAisConnections.status,
        remoteKind: bankAisConnections.remoteKind,
        vendorConnectionId: bankAisConnections.vendorConnectionId,
        requisitionId: bankAisConnections.requisitionId,
      })
      .from(bankAisConnections)
      .where(eq(bankAisConnections.userId, userId));
    const linksByAccount = bankAisDuplicateLinksByAccount(
      links.map((row) => ({
        ...row,
        status: row.status as BankAisConnectionStatus,
        remoteKind: parseBankAisRemoteKind(row.remoteKind),
      })),
    );
    const revealed = (await revealRowsBookIban(siblings)).map((row) => ({
      ...row,
      aisLinks: linksByAccount.get(row.id) ?? [],
    }));
    const match = pickUniqueAisIbanSibling({
      accountId,
      iban: identity.iban,
      ibanLast4: identity.last4,
      cash: revealed,
    });
    if (!match) return null;
    const [hit] = await db
      .select({ id: budgetTransactions.id })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.accountId, match.id),
          like(budgetTransactions.importHash, "bankais:%"),
        ),
      )
      .limit(1);
    if (!hit) return null;
    return { id: match.id, name: match.name };
  });
}
