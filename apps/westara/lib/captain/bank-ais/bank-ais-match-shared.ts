/**
 * IBAN sibling matching and captain-account picks for one AIS remote.
 * Depends on hash keys. Does not import the shared AIS module.
 */

import {
  type AggregationAccountKind,
  refineAggregationAccountKind,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import {
  bankAisHoldersAllowAutoLink,
  usableAisDisplayName,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import {
  bankAisCompactIban,
  bankAisCurrenciesConflict,
  bankAisFullIbansConflict,
  bankAisIbanLast4,
  bankAisRemotesShareCashHost,
} from "@/lib/captain/bank-ais/bank-ais-import-hash-shared";

export type BankAisRemoteKind = AggregationAccountKind;

export function bankAisRemoteKindToCaptainType(
  kind: BankAisRemoteKind | null | undefined,
):
  | "bank_cash"
  | "credit_card"
  | "bank_portfolio"
  | "loan"
  | "membership"
  | "other" {
  if (kind === "depot") return "bank_portfolio";
  if (kind === "card") return "credit_card";
  if (kind === "loan") return "loan";
  if (kind === "membership") return "membership";
  if (kind === "unknown") return "other";
  return "bank_cash";
}

const BANK_AIS_UNKNOWN_HOST_TYPES = new Set([
  "bank_cash",
  "credit_card",
  "bank_portfolio",
  "loan",
  "membership",
  "other",
]);

export function bankAisAccountCanHostRemoteKind(
  accountType: string | null | undefined,
  kind?: BankAisRemoteKind | null,
): boolean {
  if (isIlliquidAccountType(accountType)) return false;
  if (kind === "unknown") {
    if (
      accountType === "btc_wallet" ||
      accountType === "btc_exchange" ||
      accountType === "receivable"
    ) {
      return false;
    }
    return BANK_AIS_UNKNOWN_HOST_TYPES.has(accountType ?? "");
  }
  if (kind) {
    const wanted = bankAisRemoteKindToCaptainType(kind);
    if (accountType === wanted) return true;
    if (wanted === "credit_card" && accountType === "bank_cash") {
      // Legacy card shells were stored as bank_cash.
      return true;
    }
    return (
      accountType === "other" && (wanted === "loan" || wanted === "membership")
    );
  }
  if (
    accountType === "bank_portfolio" ||
    accountType === "loan" ||
    accountType === "membership"
  ) {
    return false;
  }
  return accountType === "bank_cash" || accountType === "other";
}

/** Assign-picker options for one bank product — cash, depot, or other only. */
export function accountsForBankAisRemotePicker<
  T extends { accountType?: string | null },
>(accounts: readonly T[], kind?: BankAisRemoteKind | null): T[] {
  return accounts.filter((account) =>
    bankAisAccountCanHostRemoteKind(account.accountType, kind),
  );
}

/** Cash plus depot shells for the assign-accounts picker. */
export function accountCanAppearInBankAisMap(
  accountType: string | null | undefined,
): boolean {
  if (isIlliquidAccountType(accountType)) return false;
  return (
    bankAisAccountCanHostRemoteKind(accountType) ||
    bankAisAccountCanHostRemoteKind(accountType, "depot") ||
    bankAisAccountCanHostRemoteKind(accountType, "loan") ||
    bankAisAccountCanHostRemoteKind(accountType, "membership")
  );
}

type AisIbanSiblingRow = {
  id: string;
  iban?: string | null;
  ibanLast4?: string | null;
  nativeCurrency?: string | null;
};

/**
 * Cash rows that look like IBAN twins of `accountId`.
 * Last-4 must match; full IBANs and native currencies must not disagree.
 */
export function listAisIbanSiblings<T extends AisIbanSiblingRow>(input: {
  accountId: string;
  iban?: string | null;
  ibanLast4?: string | null;
  currency?: string | null;
  cash: readonly T[];
}): T[] {
  const last4 =
    input.ibanLast4?.trim().toUpperCase() || bankAisIbanLast4(input.iban);
  if (!last4) return [];
  const selfCurrency =
    input.cash.find((item) => item.id === input.accountId)?.nativeCurrency ??
    input.currency;
  return input.cash.filter((row) => {
    if (row.id === input.accountId) return false;
    const rowLast =
      row.ibanLast4?.trim().toUpperCase() || bankAisIbanLast4(row.iban);
    if (rowLast !== last4) return false;
    if (bankAisFullIbansConflict(input.iban, row.iban)) return false;
    return !bankAisCurrenciesConflict(selfCurrency, row.nativeCurrency);
  });
}

/** One live (non-revoked) AIS link hosted on a Westara account. */
export type AisDuplicateSiblingLink = {
  remoteKind?: string | null;
  /** Bank login key — see `bankAisVendorGroupKey`. */
  vendorKey?: string | null;
};

export type AisDuplicateSiblingRow = AisIbanSiblingRow & {
  aisLinks?: readonly AisDuplicateSiblingLink[];
};

type AisVendorGroupConnection = {
  id: string;
  accountId?: string | null;
  status?: string | null;
  remoteKind?: string | null;
  vendorConnectionId?: string | null;
  requisitionId?: string | null;
};

/** Stable key for one bank login (all products of one consent share it). */
export function bankAisVendorGroupKey(row: AisVendorGroupConnection): string {
  return (
    row.vendorConnectionId?.trim() || row.requisitionId?.trim() || row.id.trim()
  );
}

/** `aisLinks` for each account id, from live connections only. */
export function bankAisDuplicateLinksByAccount(
  connections: readonly AisVendorGroupConnection[],
): Map<string, AisDuplicateSiblingLink[]> {
  const out = new Map<string, AisDuplicateSiblingLink[]>();
  for (const row of connections) {
    const accountId = row.accountId?.trim();
    if (!accountId || row.status === "revoked") continue;
    const list = out.get(accountId) ?? [];
    list.push({
      remoteKind: row.remoteKind ?? null,
      vendorKey: bankAisVendorGroupKey(row),
    });
    out.set(accountId, list);
  }
  return out;
}

function aisLinkKinds(row: AisDuplicateSiblingRow | undefined): Set<string> {
  const kinds = new Set<string>();
  for (const link of row?.aisLinks ?? []) {
    const kind = link.remoteKind?.trim().toLowerCase();
    if (kind) kinds.add(kind);
  }
  return kinds;
}

function aisLinkVendors(row: AisDuplicateSiblingRow | undefined): Set<string> {
  const vendors = new Set<string>();
  for (const link of row?.aisLinks ?? []) {
    const key = link.vendorKey?.trim();
    if (key) vendors.add(key);
  }
  return vendors;
}

/**
 * Accounts whose full IBAN another account of the same bank login also
 * reports. A bank never exposes one account twice in one login, so a shared
 * IBAN there is a parent/reference IBAN stamped on sub-products (card,
 * Geschäftsanteile, Termineinlage). Only a unique checking (`cash`) row in
 * that group keeps a trusted IBAN; every other row is untrusted for matching.
 */
export function aisAccountsWithUntrustedIban(
  rows: readonly AisDuplicateSiblingRow[],
): Set<string> {
  const groups = new Map<string, AisDuplicateSiblingRow[]>();
  for (const row of rows) {
    const iban = bankAisCompactIban(row.iban);
    if (!iban) continue;
    for (const vendor of aisLinkVendors(row)) {
      const key = `${vendor}|${iban}`;
      const list = groups.get(key) ?? [];
      if (!list.some((item) => item.id === row.id)) list.push(row);
      groups.set(key, list);
    }
  }
  const untrusted = new Set<string>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const checking = group.filter((row) => aisLinkKinds(row).has("cash"));
    const keepId = checking.length === 1 ? checking[0]?.id : null;
    for (const row of group) {
      if (row.id !== keepId) untrusted.add(row.id);
    }
  }
  return untrusted;
}

/**
 * Duplicate-account twins of `accountId` — merge hint, merge check, sync guard.
 * Stricter than `listAisIbanSiblings` (a map-sheet hint):
 * - both rows need the same **full** IBAN — a last-4 alone never qualifies;
 * - an IBAN shared inside one bank login is untrusted (sub-products);
 * - two rows of the same bank login are distinct products, never twins;
 * - when both rows carry live links, their product kinds must overlap
 *   (Giro never pairs with Sparkonto, card or Geschäftsanteile);
 * - native currencies must not disagree.
 */
export function listAisDuplicateAccountSiblings<
  T extends AisDuplicateSiblingRow,
>(input: {
  accountId: string;
  iban?: string | null;
  currency?: string | null;
  cash: readonly T[];
}): T[] {
  const self = input.cash.find((item) => item.id === input.accountId);
  const full = bankAisCompactIban(input.iban) ?? bankAisCompactIban(self?.iban);
  if (!full) return [];
  const untrusted = aisAccountsWithUntrustedIban(input.cash);
  if (untrusted.has(input.accountId)) return [];
  const selfCurrency = self?.nativeCurrency ?? input.currency;
  const selfKinds = aisLinkKinds(self);
  const selfVendors = aisLinkVendors(self);
  return input.cash.filter((row) => {
    if (row.id === input.accountId) return false;
    if (untrusted.has(row.id)) return false;
    if (bankAisCompactIban(row.iban) !== full) return false;
    if (bankAisCurrenciesConflict(selfCurrency, row.nativeCurrency)) {
      return false;
    }
    for (const vendor of aisLinkVendors(row)) {
      if (selfVendors.has(vendor)) return false;
    }
    const rowKinds = aisLinkKinds(row);
    if (
      selfKinds.size > 0 &&
      rowKinds.size > 0 &&
      ![...rowKinds].some((kind) => selfKinds.has(kind))
    ) {
      return false;
    }
    return true;
  });
}

/**
 * The other account that may be an accidental duplicate (same full IBAN).
 * Unique only — see `listAisDuplicateAccountSiblings`.
 */
export function pickUniqueAisIbanSibling<
  T extends AisDuplicateSiblingRow,
>(input: {
  accountId: string;
  iban?: string | null;
  ibanLast4?: string | null;
  currency?: string | null;
  cash: readonly T[];
}): T | null {
  const hits = listAisDuplicateAccountSiblings(input);
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

/** Unique drop ids for an AIS cash merge — skips keep and duplicates. */
export function normalizeAisMergeDropIds(input: {
  keepAccountId: string;
  dropAccountId?: string | null;
  dropAccountIds?: readonly string[] | null;
}): string[] {
  const keep = input.keepAccountId.trim();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [input.dropAccountId, ...(input.dropAccountIds ?? [])]) {
    const id = raw?.trim();
    if (!id || id === keep || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Reuse an existing cash row when IBAN is unique.
 * Full IBAN wins; last 4 only when exactly one cash row matches
 * and no stored full IBAN disagrees with the remote.
 */
/** Reconnect: last revoked AIS row at this bank that still has a hostable Westara account. */
export function matchRevokedAisAccount(input: {
  live: {
    providerAccountId?: string | null;
    ibanMasked?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    institutionId?: string | null;
  };
  revoked: readonly {
    status: string;
    accountId?: string | null;
    providerAccountId?: string | null;
    ibanMasked?: string | null;
    remoteKind?: BankAisRemoteKind | null;
    institutionId?: string | null;
    updatedAt?: string | null;
  }[];
  cash: readonly { id: string; accountType?: string | null }[];
  takenIds?: ReadonlySet<string>;
}): string | null {
  const institution = input.live.institutionId?.trim() ?? "";
  if (!institution) return null;
  const taken = input.takenIds ?? new Set<string>();
  const liveProvider = input.live.providerAccountId?.trim() ?? "";
  const liveLast4 = bankAisIbanLast4(input.live.ibanMasked);
  const ranked = input.revoked
    .filter(
      (row) =>
        row.status === "revoked" &&
        row.accountId?.trim() &&
        row.institutionId?.trim() === institution,
    )
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  for (const row of ranked) {
    const accountId = row.accountId?.trim() ?? "";
    if (!accountId || taken.has(accountId)) continue;
    const host = input.cash.find((item) => item.id === accountId);
    if (
      !host ||
      !bankAisAccountCanHostRemoteKind(
        host.accountType ?? "bank_cash",
        input.live.remoteKind,
      )
    ) {
      continue;
    }
    const sameProvider =
      Boolean(liveProvider) && row.providerAccountId?.trim() === liveProvider;
    const sameProduct =
      Boolean(input.live.remoteKind) &&
      row.remoteKind === input.live.remoteKind &&
      Boolean(liveLast4) &&
      bankAisIbanLast4(row.ibanMasked) === liveLast4;
    if (sameProvider || sameProduct) return accountId;
  }
  return null;
}

function accountNameAlignsWithAisProduct(
  accountName: string | null | undefined,
  product: string,
): boolean {
  const name = accountName?.trim().toLowerCase() ?? "";
  if (!name || !product) return false;
  return (
    name === product ||
    name.startsWith(`${product} `) ||
    name.startsWith(`${product} ·`)
  );
}

/**
 * Same IBAN + kind + Inhaber may share a host. Other remotes stay reserved
 * so Giro does not steal a card row. Last-4 alone is not the same IBAN.
 */
export function bankAisHostsReservedForOtherRemotes(
  assigned: readonly {
    accountId?: string | null;
    iban?: string | null;
    ibanMasked?: string | null;
    remoteKind?: BankAisRemoteKind | string | null;
    remoteHolderName?: string | null;
  }[],
  incoming: {
    iban?: string | null;
    ibanMasked?: string | null;
    kind?: BankAisRemoteKind | string | null;
    holderName?: string | null;
  },
): Set<string> {
  const incomingKind = incoming.kind ?? null;
  const reserved = new Set<string>();
  for (const row of assigned) {
    const accountId = row.accountId?.trim();
    if (!accountId) continue;
    const sameIdentity =
      bankAisRemotesShareCashHost(incoming, row) &&
      (incomingKind ?? "") === (row.remoteKind ?? "") &&
      bankAisHoldersAllowAutoLink(incoming.holderName, row.remoteHolderName);
    if (!sameIdentity) reserved.add(accountId);
  }
  return reserved;
}

/**
 * Map-sheet / reconnect pick: unique full IBAN, or last-4 plus product name
 * when several cash rows share the last 4 (Giro and Termineinlage).
 */
export function matchCaptainAccountForAisRemote(input: {
  cash: readonly {
    id: string;
    name?: string | null;
    iban?: string | null;
    ibanLast4?: string | null;
    nativeCurrency?: string | null;
    accountType?: string | null;
    ownerLabel?: string | null;
  }[];
  iban?: string | null;
  ibanMasked?: string | null;
  currency?: string | null;
  kind?: BankAisRemoteKind | null;
  holderName?: string | null;
  displayName?: string | null;
  takenIds?: ReadonlySet<string>;
}): string | null {
  const kind = refineAggregationAccountKind(input.kind, input.displayName);
  const taken = input.takenIds ?? new Set<string>();
  if (
    kind === "loan" ||
    kind === "membership" ||
    kind === "card" ||
    kind === "unknown"
  ) {
    return null;
  }
  if (kind === "depot") {
    const depots = input.cash.filter((row) => {
      if (taken.has(row.id)) return false;
      if (
        !bankAisAccountCanHostRemoteKind(
          row.accountType ?? "bank_cash",
          "depot",
        )
      ) {
        return false;
      }
      return bankAisHoldersAllowAutoLink(input.holderName, row.ownerLabel);
    });
    return depots.length === 1 ? (depots[0]?.id ?? null) : null;
  }
  const available = input.cash.filter((row) => {
    if (taken.has(row.id)) return false;
    if (!bankAisHoldersAllowAutoLink(input.holderName, row.ownerLabel)) {
      return false;
    }
    return bankAisAccountCanHostRemoteKind(
      row.accountType ?? "bank_cash",
      kind,
    );
  });
  const full = bankAisCompactIban(input.iban);
  if (full) {
    const exact = available.filter(
      (row) => bankAisCompactIban(row.iban) === full,
    );
    if (exact.length === 1) return exact[0]?.id ?? null;
  }
  const last4 =
    bankAisIbanLast4(input.iban) ?? bankAisIbanLast4(input.ibanMasked);
  const product =
    usableAisDisplayName(input.displayName)?.toLocaleLowerCase() ?? "";
  const byLast4 = last4
    ? available.filter((row) => {
        const rowLast =
          row.ibanLast4?.trim().toUpperCase() || bankAisIbanLast4(row.iban);
        if (rowLast !== last4) return false;
        if (bankAisFullIbansConflict(input.iban, row.iban)) return false;
        return !bankAisCurrenciesConflict(input.currency, row.nativeCurrency);
      })
    : [];
  if (byLast4.length === 1) {
    const only = byLast4[0];
    if (
      kind === "cash" ||
      !product ||
      accountNameAlignsWithAisProduct(only?.name, product)
    ) {
      return only?.id ?? null;
    }
    return null;
  }
  if (byLast4.length > 1 && product) {
    const named = byLast4.filter((row) =>
      accountNameAlignsWithAisProduct(row.name, product),
    );
    if (named.length === 1) return named[0]?.id ?? null;
  }
  return null;
}
