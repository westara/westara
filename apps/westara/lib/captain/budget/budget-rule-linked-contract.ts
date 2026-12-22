import "server-only";

import { eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { contractKindIsLoan } from "@/lib/captain/contracts/loan-obligation-links-shared";
import type { CaptainDb } from "@/lib/db/connection";
import { householdContracts } from "@/lib/db/domain-schema";

/** The contract must be visible in this ledger and be a Darlehen. */
export async function assertLoanInstallmentContract(
  db: CaptainDb,
  contractId: string,
): Promise<void> {
  const [row] = await db
    .select({
      id: householdContracts.id,
      category: householdContracts.category,
      kind: householdContracts.kind,
    })
    .from(householdContracts)
    .where(eq(householdContracts.id, contractId))
    .limit(1);
  if (!row || !contractKindIsLoan(row)) {
    throw new DomainError("INVALID_LINKED_CONTRACT", {
      message: "Link a loan contract.",
    });
  }
}
