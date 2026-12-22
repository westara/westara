/**
 * Pure parser for eToro cash: Trading book cash
 * (`equityDetails.available` + `frozenCash`) and eToro Money Cash accounts.
 * Never AIS / Istwerte — Logbook Giro only.
 * Never treat Trading `balance` / `totalBalance` / `totalUsedMargin` as cash
 * (those include open positions).
 */

import {
  isValidIbanFormat,
  normalizeIban,
} from "@/lib/captain/accounts/account-iban-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";

export type EtoroCashBalance = {
  vendorAccountId: string;
  currency: string;
  symbol: string;
  /**
   * Booked cash. Trading rows are spendable plus cash reserved for pending
   * open orders. Money Cash rows stay spendable (`available` only).
   */
  available: number;
  /**
   * Pending-order reserve already included in `available`.
   * Money rows are 0. Do not add this on top of `available`.
   */
  frozenCash?: number;
  iban?: string | null;
  /** False for listing-only rows until a balance GET confirms the amount. */
  amountConfirmed: boolean;
  /** Pre-remap balances vendor id (`cash:EUR`) when listing UUID replaced it. */
  sourceVendorAccountId?: string;
};

export type EtoroCashListing = {
  vendorAccountId: string;
  currency: string;
  symbol: string;
  iban: string | null;
};

/** Why Cash Giro was not snapshotted. Null when at least one shell updated. */
export type EtoroCashSkipReason = "scope" | "empty" | "error" | "unsupported";

export function etoroCashSkipFromHttpStatus(
  status: number,
): EtoroCashSkipReason {
  if (status === 401 || status === 403) return "scope";
  if (status === 404) return "empty";
  return "error";
}

