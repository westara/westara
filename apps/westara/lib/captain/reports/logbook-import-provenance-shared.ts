/**
 * Logbook edit-sheet provenance — channel + human order id.
 * Never show internal import hashes (`bankais:…`, SHA-256) as Auftrags-Nr.
 */

import { BANK_AIS_IMPORT_HASH_PREFIX } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  isBtcWatchImportExternalRef,
  isBtcWatchReconcileExternalRef,
} from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import { isEtoroImportExternalRef } from "@/lib/captain/import/parsers/etoro-parser";

const BANK_CSV_IMPORT_HASH_PREFIX = "bankcsv:";
const SHA256_HEX = /^[a-f0-9]{64}$/i;

export type LogbookProvenanceChannel =
  | "open_banking"
  | "file"
  | "watch_only"
  | "direct_api"
  | "import";

export type LogbookProvenanceView = {
  channel: LogbookProvenanceChannel;
  /** Locale-neutral vendor brand (finAPI) — omit when unknown. */
  providerBrand: string | null;
  /** Broker / chain id the captain can recognise. Null for internal keys. */
  orderId: string | null;
  longRef: boolean;
};

const PROVIDER_BRAND: Record<string, string> = {
  finapi: "finAPI",
  banksapi: "BANKSapi",
  etoro: "eToro",
};

function trimOrNull(raw: string | null | undefined): string | null {
  const value = raw?.trim() ?? "";
  return value || null;
}

function isInternalImportKey(value: string): boolean {
  return (
    value.startsWith(BANK_AIS_IMPORT_HASH_PREFIX) ||
    value.startsWith(BANK_CSV_IMPORT_HASH_PREFIX) ||
    isEtoroImportExternalRef(value) ||
    SHA256_HEX.test(value)
  );
}

export function bankAisProviderBrand(
  raw: string | null | undefined,
): string | null {
  const key = raw?.trim().toLowerCase() ?? "";
  if (!key) return null;
  return PROVIDER_BRAND[key] ?? null;
}

/**
 * `bankais:finapi:sec:3590848:pos:4149940` → finAPI.
 * Cash hashes `bankais:finapi:0043:tx-1` share the same prefix.
 */
export function parseBankAisProviderId(
  hash: string | null | undefined,
): string | null {
  const value = hash?.trim() ?? "";
  if (!value.startsWith(BANK_AIS_IMPORT_HASH_PREFIX)) return null;
  const rest = value.slice(BANK_AIS_IMPORT_HASH_PREFIX.length);
  const provider = rest.split(":", 1)[0]?.trim() ?? "";
  return provider || null;
}

function resolveChannel(
  importKey: string | null,
  externalRef: string | null,
  hasImportHash: boolean,
): LogbookProvenanceChannel | null {
  const probe = importKey ?? externalRef;
  if (probe?.startsWith(BANK_AIS_IMPORT_HASH_PREFIX)) return "open_banking";
  if (probe?.startsWith(BANK_CSV_IMPORT_HASH_PREFIX)) return "file";
  if (externalRef && isBtcWatchImportExternalRef(externalRef)) {
    return "watch_only";
  }
  if (externalRef && isEtoroImportExternalRef(externalRef)) {
    return "direct_api";
  }
  if (hasImportHash || importKey) return "import";
  if (externalRef) return "import";
  return null;
}

function resolveOrderId(externalRef: string | null): string | null {
  if (!externalRef) return null;
  if (isInternalImportKey(externalRef)) return null;
  if (isBtcWatchReconcileExternalRef(externalRef)) return null;
  return externalRef;
}

export function formatLogbookProvenanceSourceLine(
  channelLabel: string,
  providerBrand: string | null,
): string {
  const channel = channelLabel.trim();
  const brand = providerBrand?.trim() ?? "";
  if (channel && brand) return `${channel} · ${brand}`;
  return channel || brand;
}

export function resolveLogbookImportProvenance(input: {
  hasImportHash?: boolean;
  externalRef?: string | null;
  importHash?: string | null;
}): LogbookProvenanceView | null {
  const hasImportHash = Boolean(input.hasImportHash);
  const externalRef = trimOrNull(input.externalRef);
  const importHash = trimOrNull(input.importHash);
  const importKey =
    importHash ??
    (externalRef && isInternalImportKey(externalRef) ? externalRef : null);

  const channel = resolveChannel(importKey, externalRef, hasImportHash);
  if (!channel) return null;

  const providerId = parseBankAisProviderId(importKey ?? externalRef);
  let orderId = resolveOrderId(externalRef);
  let providerBrand = bankAisProviderBrand(providerId);
  if (externalRef && isEtoroImportExternalRef(externalRef)) {
    providerBrand = PROVIDER_BRAND.etoro;
    const parts = externalRef.split(":");
    orderId = parts[2] || null;
  }
  const longRef =
    orderId != null &&
    (orderId.length > 28 || isBtcWatchImportExternalRef(orderId));

  return {
    channel,
    providerBrand,
    orderId,
    longRef,
  };
}
