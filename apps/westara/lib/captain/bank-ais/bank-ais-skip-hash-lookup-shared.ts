/**
 * Which stored import hashes a Holen or file import must see.
 * Exact aliases use the (user_id, import_hash) index. The LIKE patterns
 * catch a cousin whose account key we cannot enumerate (IBAN vs last-4).
 */

import {
  bankAisRelatedImportHashes,
  parseBankAisCashImportHash,
} from "@/lib/captain/bank-ais/bank-ais-shared";

export type AisSkipHashLookup = {
  exact: string[];
  /** `bankais:provider:%:vendorTxId`, LIKE metacharacters escaped. */
  likePatterns: string[];
};

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function buildAisSkipHashLookup(
  hashes: readonly (string | null | undefined)[],
): AisSkipHashLookup {
  const exact = new Set<string>();
  const likePatterns = new Set<string>();
  for (const raw of hashes) {
    const hash = raw?.trim();
    if (!hash) continue;
    for (const alias of bankAisRelatedImportHashes(hash)) exact.add(alias);
    const parsed = parseBankAisCashImportHash(hash);
    if (!parsed) continue;
    likePatterns.add(
      `bankais:${escapeLike(parsed.provider)}:%:${escapeLike(parsed.vendorTxId)}`,
    );
  }
  return {
    exact: [...exact].sort(),
    likePatterns: [...likePatterns].sort(),
  };
}