export function combineEtoroCashSkipReasons(
  reasons: readonly (EtoroCashSkipReason | null | undefined)[],
): EtoroCashSkipReason {
  if (reasons.some((reason) => reason === "scope")) return "scope";
  if (reasons.some((reason) => reason === "error")) return "error";
  if (reasons.some((reason) => reason === "unsupported")) return "unsupported";
  return "empty";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function isEtoroCashAccountType(
  raw: string | null | undefined,
): boolean {
  return raw?.trim().toLowerCase() === "cash";
}

export function isEtoroTradingAccountType(
  raw: string | null | undefined,
): boolean {
  return raw?.trim().toLowerCase() === "trading";
}

export function etoroCashBookSymbol(
  currency: string | null | undefined,
): string | null {
  const symbol = (currency ?? "").trim().toUpperCase();
  if (!symbol || !isLogbookCashSymbol(symbol)) return null;
  return symbol;
}

export function etoroCashDisplayName(currency: string): string {
  return `eToro · ${currency.trim().toUpperCase()}`;
}

export function etoroCashVendorAccountId(
  accountId: unknown,
  currency: string,
): string {
  if (typeof accountId === "number" && Number.isFinite(accountId)) {
    return String(Math.trunc(accountId));
  }
  if (typeof accountId === "string" && accountId.trim()) {
    return accountId.trim();
  }
  return `cash:${currency.trim().toUpperCase()}`;
}

/** Stable child-map id for Trading available cash — never collides with Money UUIDs. */
export function etoroTradingVendorAccountId(
  accountId: unknown,
  currency: string,
): string {
  const ccy = currency.trim().toUpperCase();
  if (typeof accountId === "number" && Number.isFinite(accountId)) {
    return `trading:${Math.trunc(accountId)}`;
  }
  if (typeof accountId === "string" && accountId.trim()) {
    const id = accountId.trim();
    return id.toLowerCase().startsWith("trading:") ? id : `trading:${id}`;
  }
  return `trading:${ccy}`;
}

export function etoroCashUniqueDisplayName(input: {
  currency: string;
  vendorAccountId: string;
  takenNames: readonly string[];
}): string {
  const base = etoroCashDisplayName(input.currency);
  const taken = new Set(
    input.takenNames.map((name) => name.trim()).filter(Boolean),
  );
  if (!taken.has(base)) return base;
  const tail =
    input.vendorAccountId.replace(/[^a-zA-Z0-9]/g, "").slice(-4) || "2";
  let name = `${base} · ${tail}`;
  let n = 2;
  while (taken.has(name)) {
    name = `${base} · ${tail} · ${n}`;
    n += 1;
  }
  return name;
}

/** Create a new Giro only when spendable is non-zero. Existing shells still snapshot 0. */
export function shouldCreateEtoroCashShell(available: number): boolean {
  return Number.isFinite(available) && available !== 0;
}

function cashAvailable(row: Record<string, unknown>): number | null {
  const details = asRecord(row.equityDetails);
  const candidates = [
    details?.available,
    details?.spendableBalance,
    details?.balance,
    row.balance,
    row.totalBalance,
  ];
  for (const raw of candidates) {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function finiteAmount(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

type TradingBookCashParts = {
  /** `equityDetails.available`. */
  spendable: number;
  /** Positive `frozenCash`. Zero when missing, zero, or negative. */
  reserved: number;
  /** spendable + reserved. This is the booked Giro. */
  booked: number;
};

/**
 * Trading cash on the book: spendable plus cash reserved for pending open
 * orders (`frozenCash`). A resting order reduces `available` before any
 * position exists, so booking spendable alone understates net worth.
 * Never add `totalUsedMargin` — that already includes position margin.
 */
function tradingBookCashParts(
  row: Record<string, unknown>,
): TradingBookCashParts | null {
  const details = asRecord(row.equityDetails);
  if (!details) return null;
  const spendable = finiteAmount(details.available);
  if (spendable == null) return null;
  const frozen = finiteAmount(details.frozenCash);
  const reserved = frozen != null && frozen > 0 ? frozen : 0;
  return { spendable, reserved, booked: spendable + reserved };
}

function cashRowsFromPayload(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = asRecord(payload);
  if (!root) return [];
  if (Array.isArray(root.balances)) return root.balances;
  if (Array.isArray(root.items)) return root.items;
  if (Array.isArray(root.accounts)) return root.accounts;
  if (
    root.accountId != null ||
    root.id != null ||
    (typeof root.currency === "string" &&
      (root.accountType != null || root.balance != null))
  ) {
    return [root];
  }
  return [];
}

function rowAccountType(row: Record<string, unknown>): string {
  return String(row.accountType ?? row.account_type ?? "").trim();
}

function ibanFromIdentifiers(raw: unknown): string | null {
  if (!Array.isArray(raw)) return null;
  for (const item of raw) {
    const row = asRecord(item);
    if (!row) continue;
    if (
      String(row.type ?? "")
        .trim()
        .toLowerCase() !== "iban"
    )
      continue;
    const value = String(row.value ?? "")
      .replace(/\s+/g, "")
      .toUpperCase();
    if (isValidIbanFormat(value)) return value;
  }
  return null;
}

export function parseEtoroCashAccountListing(
  payload: unknown,
): EtoroCashListing[] {
  return parseEtoroCashAccountListingResult(payload).rows;
}

export function parseEtoroCashAccountListingResult(payload: unknown): {
  rows: EtoroCashListing[];
  droppedCurrencies: string[];
} {
  const out: EtoroCashListing[] = [];
  const dropped = new Set<string>();
  const seen = new Set<string>();
  const root = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.accounts)
      ? root.accounts
      : [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const status = String(row.status ?? "")
      .trim()
      .toLowerCase();
    if (status === "blocked" || status === "suspended") continue;
    const rawCcy =
      typeof row.currency === "string" ? row.currency.trim().toUpperCase() : "";
    const symbol = etoroCashBookSymbol(rawCcy || null);
    if (!symbol) {
      if (rawCcy) dropped.add(rawCcy);
      continue;
    }
    const vendorAccountId = etoroCashVendorAccountId(
      row.id ?? row.accountId,
      symbol,
    );
    if (seen.has(vendorAccountId)) continue;
    seen.add(vendorAccountId);
    const bank = asRecord(row.bankAccount);
    out.push({
      vendorAccountId,
      currency: symbol,
      symbol,
      iban: ibanFromIdentifiers(bank?.identifiers),
    });
  }
  return { rows: out, droppedCurrencies: [...dropped] };
}

function withConfirmed(row: EtoroCashBalance): EtoroCashBalance {
  return {
    ...row,
    amountConfirmed: row.amountConfirmed ?? true,
    sourceVendorAccountId: row.sourceVendorAccountId ?? row.vendorAccountId,
  };
}

/**
 * Overlay listing ids (eToro Money IBAN shells) with spendable from balances.
 * Remap a synthetic `cash:CCY` balance onto a listing UUID only when that
 * currency has exactly one unmatched listing and one unmatched balance.
 */
export function mergeEtoroCashSources(input: {
  balances: readonly EtoroCashBalance[];
  listing: readonly EtoroCashListing[];
  trading?: readonly EtoroCashBalance[];
}): EtoroCashBalance[] {
  const out = new Map<string, EtoroCashBalance>();
  for (const row of input.balances) {
    out.set(row.vendorAccountId, withConfirmed(row));
  }
  const listingIds = new Set(input.listing.map((row) => row.vendorAccountId));

  for (const listed of input.listing) {
    const exact = out.get(listed.vendorAccountId);
    if (exact) {
      out.set(listed.vendorAccountId, {
        ...exact,
        iban: listed.iban ?? exact.iban ?? null,
      });
    }
  }

  const unmatchedBalancesByCcy = new Map<string, EtoroCashBalance[]>();
  for (const row of input.balances) {
    if (listingIds.has(row.vendorAccountId)) continue;
    const list = unmatchedBalancesByCcy.get(row.currency) ?? [];
    list.push(row);
    unmatchedBalancesByCcy.set(row.currency, list);
  }
  const unmatchedListingsByCcy = new Map<string, EtoroCashListing[]>();
  for (const listed of input.listing) {
    if (out.has(listed.vendorAccountId)) continue;
    const list = unmatchedListingsByCcy.get(listed.currency) ?? [];
    list.push(listed);
    unmatchedListingsByCcy.set(listed.currency, list);
  }

  const currencies = new Set([
    ...unmatchedBalancesByCcy.keys(),
    ...unmatchedListingsByCcy.keys(),
  ]);
  for (const currency of currencies) {
    const listings = unmatchedListingsByCcy.get(currency) ?? [];
    const bals = unmatchedBalancesByCcy.get(currency) ?? [];
    if (listings.length === 1 && bals.length === 1) {
      const listed = listings[0];
      const hit = bals[0];
      out.delete(hit.vendorAccountId);
      out.set(listed.vendorAccountId, {
        ...withConfirmed(hit),
        vendorAccountId: listed.vendorAccountId,
        sourceVendorAccountId: hit.vendorAccountId,
        iban: listed.iban ?? hit.iban ?? null,
      });
      continue;
    }
    for (const listed of listings) {
      out.set(listed.vendorAccountId, {
        vendorAccountId: listed.vendorAccountId,
        currency: listed.currency,
        symbol: listed.symbol,
        available: 0,
        iban: listed.iban,
        amountConfirmed: false,
        sourceVendorAccountId: listed.vendorAccountId,
      });
    }
  }

  if (input.listing.length > 0) {
    for (const row of [...out.values()]) {
      const synthetic = etoroCashVendorAccountId(null, row.currency);
      if (
        row.vendorAccountId === synthetic &&
        input.listing.some((item) => item.currency === row.currency)
      ) {
        out.delete(row.vendorAccountId);
      }
    }
  }

  for (const row of input.trading ?? []) {
    if (out.has(row.vendorAccountId)) continue;
    out.set(row.vendorAccountId, withConfirmed(row));
  }

  return [...out.values()];
}

/** Per-account GET only when listing has the id and balances never reported it. */
export function shouldFetchEtoroCashPerAccount(input: {
  row: EtoroCashBalance;
  listingIds: ReadonlySet<string>;
  parsedBalanceIds: ReadonlySet<string>;
}): boolean {
  if (input.row.amountConfirmed) return false;
  if (!input.listingIds.has(input.row.vendorAccountId)) return false;
  if (input.parsedBalanceIds.has(input.row.vendorAccountId)) return false;
  const source = input.row.sourceVendorAccountId;
  if (source && input.parsedBalanceIds.has(source)) return false;
  return true;
}

export function etoroCashBalanceForVendor(
  parsed: readonly EtoroCashBalance[],
  vendorAccountId: string,
  currency?: string,
): EtoroCashBalance | null {
  const exact = parsed.find((item) => item.vendorAccountId === vendorAccountId);
  if (exact) return exact;
  const ccy = currency?.trim().toUpperCase();
  if (
    ccy &&
    parsed.length === 1 &&
    parsed[0].currency === ccy &&
    Number.isFinite(parsed[0].available)
  ) {
    return parsed[0];
  }
  return null;
}

export type EtoroCashShellCandidate = {
  id: string;
  name: string;
  nativeCurrency: string | null;
  iban: string | null;
  institutionName: string | null;
};

function looksLikeEtoroCashShell(
  shell: EtoroCashShellCandidate,
  currency: string,
): boolean {
  const inst = (shell.institutionName ?? "").trim().toLowerCase();
  const ccy = (shell.nativeCurrency ?? "").trim().toUpperCase();
  const name = shell.name.trim();
  const expected = etoroCashDisplayName(currency);
  const looksEtoro = inst === "etoro" || name.startsWith("eToro ·");
  return (
    looksEtoro &&
    ccy === currency &&
    (name === expected || name.startsWith(`${expected} ·`))
  );
}

/**
 * Reuse a leftover Giro after disconnect CASCADE dropped the child map.
 * Caller must seed `takenIds` with every `etoro_connect_cash_accounts.account_id`
 * for the user (all connections) plus the parent depot — never a live sibling.
 * Never steal an AIS / manual Giro just because the IBAN matches
 * (eToro Money can share an IBAN with a connected bank).
 */
export function pickLeftoverEtoroCashShell(input: {
  currency: string;
  iban?: string | null;
  shells: readonly EtoroCashShellCandidate[];
  takenIds: ReadonlySet<string>;
}): string | null {
  const currency = input.currency.trim().toUpperCase();
  const available = input.shells.filter(
    (shell) => !input.takenIds.has(shell.id),
  );
  const etoroHits = available.filter((shell) =>
    looksLikeEtoroCashShell(shell, currency),
  );
  const rowIban = normalizeIban(input.iban);
  if (rowIban) {
    const byIban = etoroHits.find(
      (shell) => normalizeIban(shell.iban) === rowIban,
    );
    if (byIban) return byIban.id;
  }
  if (etoroHits.length === 1) return etoroHits[0].id;
  const expected = etoroCashDisplayName(currency);
  const exactName = available.filter(
    (shell) =>
      shell.name.trim() === expected &&
      (shell.nativeCurrency ?? "").trim().toUpperCase() === currency,
  );
  if (exactName.length === 1) return exactName[0].id;
  return null;
}

/**
 * Parse `GET /api/v1/balances?accountTypes=Cash&expand=equityDetails`.
 * Ignores Trading / Options / Crypto rows. Unsupported currencies dropped.
 * Listing rows with no accountType still count when the currency is cash.
 */
export function parseEtoroCashBalances(payload: unknown): EtoroCashBalance[] {
  const out: EtoroCashBalance[] = [];
  const seen = new Set<string>();
  for (const item of cashRowsFromPayload(payload)) {
    const row = asRecord(item);
    if (!row) continue;
    const typeRaw = rowAccountType(row);
    if (typeRaw && !isEtoroCashAccountType(typeRaw)) continue;
    const symbol = etoroCashBookSymbol(
      typeof row.currency === "string" ? row.currency : null,
    );
    if (!symbol) continue;
    const available = cashAvailable(row);
    if (available == null) continue;
    const vendorAccountId = etoroCashVendorAccountId(
      row.accountId ?? row.id,
      symbol,
    );
    if (seen.has(vendorAccountId)) continue;
    seen.add(vendorAccountId);
    out.push({
      vendorAccountId,
      currency: symbol,
      symbol,
      available,
      frozenCash: 0,
      amountConfirmed: true,
      sourceVendorAccountId: vendorAccountId,
    });
  }
  return out;
}

/**
 * Parse `GET /api/v1/balances/trading?expand=equityDetails`.
 * Books `equityDetails.available` plus `frozenCash` (pending-order reserve).
 * `assumeTrading` keeps rows from the by-type path when accountType is omitted.
 */
export function parseEtoroTradingAvailableBalances(
  payload: unknown,
  options?: { assumeTrading?: boolean },
): EtoroCashBalance[] {
  const out: EtoroCashBalance[] = [];
  const seen = new Set<string>();
  for (const item of cashRowsFromPayload(payload)) {
    const row = asRecord(item);
    if (!row) continue;
    const typeRaw = rowAccountType(row);
    if (typeRaw) {
      if (!isEtoroTradingAccountType(typeRaw)) continue;
    } else if (!options?.assumeTrading) {
      continue;
    }
    const symbol = etoroCashBookSymbol(
      typeof row.currency === "string" ? row.currency : null,
    );
    if (!symbol) continue;
    const parts = tradingBookCashParts(row);
    if (!parts) continue;
    const vendorAccountId = etoroTradingVendorAccountId(
      row.accountId ?? row.id,
      symbol,
    );
    if (seen.has(vendorAccountId)) continue;
    seen.add(vendorAccountId);
    out.push({
      vendorAccountId,
      currency: symbol,
      symbol,
      available: parts.booked,
      frozenCash: parts.reserved,
      amountConfirmed: true,
      sourceVendorAccountId: vendorAccountId,
    });
  }
  return out;
}
