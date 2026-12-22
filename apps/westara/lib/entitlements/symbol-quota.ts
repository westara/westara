import "server-only";

import { eq } from "drizzle-orm";

import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";
import { withServiceDb } from "@/lib/db";
import { holdings } from "@/lib/db/schema";
import { isSovereign } from "@/lib/deployment/mode";
import { EntitlementError } from "@/lib/entitlements/access";
import {
  assertHouseholdQuota,
  resolveDataScopeHousehold,
} from "@/lib/entitlements/enforce";

export type SymbolQuotaAssertOptions = {
  /**
   * Symbols this same sync already booked that are not in `holdings` yet
   * (rebuild has not run). They count as used and are not charged again.
   */
  pendingSymbols?: readonly string[];
};

/** Pure: distinct, trimmed, upper-cased symbols (matches logbook normalization). */
export function normalizeQuotaSymbols(symbols: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of symbols) {
    const symbol = raw.trim().toUpperCase();
    if (symbol) out.add(symbol);
  }
  return [...out];
}

async function requireDataScopeHousehold(userId: string) {
  const household = await resolveDataScopeHousehold(userId);
  if (!household) {
    throw new EntitlementError(
      "QUOTA_EXCEEDED",
      "Complete household setup to use this feature.",
      { quota: "max_symbols" },
    );
  }
  return household;
}

function isInvestmentQuotaSymbol(symbol: string): boolean {
  return !isLogbookCashSymbol(symbol);
}

/**
 * Distinct investment symbols already on the household owner's books.
 * Cash currencies are accounts, not investments, and do not consume a slot.
 */
async function loadHeldQuotaSymbols(ownerId: string): Promise<Set<string>> {
  const rows = await withServiceDb(async (db) =>
    db
      .selectDistinct({ symbol: holdings.symbol })
      .from(holdings)
      .where(eq(holdings.userId, ownerId)),
  );
  const held = new Set<string>();
  for (const row of rows) {
    const symbol = row.symbol.trim().toUpperCase();
    if (!symbol || !isInvestmentQuotaSymbol(symbol)) continue;
    held.add(symbol);
  }
  return held;
}

/**
 * max_symbols gate (inclusive, SaaS only) for an action that adds
 * `newSymbolCount` symbols not yet held in the data-scope household.
 * No-op when `newSymbolCount` is 0.
 */
export async function assertSymbolQuotaForNewSymbols(
  userId: string,
  newSymbolCount: number,
): Promise<void> {
  if (isSovereign() || newSymbolCount <= 0) return;
  const household = await requireDataScopeHousehold(userId);
  const held = await loadHeldQuotaSymbols(household.ownerId);
  await assertHouseholdQuota(
    userId,
    household.id,
    "max_symbols",
    held.size,
    newSymbolCount,
  );
}

/**
 * Convenience over {@link assertSymbolQuotaForNewSymbols}: only symbols the
 * household does not already hold are charged.
 */
export async function assertSymbolQuotaForSymbols(
  userId: string,
  symbols: readonly string[],
  options?: SymbolQuotaAssertOptions,
): Promise<void> {
  if (isSovereign()) return;
  const candidates = normalizeQuotaSymbols(symbols).filter(
    isInvestmentQuotaSymbol,
  );
  const pending = normalizeQuotaSymbols(options?.pendingSymbols ?? []).filter(
    isInvestmentQuotaSymbol,
  );
  if (candidates.length === 0) return;
  const household = await requireDataScopeHousehold(userId);
  const held = await loadHeldQuotaSymbols(household.ownerId);
  const pendingNew = pending.filter((symbol) => !held.has(symbol));
  const pendingSet = new Set(pending);
  const newSymbols = candidates.filter(
    (symbol) => !held.has(symbol) && !pendingSet.has(symbol),
  );
  if (newSymbols.length === 0) return;
  await assertHouseholdQuota(
    userId,
    household.id,
    "max_symbols",
    held.size + pendingNew.length,
    newSymbols.length,
  );
}
