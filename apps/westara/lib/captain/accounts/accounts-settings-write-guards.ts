import "server-only";

import { and, eq, ne } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { loadAccountLinkExtras } from "@/lib/captain/accounts/account-link-extras";
import {
  illiquidWriteBlocked,
  isIlliquidAccountType,
  isLoanEligibleOther,
} from "@/lib/captain/accounts/illiquid-shared";
import { getIlliquidEnabled } from "@/lib/captain/profile/user-settings";
import { accounts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

export async function assertIlliquidAllowsAccountType(
  userId: string,
  accountType: string,
): Promise<void> {
  if (!isIlliquidAccountType(accountType)) return;
  const enabled = await getIlliquidEnabled(userId);
  if (illiquidWriteBlocked(enabled, accountType)) {
    throw new DomainError("ILLIQUID_MODULE_OFF", { httpStatus: 409 });
  }
}

export function assertAmountAsOf(input: {
  amount?: number | null;
  asOf?: string | null;
  code:
    | "YOUR_VALUE_AS_OF_REQUIRED"
    | "REMAINING_PRINCIPAL_AS_OF_REQUIRED"
    | "PURCHASE_DATE_REQUIRED";
}): void {
  if (input.amount != null && !input.asOf) {
    throw new DomainError(input.code, { httpStatus: 400 });
  }
}

export function assertYourValueAsOf(input: {
  yourValue?: number | null;
  valueAsOf?: string | null;
}): void {
  assertAmountAsOf({
    amount: input.yourValue,
    asOf: input.valueAsOf,
    code: "YOUR_VALUE_AS_OF_REQUIRED",
  });
}

export async function assertLinkedLoanEligible(
  db: CaptainDb,
  userId: string,
  linkedLoanAccountId: string | null | undefined,
  exceptAccountId?: string,
): Promise<void> {
  if (!linkedLoanAccountId) return;
  const [loan] = await db
    .select({
      id: accounts.id,
      accountType: accounts.accountType,
    })
    .from(accounts)
    .where(
      and(eq(accounts.id, linkedLoanAccountId), eq(accounts.userId, userId)),
    )
    .limit(1);
  if (!loan) {
    throw new DomainError("LINKED_LOAN_INVALID", { httpStatus: 400 });
  }
  const takenWhere = [
    eq(accounts.userId, userId),
    eq(accounts.linkedLoanAccountId, linkedLoanAccountId),
  ];
  if (exceptAccountId) takenWhere.push(ne(accounts.id, exceptAccountId));
  const [taken] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(...takenWhere))
    .limit(1);
  if (taken) {
    throw new DomainError("LINKED_LOAN_TAKEN", { httpStatus: 409 });
  }
  const extras = await loadAccountLinkExtras(db, [userId], [loan.id]);
  if (
    !isLoanEligibleOther({
      accountType: String(loan.accountType),
      remoteKind: extras.get(loan.id)?.aisRemoteKind,
    })
  ) {
    throw new DomainError("LINKED_LOAN_INVALID", { httpStatus: 400 });
  }
}
