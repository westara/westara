import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadAccountLinkExtras } from "@/lib/captain/accounts/account-link-extras";
import { remainingPrincipalWriteAllowed } from "@/lib/captain/accounts/illiquid-shared";
import type { CaptainDb } from "@/lib/db/with-user";

export async function assertRemainingPrincipalAllowed(
  db: CaptainDb,
  userId: string,
  accountType: string,
  accountId?: string | null,
): Promise<void> {
  let remoteKind: string | null | undefined;
  if (accountId) {
    const extras = await loadAccountLinkExtras(db, [userId], [accountId]);
    remoteKind = extras.get(accountId)?.aisRemoteKind;
  }
  if (
    !remainingPrincipalWriteAllowed({
      accountType,
      remoteKind,
    })
  ) {
    throw new DomainError("REMAINING_PRINCIPAL_NOT_ALLOWED", {
      httpStatus: 400,
    });
  }
}
