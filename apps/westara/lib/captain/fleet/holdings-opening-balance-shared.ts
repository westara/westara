/**
 * Pure helpers for opening_balance upsert / holdings-import prune.
 * Protects cash snapshot rows and collapses duplicate cash openings.
 */

/** Parse `accountId:symbol` holding keys (UUID account ids have no colon). */
export function accountIdFromHoldingKey(key: string): string | null {
  const idx = key.indexOf(":");
  if (idx <= 0) return null;
  return key.slice(0, idx);
}

export function accountIdsFromHoldingKeys(keys: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const key of keys) {
    const accountId = accountIdFromHoldingKey(key);
    if (accountId) out.add(accountId);
  }
  return out;
}

/**
 * Whether a holdings-import prune should delete this opening_balance.
 *
 * Rules:
 * - Never prune cash/currency symbols (bank-statement / cash-snapshot source of truth).
 * - Only prune accounts that appear in this holdings import (never wipe other accounts).
 * - Prune when account is in import but account:symbol is not in the key set.
 */
export function shouldPruneOpeningBalance(input: {
  accountId: string;
  symbol: string;
  keys: Set<string>;
  accountsInImport: Set<string>;
  isCashSymbol: boolean;
}): boolean {
  if (input.isCashSymbol) return false;
  if (!input.accountsInImport.has(input.accountId)) return false;
  return !input.keys.has(`${input.accountId}:${input.symbol}`);
}

export type OpeningBalanceCandidate = {
  id: string;
  importHash: string | null;
  transactionDate: string;
};

/**
 * Book currency for opening_balance rows (`transactions.currency` is char(3)).
 * ISO-3 cash pots use the symbol; equity seeds and non-ISO cash labels use EUR.
 */
export function openingBalanceBookCurrency(
  symbol: string,
  isCashSymbol: boolean,
): string {
  const normalized = symbol.trim().toUpperCase();
  if (isCashSymbol && /^[A-Z]{3}$/.test(normalized)) return normalized;
  return "EUR";
}

/**
 * Ledger `amount` / `amount_eur` (portfolio-base despite the column name)
 * and `fx_rate` for an opening_balance write.
 * Pass `amountBase` + `fxRate` when native qty is converted into profile base.
 */
export function openingBalanceLedgerAmounts(input: {
  quantity: number;
  avgCost?: number | null;
  fxRate?: number | null;
  amountBase?: number | null;
}): { amountBaseAbs: number; fxRate: number } {
  const price = input.avgCost ?? null;
  const fallbackAmount =
    price != null ? input.quantity * price : Math.abs(input.quantity);
  const amountBase =
    input.amountBase != null && Number.isFinite(input.amountBase)
      ? input.amountBase
      : fallbackAmount;
  const fxRate =
    input.fxRate != null && Number.isFinite(input.fxRate) && input.fxRate > 0
      ? input.fxRate
      : 1;
  return {
    amountBaseAbs: Math.abs(amountBase),
    fxRate,
  };
}

/**
 * Prefer the stable cash/import hash row; else newest by date, then id.
 * Returns null when there are no candidates.
 */
export function pickCanonicalOpeningBalanceId(
  candidates: readonly OpeningBalanceCandidate[],
  preferredImportHash: string,
): string | null {
  if (candidates.length === 0) return null;
  const byHash = candidates.find(
    (c) => c.importHash?.trim() === preferredImportHash,
  );
  if (byHash) return byHash.id;
  const sorted = [...candidates].sort((a, b) => {
    const byDate = b.transactionDate.localeCompare(a.transactionDate);
    if (byDate !== 0) return byDate;
    return a.id.localeCompare(b.id);
  });
  return sorted[0]?.id ?? null;
}
