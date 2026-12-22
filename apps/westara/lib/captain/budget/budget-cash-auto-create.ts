/**
 * Dismiss the "first" explainer on a wallet that was created with origin auto.
 * New wallets come from the Übersicht offer and stay manual.
 */

import "server-only";

import { and, eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { withUserDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";

async function assertFlagOn(userId: string) {
  if (!(await isPortemonnaieEnabledForUser(userId))) {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
}

/** The "first" explainer never shows again for this wallet. */
export async function dismissCashExplainer(
  userId: string,
  walletAccountId: string,
): Promise<void> {
  await assertFlagOn(userId);
  await withUserDb(userId, (db) =>
    db
      .update(accounts)
      .set({ cashExplainerDismissedAt: new Date() })
      .where(
        and(eq(accounts.id, walletAccountId), eq(accounts.userId, userId)),
      ),
  );
}
