/**
 * Soft-match keys for logbook near-duplicates (manual vs import, create warn).
 * Client-safe pure helpers — no DB.
 */

export type LogbookSoftMatchFields = {
  date: string;
  /** Account name (import) or account id (manual create). */
  accountKey: string;
  symbol: string;
  type: string;
  qty: number;
  price: number | null | undefined;
};

/** Compact fingerprint for set membership (exact soft match). */
export function logbookSoftMatchKey(input: LogbookSoftMatchFields): string {
  return [
    (input.date ?? "").trim(),
    (input.accountKey ?? "").trim().toLowerCase(),
    (input.symbol ?? "").trim().toUpperCase(),
    (input.type ?? "").trim(),
    normalizeQtyToken(input.qty),
    normalizePriceToken(input.price),
  ].join("|");
}

export function normalizeQtyToken(qty: number): string {
  if (!Number.isFinite(qty)) return "0";
  // Collapse -0 / float noise without changing intentional scale.
  const n = Object.is(qty, -0) ? 0 : qty;
  return String(n);
}

export function normalizePriceToken(price: number | null | undefined): string {
  if (price == null || !Number.isFinite(price)) return "";
  return String(price);
}

/** True when two rows look like the same economic trade (create UX). */
export function isNearDuplicateLogbookPair(
  a: LogbookSoftMatchFields,
  b: LogbookSoftMatchFields,
): boolean {
  if (logbookSoftMatchKey(a) === logbookSoftMatchKey(b)) return true;

  // Same day/account/symbol/type/qty with close prices (rounding noise).
  if ((a.date ?? "").trim() !== (b.date ?? "").trim()) return false;
  if (
    (a.accountKey ?? "").trim().toLowerCase() !==
    (b.accountKey ?? "").trim().toLowerCase()
  ) {
    return false;
  }
  if (
    (a.symbol ?? "").trim().toUpperCase() !==
    (b.symbol ?? "").trim().toUpperCase()
  ) {
    return false;
  }
  if ((a.type ?? "").trim() !== (b.type ?? "").trim()) return false;
  if (Math.abs(Number(a.qty) - Number(b.qty)) > 1e-8) return false;

  const pa = a.price;
  const pb = b.price;
  if (
    pa == null ||
    pb == null ||
    !Number.isFinite(pa) ||
    !Number.isFinite(pb)
  ) {
    // One side missing price — still flag when qty/date/symbol align.
    return true;
  }
  const absDiff = Math.abs(pa - pb);
  const denom = Math.max(Math.abs(pa), Math.abs(pb), 1);
  return absDiff <= 0.01 || absDiff / denom <= 0.0001;
}

/** Normalize broker/external order ids for hash stability. */
export function normalizeExternalRef(
  raw: string | null | undefined,
): string | undefined {
  if (raw == null) return undefined;
  const v = String(raw).trim().toLowerCase().replace(/\s+/g, "").slice(0, 128);
  return v.length > 0 ? v : undefined;
}

// ─── Economic match (import dedupe — no symbol / name) ───────────────────────

/**
 * Date · account · type · qty · amount · currency.
 * Intentionally omits symbol/name so renames in the logbook or broker export
 * still collide with existing rows.
 */
export type LogbookEconomicMatchFields = {
  date: string;
  /** Fleet account name (or workbook account after mapping). */
  accountKey: string;
  type: string;
  qty: number;
  /** Signed or unsigned cash amount — matching uses abs + currency. */
  amount: number;
  currency: string;
};

