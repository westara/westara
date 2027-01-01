/**
 * Owner backfill: seal leftover compact IBANs, AIS Inhaber names, account
 * notes, booking payee/notes, and plan notes (`budget_entries.notes`, not
 * the system marker notes) with the household book envelope
 * (`enc:book:v1:`). Does not mass-null. last4 stays.
 *
 * Usage:
 *   pnpm db:encrypt:book-fields              # dry-run
 *   pnpm db:encrypt:book-fields -- --execute
 *
 * Requires BOOK_SECRETS_KEY and DATABASE_URL_UNPOOLED (or DATABASE_URL).
 */
import { config } from "dotenv";
import { eq } from "drizzle-orm";

import { isValidIbanFormat } from "@/lib/captain/accounts/account-iban-shared";
import { isBudgetEntrySystemNote } from "@/lib/captain/budget/budget-entry-notes-shared";
import {
  attachUserBookHouseholdIds,
  getHouseholdBookDek,
} from "@/lib/captain/crypto/household-envelope";
import {
  bookEnvelopeEnabled,
  encryptBookField,
  isBookFieldCiphertext,
} from "@/lib/crypto/book-envelope-core";
import { withOwnerDb } from "@/lib/db";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  budgetEntries,
  budgetTransactions,
} from "@/lib/db/domain-schema";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

const execute = process.argv.includes("--execute");

if (!bookEnvelopeEnabled()) {
  console.error(
    "BOOK_SECRETS_KEY is required — generate with: openssl rand -base64 32",
  );
  process.exit(1);
}

function isLeftoverPlaintext(value: string | null | undefined): boolean {
  const text = value?.trim() ?? "";
  if (!text) return false;
  return !isBookFieldCiphertext(text);
}

