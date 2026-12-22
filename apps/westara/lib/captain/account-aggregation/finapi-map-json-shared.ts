/** Tiny JSON readers for finAPI Access payloads. No HTTP, no secrets. */

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** finAPI often sends `2026-08-17T10:00:00.000+02:00` — Postgres date wants YYYY-MM-DD. */
export function asDateOnly(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return match?.[1] ?? null;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Money / quantity from Access JSON. Nested `{ value }` quotes, German
 * `1.000,50` strings, and spaces in `12 ,34567` all occur on depot rows.
 * IDs and paging stay on `asNumber` (JSON numbers / dotted ids).
 */
export function asFinapiNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const nested = asRecord(value);
    if (nested && "value" in nested) return asFinapiNumber(nested.value);
  }
  if (typeof value !== "string" || !value.trim()) return null;
  const compact = value.trim().replace(/\s+/g, "");
  if (!compact) return null;
  if (compact.includes(",")) {
    const n = Number(compact.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(compact);
  return Number.isFinite(n) ? n : null;
}

/**
 * Access GET /api/v2/transactions requires `view`.
 * Official SDK default is userView (bankView is split-tx original only).
 */
export const FINAPI_TRANSACTION_VIEWS = ["userView", "bankView"] as const;
export type FinapiTransactionView = (typeof FINAPI_TRANSACTION_VIEWS)[number];
/** Cash Holen. Depot tries userView then bankView. */
export const FINAPI_CASH_TRANSACTION_VIEW: FinapiTransactionView = "userView";

export function finapiTransactionsSearchParams(input: {
  view: FinapiTransactionView;
  accountIds?: string | null;
  minBankBookingDate?: string | null;
}): URLSearchParams {
  const params = new URLSearchParams({ view: input.view });
  const accountIds = input.accountIds?.trim();
  if (accountIds) params.set("accountIds", accountIds);
  const since = input.minBankBookingDate?.trim();
  if (since) params.set("minBankBookingDate", since);
  return params;
}

export function finapiTransactionIsAdjustingEntry(raw: unknown): boolean {
  const row = asRecord(raw);
  return row?.isAdjustingEntry === true;
}

export function countFinapiAdjustingEntries(payload: unknown): number {
  const root = asRecord(payload);
  const transactions = root?.transactions;
  if (!Array.isArray(transactions)) return 0;
  return transactions.filter((tx) => finapiTransactionIsAdjustingEntry(tx))
    .length;
}

export function finapiRowAccountId(
  row: Record<string, unknown>,
): string | null {
  const id = asNumber(row.accountId) ?? asNumber(row.account_id);
  return id != null ? String(id) : null;
}

/** Keep only this SECURITY remote's rows — never a sibling Giro. */
export function filterFinapiTransactionListPayload(
  payload: unknown,
  accountRef: string,
): unknown {
  const wanted = accountRef.trim();
  const root = asRecord(payload);
  if (!wanted || !root) return payload;
  const next: Record<string, unknown> = { ...root };
  for (const key of [
    "transactions",
    "securitiesTransactions",
    "securityTransactions",
  ] as const) {
    const list = root[key];
    if (!Array.isArray(list)) continue;
    next[key] = list.filter((item) => {
      const row = asRecord(item);
      const id = row ? finapiRowAccountId(row) : null;
      return Boolean(id && id === wanted);
    });
  }
  return next;
}

export function readFinapiTypeLabel(value: unknown): string | null {
  const direct = asString(value);
  if (direct) return direct;
  const nested = asRecord(value);
  if (!nested) return null;
  return (
    asString(nested.type) ??
    asString(nested.name) ??
    asString(nested.code) ??
    asString(nested.value)
  );
}