export function normalizeAccountMatchKey(accountKey: string): string {
  return (accountKey ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Qty token: absolute value, fixed precision, no trailing float noise. */
export function normalizeEconomicQtyToken(qty: number): string {
  if (!Number.isFinite(qty)) return "0";
  const n = Math.abs(Object.is(qty, -0) ? 0 : qty);
  const fixed = n.toFixed(8);
  return fixed.replace(/\.?0+$/, "") || "0";
}

/** Cash amount token: absolute value, 2 dp (money). */
export function normalizeEconomicAmountToken(amount: number): string {
  if (!Number.isFinite(amount)) return "0.00";
  return Math.abs(amount).toFixed(2);
}

/**
 * Prefer abs(amount); if amount is ~0 use |qty × price| so pure lot rows still match.
 */
export function resolveEconomicMatchAmount(input: {
  amount: number;
  qty: number;
  price?: number | null;
}): number {
  if (Number.isFinite(input.amount) && Math.abs(input.amount) > 1e-9) {
    return Math.abs(input.amount);
  }
  if (
    input.price != null &&
    Number.isFinite(input.price) &&
    Number.isFinite(input.qty)
  ) {
    return Math.abs(Number(input.qty) * Number(input.price));
  }
  return Number.isFinite(input.amount) ? Math.abs(input.amount) : 0;
}

export function logbookEconomicMatchKey(
  input: LogbookEconomicMatchFields,
): string {
  return [
    (input.date ?? "").trim().slice(0, 10),
    normalizeAccountMatchKey(input.accountKey),
    (input.type ?? "").trim().toLowerCase(),
    normalizeEconomicQtyToken(input.qty),
    normalizeEconomicAmountToken(input.amount),
    (input.currency ?? "EUR").trim().toUpperCase().slice(0, 3) || "EUR",
  ].join("|");
}

/**
 * Amounts to try for economic match: settlement cash and qty×price notional.
 * Broker reimports often store gross (qty×price) while exports use net settlement
 * (fees/tax included) — both must collide as one logbook slot.
 */
export function economicMatchAmountCandidates(input: {
  amount: number;
  qty: number;
  price?: number | null;
}): number[] {
  const out: number[] = [];
  const seen = new Set<string>();
  const push = (value: number) => {
    if (!Number.isFinite(value)) return;
    const token = normalizeEconomicAmountToken(value);
    if (seen.has(token)) return;
    seen.add(token);
    out.push(Math.abs(value));
  };
  push(resolveEconomicMatchAmount(input));
  if (
    input.price != null &&
    Number.isFinite(input.price) &&
    Number.isFinite(input.qty)
  ) {
    push(Math.abs(Number(input.qty) * Number(input.price)));
  }
  return out;
}

export type LogbookEconomicMatchRowInput = {
  date: string;
  accountKey: string;
  type: string;
  qty: number;
  amount: number;
  currency: string;
  price?: number | null;
  /**
   * Extra fleet account names to try (preview before link, or multi-depot
   * broker hints). Primary `accountKey` is always first.
   */
  accountAliases?: readonly string[];
};

/** All economic keys for one row (amount + notional × account aliases). */
export function logbookEconomicMatchKeysForRow(
  input: LogbookEconomicMatchRowInput,
): string[] {
  const accounts = uniqueAccountKeys([
    input.accountKey,
    ...(input.accountAliases ?? []),
  ]);
  const amounts = economicMatchAmountCandidates({
    amount: input.amount,
    qty: input.qty,
    price: input.price,
  });
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const accountKey of accounts) {
    for (const amount of amounts) {
      const key = logbookEconomicMatchKey({
        date: input.date,
        accountKey,
        type: input.type,
        qty: input.qty,
        amount,
        currency: input.currency,
      });
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

function uniqueAccountKeys(keys: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of keys) {
    const normalized = normalizeAccountMatchKey(raw);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(raw.trim() || raw);
  }
  return out;
}

/** Scoped external ref: same broker order id under different accounts stay distinct. */
export function logbookExternalRefMatchKey(
  accountKey: string,
  externalRef: string | null | undefined,
): string | undefined {
  const ref = normalizeExternalRef(externalRef);
  if (!ref) return undefined;
  return `${normalizeAccountMatchKey(accountKey)}|${ref}`;
}

/**
 * Broker order id alone — unique enough for reimport when the CSV default
 * account name differs from the fleet account (e.g. "Volksbank Depot" → "VR Port NB").
 */
export function logbookExternalRefBareKey(
  externalRef: string | null | undefined,
): string | undefined {
  return normalizeExternalRef(externalRef);
}

// ─── Economic slot index (one logbook row → many keys, one consume) ──────────

/**
 * One DB/logbook row may register several economic keys (settlement + notional).
 * Consuming any key removes the whole slot so a second import cannot reuse a
 * sibling key from the same trade.
 */
export type EconomicMatchIndex = {
  /** key → remaining slot ids that still match this key */
  slotsByKey: Map<string, number[]>;
  nextSlotId: number;
};

export function createEconomicMatchIndex(): EconomicMatchIndex {
  return { slotsByKey: new Map(), nextSlotId: 0 };
}

export function cloneEconomicMatchIndex(
  source: EconomicMatchIndex | undefined,
): EconomicMatchIndex {
  if (!source) return createEconomicMatchIndex();
  return {
    nextSlotId: source.nextSlotId,
    slotsByKey: new Map(
      [...source.slotsByKey.entries()].map(([key, slots]) => [key, [...slots]]),
    ),
  };
}

/** Register one logbook row under all of its economic keys. */
export function addEconomicMatchRow(
  index: EconomicMatchIndex,
  keys: readonly string[],
): void {
  const unique = [...new Set(keys.filter(Boolean))];
  if (unique.length === 0) return;
  const slotId = index.nextSlotId++;
  for (const key of unique) {
    const list = index.slotsByKey.get(key);
    if (list) list.push(slotId);
    else index.slotsByKey.set(key, [slotId]);
  }
}

/**
 * Build an index from a flat multiset (legacy / tests).
 * Each count unit becomes its own single-key slot.
 */
export function economicMatchIndexFromKeyCounts(
  counts: ReadonlyMap<string, number> | undefined,
): EconomicMatchIndex {
  const index = createEconomicMatchIndex();
  if (!counts) return index;
  for (const [key, count] of counts) {
    const n = Math.max(0, Math.floor(count));
    for (let i = 0; i < n; i += 1) {
      addEconomicMatchRow(index, [key]);
    }
  }
  return index;
}

/** True when any candidate key still has a free slot; removes that slot everywhere. */
export function consumeEconomicMatchKeys(
  index: EconomicMatchIndex,
  keys: readonly string[],
): boolean {
  for (const key of keys) {
    const list = index.slotsByKey.get(key);
    if (!list || list.length === 0) continue;
    const slotId = list[list.length - 1];
    if (slotId == null) continue;
    // Remove this slot from every key it was registered under.
    for (const [mapKey, slots] of index.slotsByKey) {
      const next = slots.filter((id) => id !== slotId);
      if (next.length === 0) index.slotsByKey.delete(mapKey);
      else index.slotsByKey.set(mapKey, next);
    }
    return true;
  }
  return false;
}

/** JSON-friendly snapshot for import preview client re-dedup. */
export type EconomicMatchIndexSnapshot = {
  nextSlotId: number;
  entries: Array<[string, number[]]>;
};

export function snapshotEconomicMatchIndex(
  index: EconomicMatchIndex,
): EconomicMatchIndexSnapshot {
  return {
    nextSlotId: index.nextSlotId,
    entries: [...index.slotsByKey.entries()].map(([key, slots]) => [
      key,
      [...slots],
    ]),
  };
}

export function economicMatchIndexFromSnapshot(
  snapshot: EconomicMatchIndexSnapshot | undefined,
): EconomicMatchIndex {
  if (!snapshot) return createEconomicMatchIndex();
  return {
    nextSlotId: snapshot.nextSlotId,
    slotsByKey: new Map(
      snapshot.entries.map(([key, slots]) => [key, [...slots]]),
    ),
  };
}

/** Multiset helpers for consuming one logbook match per import row. */
export function cloneCountMap(
  source: ReadonlyMap<string, number> | undefined,
): Map<string, number> {
  return new Map(source ?? []);
}

export function incrementCountMap(
  map: Map<string, number>,
  key: string,
  by = 1,
): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

/** Returns true and decrements when at least one slot remains. */
export function consumeCountMapKey(
  map: Map<string, number>,
  key: string,
): boolean {
  const n = map.get(key) ?? 0;
  if (n <= 0) return false;
  if (n === 1) map.delete(key);
  else map.set(key, n - 1);
  return true;
}