async function main() {
  const summary = await withOwnerDb(async (db) => {
    const accountRows = await db
      .select({
        id: accounts.id,
        householdId: accounts.householdId,
        iban: accounts.iban,
        notes: accounts.notes,
      })
      .from(accounts);

    const statementRows = await db
      .select({
        id: accountStatements.id,
        iban: accountStatements.iban,
        householdId: accounts.householdId,
      })
      .from(accountStatements)
      .leftJoin(accounts, eq(accounts.id, accountStatements.accountId));

    const holderRows = await attachUserBookHouseholdIds(
      await db
        .select({
          id: bankAisConnections.id,
          userId: bankAisConnections.userId,
          remoteHolderName: bankAisConnections.remoteHolderName,
        })
        .from(bankAisConnections),
    );

    const leftoverAccounts = accountRows.filter(
      (row) => row.iban && isValidIbanFormat(row.iban),
    );
    const leftoverStatements = statementRows.filter(
      (row) => row.iban && isValidIbanFormat(row.iban),
    );
    const leftoverHolders = holderRows.filter((row) =>
      isLeftoverPlaintext(row.remoteHolderName),
    );
    const leftoverAccountNotes = accountRows.filter((row) =>
      isLeftoverPlaintext(row.notes),
    );

    const budgetRows = await db
      .select({
        id: budgetTransactions.id,
        accountId: budgetTransactions.accountId,
        payee: budgetTransactions.payee,
        bankPayee: budgetTransactions.bankPayee,
        notes: budgetTransactions.notes,
        householdId: accounts.householdId,
      })
      .from(budgetTransactions)
      .leftJoin(accounts, eq(accounts.id, budgetTransactions.accountId));
    const leftoverPayees = budgetRows.filter(
      (row) =>
        isLeftoverPlaintext(row.payee) ||
        isLeftoverPlaintext(row.bankPayee) ||
        isLeftoverPlaintext(row.notes),
    );

    const planRows = await attachUserBookHouseholdIds(
      await db
        .select({
          id: budgetEntries.id,
          userId: budgetEntries.userId,
          notes: budgetEntries.notes,
        })
        .from(budgetEntries),
    );
    const leftoverPlanNotes = planRows.filter(
      (row) =>
        isLeftoverPlaintext(row.notes) && !isBudgetEntrySystemNote(row.notes),
    );

    let skippedNoHousehold = 0;
    let accountsSealed = 0;
    let statementsSealed = 0;
    let holdersSealed = 0;
    let accountNotesSealed = 0;
    let budgetSealed = 0;
    let planNotesSealed = 0;

    const seal = async (
      householdId: string | null | undefined,
      plaintext: string,
    ): Promise<string | null> => {
      if (!householdId) {
        skippedNoHousehold += 1;
        return null;
      }
      const dek = await getHouseholdBookDek(householdId);
      if (!dek) {
        skippedNoHousehold += 1;
        return null;
      }
      return encryptBookField(plaintext, dek, householdId);
    };

    if (execute) {
      for (const row of leftoverAccounts) {
        if (!row.iban) continue;
        const sealed = await seal(row.householdId, row.iban);
        if (!sealed || sealed === row.iban) continue;
        await db
          .update(accounts)
          .set({ iban: sealed })
          .where(eq(accounts.id, row.id));
        accountsSealed += 1;
      }
      for (const row of leftoverStatements) {
        if (!row.iban) continue;
        const sealed = await seal(row.householdId, row.iban);
        if (!sealed || sealed === row.iban) continue;
        await db
          .update(accountStatements)
          .set({ iban: sealed })
          .where(eq(accountStatements.id, row.id));
        statementsSealed += 1;
      }
      for (const row of leftoverHolders) {
        const name = row.remoteHolderName?.trim();
        if (!name) continue;
        const sealed = await seal(row.householdId, name);
        if (!sealed || sealed === name) continue;
        await db
          .update(bankAisConnections)
          .set({ remoteHolderName: sealed })
          .where(eq(bankAisConnections.id, row.id));
        holdersSealed += 1;
      }
      for (const row of leftoverAccountNotes) {
        const notes = row.notes?.trim();
        if (!notes) continue;
        const sealed = await seal(row.householdId, notes);
        if (!sealed || sealed === notes) continue;
        await db
          .update(accounts)
          .set({ notes: sealed })
          .where(eq(accounts.id, row.id));
        accountNotesSealed += 1;
      }
      for (const row of leftoverPayees) {
        const patch: {
          payee?: string;
          bankPayee?: string | null;
          notes?: string | null;
        } = {};
        if (isLeftoverPlaintext(row.payee) && row.payee) {
          const sealed = await seal(row.householdId, row.payee);
          if (sealed && sealed !== row.payee) patch.payee = sealed;
        }
        if (isLeftoverPlaintext(row.bankPayee) && row.bankPayee) {
          const sealed = await seal(row.householdId, row.bankPayee);
          if (sealed && sealed !== row.bankPayee) patch.bankPayee = sealed;
        }
        if (isLeftoverPlaintext(row.notes) && row.notes) {
          const sealed = await seal(row.householdId, row.notes);
          if (sealed && sealed !== row.notes) patch.notes = sealed;
        }
        if (Object.keys(patch).length === 0) continue;
        await db
          .update(budgetTransactions)
          .set(patch)
          .where(eq(budgetTransactions.id, row.id));
        budgetSealed += 1;
      }
      for (const row of leftoverPlanNotes) {
        const notes = row.notes?.trim();
        if (!notes) continue;
        const sealed = await seal(row.householdId, notes);
        if (!sealed || sealed === notes) continue;
        await db
          .update(budgetEntries)
          .set({ notes: sealed })
          .where(eq(budgetEntries.id, row.id));
        planNotesSealed += 1;
      }
    } else {
      skippedNoHousehold =
        leftoverAccounts.filter((row) => !row.householdId).length +
        leftoverStatements.filter((row) => !row.householdId).length +
        leftoverHolders.filter((row) => !row.householdId).length +
        leftoverAccountNotes.filter((row) => !row.householdId).length +
        leftoverPayees.filter((row) => !row.householdId).length +
        leftoverPlanNotes.filter((row) => !row.householdId).length;
    }

    return {
      dryRun: !execute,
      accountsScanned: accountRows.length,
      accountsLeftover: leftoverAccounts.length,
      statementsScanned: statementRows.length,
      statementsLeftover: leftoverStatements.length,
      holdersScanned: holderRows.length,
      holdersLeftover: leftoverHolders.length,
      accountNotesLeftover: leftoverAccountNotes.length,
      budgetLeftover: leftoverPayees.length,
      planNotesLeftover: leftoverPlanNotes.length,
      skippedNoHousehold,
      accountsSealed,
      statementsSealed,
      holdersSealed,
      accountNotesSealed,
      budgetSealed,
      planNotesSealed,
    };
  });

  console.log(JSON.stringify(summary));
  if (!execute) {
    console.log(
      "Dry-run only. Re-run with --execute to seal leftover compact IBANs, Inhaber names, notes, and payee. Does not mass-null.",
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
