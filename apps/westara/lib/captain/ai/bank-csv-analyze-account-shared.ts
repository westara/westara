import type { BankStatementSummary } from "@/lib/captain/ai/bank-csv-analysis-shared";
import {
  type BankImportAccountOption,
  prioritizeBankImportAccountsByFileIban,
  resolveBankImportAccountMatch,
} from "@/lib/captain/budget/budget-import-label-shared";

/** Match sources strong enough to decide the xAI key (file evidence). */
const KEY_DECIDING_MATCH_SOURCES: ReadonlySet<string> = new Set([
  "iban",
  "iban_last4",
  "name",
]);

/**
 * Import account sent with `/api/analyze-csv` (P0, BYOK own-data only): only
 * an account matched from the file itself (IBAN → last4 → name). The
 * remembered/default fallback may still be preselected in the picker, but it
 * is not evidence of whose statement this is, so it is sent as null. Null
 * also when a new account would be created from the file. Computed from the
 * parsed file, never from picker state. The server verifies owner and label;
 * for null it uses the own key only when the uploader has no other members
 * and no joint/partner accounts.
 */
export function resolveBankCsvAnalyzeAccountId<
  T extends BankImportAccountOption,
>(input: {
  accounts: readonly T[];
  rememberedId?: string | null;
  summary: Pick<
    BankStatementSummary,
    "iban" | "accountName" | "multiStatement"
  >;
}): string | null {
  const match = resolveBankImportAccountMatch({
    accounts: input.accounts,
    rememberedId: input.rememberedId,
    fileAccountName: input.summary.accountName,
    fileIban: input.summary.iban,
    multiStatement: input.summary.multiStatement === true,
    tailIsIdentity: true,
  });
  if (!match.source || !KEY_DECIDING_MATCH_SOURCES.has(match.source)) {
    return null;
  }
  const id = match.id?.trim();
  if (!id) return null;
  const pickable = prioritizeBankImportAccountsByFileIban(
    input.accounts,
    input.summary.iban,
  );
  return pickable.some((a) => a.id === id) ? id : null;
}
