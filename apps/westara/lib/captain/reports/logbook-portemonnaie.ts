/**
 * The Portemonnaie is not part of Activity. Its rows are listed and edited on
 * /cash. One rule for the list, the filters and every Activity write.
 * Same flag as `accountListIsPortemonnaie` (`bank_cash` plus the flag).
 */

import "server-only";

import { and, eq, inArray, not, type SQL } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import type { CaptainDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";

const isPortemonnaieAccount = and(
  eq(accounts.accountType, "bank_cash"),
  eq(accounts.isPortemonnaie, true),
) as SQL;

/** The query has to join `accounts`. */
export function logbookNotPortemonnaie(): SQL {
  return not(isPortemonnaieAccount);
}

/**
 * Refuses an Activity write that touches a Portemonnaie, as the source or as
 * the target. Cash spends, deposits and withdrawals do not come through here.
 */
export async function assertNotPortemonnaieLogbookWrite(
  db: CaptainDb,
  accountIds: readonly (string | null | undefined)[],
): Promise<void> {
  const ids = [
    ...new Set(accountIds.filter((id): id is string => Boolean(id?.trim()))),
  ];
  if (ids.length === 0) return;
  const [wallet] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(inArray(accounts.id, ids), isPortemonnaieAccount))
    .limit(1);
  if (wallet) {
    throw new DomainError("PORTEMONNAIE_USE_CASH_PAGE", { httpStatus: 409 });
  }
}
