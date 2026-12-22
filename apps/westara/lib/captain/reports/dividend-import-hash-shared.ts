import { createHash } from "node:crypto";

/** Stable import hash for workbook dividend tab rows → logbook transactions. */
export function dividendImportHash(input: {
  accountId: string;
  symbol: string;
  paymentDate: string;
  amountEur: number;
}): string {
  const payload = [
    "divimport",
    input.accountId,
    input.symbol.trim().toUpperCase(),
    input.paymentDate,
    input.amountEur.toFixed(2),
  ].join("|");
  return createHash("sha256").update(payload).digest("hex");
}

/** One-time migration idempotency key from a legacy `dividends_legacy` row. */
export function dividendLegacyMigrationHash(legacyId: string): string {
  return `divlegacy:${legacyId}`;
}

/**
 * After deleting sheet-imported dividend rows, drop their hashes from the
 * in-memory dedupe set so reimport reinserts instead of skip-all (data loss).
 */
export function purgeDivimportHashesFromSet(existingHashes: Set<string>): void {
  for (const hash of [...existingHashes]) {
    if (hash.startsWith("divimport:")) existingHashes.delete(hash);
  }
}
