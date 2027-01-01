/**
 * Client-safe rules for `budget_entries.notes`.
 *
 * A captain's own plan note is sealed with the household book envelope
 * (`enc:book:v1:`). System marker notes stay plaintext: rollup detection,
 * the reclassify / delete guards, migration 0044, and the QA seed compare
 * them by exact text, in code and in SQL.
 */

import {
  BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES,
  BUDGET_LEGACY_MIGRATION_NOTES,
  BUDGET_TRANSACTION_ROLLUP_NOTES,
} from "@/lib/captain/budget/budget-rollup-shared";
import { QA_MARKETPLACE_NOTE } from "@/lib/ops/marketplace-qa-seed-shared";

const BUDGET_ENTRY_SYSTEM_NOTES: ReadonlySet<string> = new Set([
  BUDGET_TRANSACTION_ROLLUP_NOTES,
  BUDGET_LEGACY_MIGRATION_NOTES,
  BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES,
  QA_MARKETPLACE_NOTE,
]);

/** True for a system-written marker note that must stay plaintext. */
export function isBudgetEntrySystemNote(
  notes: string | null | undefined,
): boolean {
  return typeof notes === "string" && BUDGET_ENTRY_SYSTEM_NOTES.has(notes);
}
