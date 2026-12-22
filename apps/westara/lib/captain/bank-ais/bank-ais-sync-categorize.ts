import "server-only";

/**
 * Cash Holen categorize: skip hashes already stored, then local + rules + Grok.
 * Payee rules of the ledger owner overwrite local and Grok on fresh rows.
 */

import { aiBankAccountIncludesOtherPeople } from "@/lib/captain/ai/ai-key-scope";
import { categorizeBankStatement } from "@/lib/captain/ai/bank-csv-analyze";
import { deriveBankCsvAnalysisPeriod } from "@/lib/captain/ai/bank-csv-shared";
import {
  bankCsvImportHashLookupKeys,
  findStoredBankCsvImportHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { aisHolenShouldSkipGrok } from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import { bankAisStoredHashSetHasCousin } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  loadAisIdentitySkipIndex,
  loadStoredImportHashesForSkip,
} from "@/lib/captain/bank-ais/bank-ais-skip-hash-lookup";
import { bankBookingCategorizeText } from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  budgetActualsAisIdentityImportShouldSkip,
  budgetActualsAisImportPayeeText,
  budgetActualsSoftIdentityKey,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { getBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories";
import { getBudgetRulesForDataUser } from "@/lib/captain/budget/budget-rules";
import { applyBudgetRuleToImportRow } from "@/lib/captain/budget/budget-rules-shared";
import { withServiceDb } from "@/lib/db";
import type { CaptainLocale } from "@/lib/i18n/config";
import type { BudgetTransactionCreateInput } from "@/lib/validations";

export type BankAisCategorizeSource = "grok" | "local";

/** Zod create input plus the frozen bank title AIS already puts on the row. */
type AisBookingDraft = BudgetTransactionCreateInput & {
  bankPayee?: string | null;
};

function aisCategorizeDescription(tx: AisBookingDraft): string {
  const fromPayee =
    bankBookingCategorizeText(tx.payee) || tx.payee?.trim() || "";
  const bank = tx.bankPayee?.trim() ?? "";
  if (!bank) return fromPayee || "Bank transaction";
  if (!fromPayee) return bank;
  if (fromPayee.toLowerCase().includes(bank.toLowerCase())) return fromPayee;
  return `${fromPayee} ${bank}`;
}

async function existingAisSkipHashes(
  userId: string,
  incoming: readonly AisBookingDraft[],
): Promise<Set<string>> {
  // Same dual lookup as file import (old plain-`ref:` servicer form).
  const hashes = incoming.flatMap((tx) =>
    bankCsvImportHashLookupKeys(tx.importHash),
  );
  if (hashes.length === 0) return new Set();
  return withServiceDb(async (db) => {
    const stored = await loadStoredImportHashesForSkip(db, userId, hashes);
    const seen = new Set(stored.keys());
    const identity = await loadAisIdentitySkipIndex(
      db,
      userId,
      incoming.flatMap((tx) =>
        tx.accountId && tx.date
          ? [{ accountId: tx.accountId, date: tx.date }]
          : [],
      ),
    );
    const remintByIdent = identity.rows;
    const existing = new Set<string>();
    const remintMatched = new Map<string, number>();
    for (const tx of incoming) {
      const hash = tx.importHash?.trim();
      if (!hash) continue;
      if (
        findStoredBankCsvImportHash(hash, seen) ||
        bankAisStoredHashSetHasCousin(hash, seen)
      ) {
        existing.add(hash);
        continue;
      }
      const ident = budgetActualsSoftIdentityKey({
        accountId: tx.accountId,
        date: tx.date,
        amount: Number(tx.amount),
        flow: tx.flow === "income" ? "income" : "expense",
      });
      if (!ident) continue;
      const matchedInBatch = remintMatched.get(ident) ?? 0;
      if (
        budgetActualsAisIdentityImportShouldSkip({
          incomingHash: hash,
          incomingPayee: tx.payee ?? "",
          matchPayee: budgetActualsAisImportPayeeText(tx),
          incomingAccountId: tx.accountId,
          existing: remintByIdent.get(ident) ?? [],
          matchedInBatch,
        })
      ) {
        existing.add(hash);
        remintMatched.set(ident, matchedInBatch + 1);
      }
    }
    return existing;
  });
}

/** Data-user payee rules overwrite whatever local or Grok just wrote. */
async function overlayDataUserBudgetRules(input: {
  actorUserId: string;
  dataUserId: string;
  transactions: AisBookingDraft[];
  indexes: readonly number[];
}): Promise<void> {
  if (input.indexes.length === 0) return;
  const rules = await getBudgetRulesForDataUser(
    input.actorUserId,
    input.dataUserId,
  );
  if (rules.length === 0) return;
  for (const index of input.indexes) {
    const tx = input.transactions[index];
    if (!tx) continue;
    const flow = tx.flow === "income" ? "income" : "expense";
    const applied = applyBudgetRuleToImportRow(rules, {
      ...tx,
      payee: tx.payee ?? "",
      amount: tx.amount,
      flow,
      category: tx.category,
    });
    if (!applied.ruleId) continue;
    input.transactions[index] = applied.row;
  }
}

export async function categorizeNewAisBookings(input: {
  actorUserId: string;
  dataUserId: string;
  locale: CaptainLocale;
  transactions: AisBookingDraft[];
  hostAccountId?: string | null;
  grokDeadlineAt?: number;
}): Promise<BankAisCategorizeSource | undefined> {
  const hashes = input.transactions
    .map((tx) => tx.importHash)
    .filter((hash): hash is string => Boolean(hash));
  if (hashes.length === 0) return undefined;

  let existing: Set<string>;
  try {
    existing = await existingAisSkipHashes(
      input.dataUserId,
      input.transactions,
    );
  } catch {
    existing = new Set();
  }

  const freshIndexes: number[] = [];
  for (let i = 0; i < input.transactions.length; i++) {
    const hash = input.transactions[i]?.importHash;
    if (!hash || existing.has(hash)) continue;
    freshIndexes.push(i);
  }
  if (freshIndexes.length === 0) return undefined;

  let source: BankAisCategorizeSource = "local";
  try {
    const custom = await getBudgetCustomCategories(input.dataUserId);
    // P0: own xAI key only for the actor's own, non-joint/partner account.
    const includesOtherMembers = await aiBankAccountIncludesOtherPeople({
      actorUserId: input.actorUserId,
      dataUserId: input.dataUserId,
      hostAccountId: input.hostAccountId,
    });
    const fresh = freshIndexes.map((index) => input.transactions[index]);
    const period = deriveBankCsvAnalysisPeriod(fresh);
    const outcome = await categorizeBankStatement(
      input.actorUserId,
      {
        year: period.year,
        month: period.month,
        format: "generic",
        transactions: fresh.map((tx, i) => ({
          id: `r${i}`,
          date: tx.date,
          description: aisCategorizeDescription(tx),
          amount: Number(tx.amount),
          currency: "EUR",
          flow: tx.flow === "income" ? "income" : "expense",
        })),
        customCategories: custom.map((row) => row.label),
        hostAccountId: input.hostAccountId,
      },
      input.locale,
      {
        skipAi: aisHolenShouldSkipGrok(input.grokDeadlineAt),
        includesOtherMembers,
        rulesUserId: input.dataUserId,
      },
    );
    const byId = new Map(
      outcome.result.rows.map((row) => [row.id, row.category]),
    );
    for (let i = 0; i < freshIndexes.length; i++) {
      const category = byId.get(`r${i}`);
      const target = freshIndexes[i];
      if (!category || target == null) continue;
      input.transactions[target] = {
        ...input.transactions[target],
        category,
      };
    }
    source = outcome.result.source === "grok" ? "grok" : "local";
  } catch {
    source = "local";
  }

  await overlayDataUserBudgetRules({
    actorUserId: input.actorUserId,
    dataUserId: input.dataUserId,
    transactions: input.transactions,
    indexes: freshIndexes,
  });
  return source;
}
