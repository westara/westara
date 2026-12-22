import "server-only";

import { and, eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  bankImportIbanGateErrorCode,
  evaluateBankImportIbanGate,
} from "@/lib/captain/budget/budget-import-iban-gate-shared";
import type { BankImportAccountOption } from "@/lib/captain/budget/budget-import-label-shared";
import type {
  AccountStatementSource,
  BankImportStatementEnvelope,
} from "@/lib/captain/budget/budget-statement-shared";
import type { CaptainDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";

export async function assertBankImportStatementAccountGate(
  db: CaptainDb,
  userId: string,
  statement: Pick<
    BankImportStatementEnvelope,
    "iban" | "multiStatement" | "accountId" | "accountName" | "fileLabel"
  > & { source?: AccountStatementSource | null },
): Promise<void> {
  // The Open Banking link already binds the account. A 4-char tail plus the
  // institution name must not run the file-import IBAN gate.
  if (statement.source === "ais") return;

  const accountId = statement.accountId?.trim() || "";
  if (!accountId && !statement.multiStatement && !statement.iban) return;

  const listed = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      accountType: accounts.accountType,
      isActive: accounts.isActive,
      iban: accounts.iban,
      ibanLast4: accounts.ibanLast4,
    })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.isActive, true)));

  const options: BankImportAccountOption[] = listed
    .filter((row) => accountTypeFeedsActuals(row.accountType))
    .map((row) => ({
      id: row.id,
      name: row.name,
      accountType: row.accountType,
      isActive: row.isActive,
      iban: row.iban,
      ibanLast4: row.ibanLast4,
    }));

  const selected = options.find((row) => row.id === accountId) ?? null;
  const gate = evaluateBankImportIbanGate({
    fileIban: statement.iban,
    multiStatement: statement.multiStatement === true,
    selected,
    accounts: options,
    fileAccountName: statement.accountName?.trim() || null,
  });
  const code = bankImportIbanGateErrorCode(gate.code);
  if (code) {
    throw new DomainError(code, { httpStatus: 409 });
  }
}
