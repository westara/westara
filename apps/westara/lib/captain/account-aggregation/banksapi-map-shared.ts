/** Map BANKSapi Customer/Providers JSON → capability types. No HTTP, no secrets. */

import {
  ACCOUNT_AGGREGATION_NOT_CONFIGURED,
  type AggregationAccountKind,
  type AggregationConnectionStatus,
  type RemoteAccount,
  type RemoteAccountDetails,
  type RemoteBalance,
  type RemoteHolding,
  type RemoteInstitution,
  type RemoteSecuritiesTransaction,
  type RemoteSecuritiesTransactionsResult,
  type RemoteSecuritiesTxnType,
  type RemoteTransaction,
  refineAggregationAccountKind,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asBanksapiId(value: unknown): string | null {
  const text = asString(value);
  if (text) return text;
  const n = asNumber(value);
  return n == null ? null : String(n);
}

function asDateOnly(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return match?.[1] ?? null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Depot qty/price: JSON numbers, nested `{ value }`, German `1.000,50`. */
export function asBanksapiNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const nested = asRecord(value);
    if (nested && "value" in nested) return asBanksapiNumber(nested.value);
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

function maskIban(iban: string | null): string | null {
  if (!iban) return null;
  const cleaned = iban.replace(/\s+/g, "").toUpperCase();
  if (cleaned.length < 8) return cleaned;
  return `${cleaned.slice(0, 4)}••••${cleaned.slice(-4)}`;
}

export const BANKSAPI_ACCOUNT_REF_SEP = "::";

export function formatBanksapiAccountRef(
  accessId: string,
  productId: string,
): string {
  return `${accessId.trim()}${BANKSAPI_ACCOUNT_REF_SEP}${productId.trim()}`;
}

export function parseBanksapiAccountRef(
  accountRef: string,
): { accessId: string; productId: string } | null {
  const raw = accountRef.trim();
  const sep = raw.indexOf(BANKSAPI_ACCOUNT_REF_SEP);
  if (sep <= 0) return null;
  const accessId = raw.slice(0, sep).trim();
  const productId = raw.slice(sep + BANKSAPI_ACCOUNT_REF_SEP.length).trim();
  if (!accessId || !productId) return null;
  return { accessId, productId };
}

const BANKSAPI_PRODUCT_CODE = /^[A-Z][A-Z0-9_]{0,40}$/;

/** Uppercase BanksAPI `kategorie`, or null when the text is not a product code. */
export function normalizeBanksapiProductCode(
  raw: string | null | undefined,
): string | null {
  const key = raw?.trim().toUpperCase() ?? "";
  return BANKSAPI_PRODUCT_CODE.test(key) ? key : null;
}

export function mapBanksapiProductKind(
  kategorie: string | null | undefined,
): AggregationAccountKind {
  const key = kategorie?.trim().toUpperCase() ?? "";
  if (key === "GIROKONTO") return "cash";
  if (key === "DEPOT") return "depot";
  if (key === "BAUSPARVERTRAG") return "bausparen";
  if (key === "KREDITKARTE" || key === "KREDITKARTENKONTO") return "card";
  if (key === "KREDITKONTO") return "loan";
  if (
    key === "SPARKONTO" ||
    key === "FESTGELDKONTO" ||
    key === "TAGESGELDKONTO"
  ) {
    return "savings";
  }
  return "unknown";
}

export function mapBanksapiProduct(
  raw: unknown,
  accessId: string,
): RemoteAccountDetails | null {
  const o = asRecord(raw);
  if (!o) return null;
  const productId = asString(o.id) ?? asString(o.produktId);
  if (!productId) return null;
  const displayName = asString(o.bezeichnung) ?? asString(o.produktbezeichnung);
  const productCode = normalizeBanksapiProductCode(asString(o.kategorie));
  const officialKind = mapBanksapiProductKind(productCode);
  const kind = refineAggregationAccountKind(officialKind, displayName);
  const iban = asString(o.iban);
  return {
    externalId: formatBanksapiAccountRef(accessId, productId),
    kind,
    officialKind,
    productCode,
    currency: (asString(o.waehrung) ?? "EUR").toUpperCase().slice(0, 3),
    displayName,
    ibanMasked: maskIban(iban),
    ibanFull: iban ? iban.replace(/\s+/g, "").toUpperCase() : null,
    accountHolderName: asString(o.inhaber),
  };
}

export function mapBanksapiProducts(
  access: unknown,
  accessId: string,
): RemoteAccount[] {
  const o = asRecord(access);
  const products = o?.bankprodukte;
  if (!Array.isArray(products)) return [];
  const out: RemoteAccount[] = [];
  for (const item of products) {
    const mapped = mapBanksapiProduct(item, accessId);
    if (mapped) out.push(mapped);
  }
  return out;
}

export function mapBanksapiBalance(
  raw: unknown,
  accessId: string,
): RemoteBalance | null {
  const o = asRecord(raw);
  if (!o) return null;
  const productId = asString(o.id) ?? asString(o.produktId);
  const amount = asNumber(o.saldo);
  if (!productId || amount == null) return null;
  return {
    externalId: formatBanksapiAccountRef(accessId, productId),
    amount: String(amount),
    currency: (asString(o.waehrung) ?? "EUR").toUpperCase().slice(0, 3),
    asOf: asDateOnly(o.saldoDatum) ?? asDateOnly(o.aktualisierungszeitpunkt),
  };
}

/** Same mark the account-merge planner treats as an unstable vendor id. */
const BANKSAPI_UNSTABLE_ID_MARK = "~unstable";
/** Import hashes keep the first 100 characters of the vendor id. */
const BANKSAPI_VENDOR_ID_MAX = 100;

function fnv1a32(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function isoCurrencyOrEmpty(value: unknown): string {
  const code = asString(value)?.toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : "";
}

/** Historical fallback stored before purpose was mixed into the id. */
function banksapiLegacyFallbackId(bookedOn: string, amount: string): string {
  return `${bookedOn}:${amount}`;
}

function banksapiPurposeFingerprint(
  purpose: string | null,
  counterpart: string | null,
): string {
  return fnv1a32(`${purpose ?? ""}|${counterpart ?? ""}`);
}

type MappedBanksapiTransaction = {
  tx: RemoteTransaction;
  /** Set when the bank sent `id` or `hash`. Fallback rows leave this null. */
  vendorId: string | null;
  legacyFallbackId: string;
  fingerprint: string;
};

function mapBanksapiTransactionCore(
  raw: unknown,
): MappedBanksapiTransaction | null {
  const o = asRecord(raw);
  if (!o) return null;
  const bookedOn = asDateOnly(o.buchungsdatum);
  const amount = asNumber(o.betrag);
  if (!bookedOn || amount == null) return null;
  const counterpartName = asString(o.gegenkontoInhaber);
  const purpose = asString(o.verwendungszweck);
  const amountText = String(amount);
  const vendorId = asBanksapiId(o.id) ?? asBanksapiId(o.hash);
  const legacyFallbackId = banksapiLegacyFallbackId(bookedOn, amountText);
  const description =
    counterpartName && purpose && counterpartName !== purpose
      ? `${counterpartName} · ${purpose}`
      : counterpartName || purpose || "";
  return {
    vendorId,
    legacyFallbackId,
    fingerprint: banksapiPurposeFingerprint(purpose, counterpartName),
    tx: {
      externalId: vendorId ?? legacyFallbackId,
      bookedOn,
      amount: amountText,
      currency: isoCurrencyOrEmpty(o.waehrung),
      description,
      counterpartName,
      purpose,
      bookingType: asString(o.buchungstext),
    },
  };
}

export function mapBanksapiTransaction(raw: unknown): RemoteTransaction | null {
  return mapBanksapiTransactionCore(raw)?.tx ?? null;
}

export function mapBanksapiTransactionList(
  raw: unknown,
): readonly RemoteTransaction[] {
  const list = unwrapBanksapiList(raw, [
    "kontoumsaetze",
    "kontoumsätze",
    "umsaetze",
    "umsätze",
    "transaktionen",
  ]);
  const out: MappedBanksapiTransaction[] = [];
  for (const item of list) {
    const mapped = mapBanksapiTransactionCore(item);
    if (mapped) out.push(mapped);
  }
  return assignBanksapiExternalIds(out);
}

/**
 * A lone missing vendor id keeps `bookedOn:amount`, the hash already stored.
 * Distinct texts in that slot keep one legacy id (smallest fingerprint) and
 * give the rest a stable hash. Identical texts share one id so a re-import
 * dedupes. Vendor-id collisions stay order-marked and are not auto-paired.
 */
function assignBanksapiExternalIds(
  rows: readonly MappedBanksapiTransaction[],
): RemoteTransaction[] {
  const vendorIds = new Set(
    rows.flatMap((row) => (row.vendorId == null ? [] : [row.vendorId])),
  );
  const fallbackGroups = new Map<string, number[]>();
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.vendorId != null) continue;
    const indexes = fallbackGroups.get(row.legacyFallbackId) ?? [];
    indexes.push(i);
    fallbackGroups.set(row.legacyFallbackId, indexes);
  }
  const externalIds = rows.map((row) => row.tx.externalId);
  for (const [legacyId, indexes] of fallbackGroups) {
    if (indexes.length < 2) continue;
    const fingerprints = [
      ...new Set(indexes.map((index) => rows[index]?.fingerprint ?? "")),
    ].sort();
    const keeper = vendorIds.has(legacyId) ? null : fingerprints[0];
    for (const index of indexes) {
      const fingerprint = rows[index]?.fingerprint ?? "";
      externalIds[index] =
        fingerprint === keeper
          ? legacyId
          : `${legacyId}:${fingerprint}`.slice(0, BANKSAPI_VENDOR_ID_MAX);
    }
  }
  const withIds = rows.map((row, index) => ({
    ...row.tx,
    externalId: externalIds[index] ?? row.tx.externalId,
  }));
  return markBanksapiCollidingVendorIds(withIds, rows);
}

/** Identical vendor ids in one pull stay unique and are not auto-paired. */
function markBanksapiCollidingVendorIds(
  txs: RemoteTransaction[],
  rows: readonly MappedBanksapiTransaction[],
): RemoteTransaction[] {
  const counts = new Map<string, number>();
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i]?.vendorId == null) continue;
    const id = txs[i]?.externalId;
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return txs.map((tx, index) => {
    if (rows[index]?.vendorId == null) return tx;
    if ((counts.get(tx.externalId) ?? 0) < 2) return tx;
    const order = seen.get(tx.externalId) ?? 0;
    seen.set(tx.externalId, order + 1);
    const suffix = `${BANKSAPI_UNSTABLE_ID_MARK}:${order}`;
    const room = BANKSAPI_VENDOR_ID_MAX - suffix.length;
    const base = room > 0 ? tx.externalId.slice(0, room) : "";
    return {
      ...tx,
      externalId: `${base}${suffix}`.slice(0, BANKSAPI_VENDOR_ID_MAX),
      identityAmbiguous: true,
    };
  });
}

export function mapBanksapiHolding(raw: unknown): RemoteHolding | null {
  const o = asRecord(raw);
  if (!o) return null;
  const quantity = asBanksapiNumber(o.menge);
  const isin = asString(o.isin);
  const wkn = asString(o.wkn);
  const name = asString(o.name);
  if (quantity == null) return null;
  const externalId = isin || wkn || name;
  if (!externalId) return null;
  const price = asBanksapiNumber(o.kurs);
  const marketValue = asBanksapiNumber(o.gesamtwert);
  return {
    externalId,
    symbol: null,
    isin,
    wkn,
    name,
    quantity: String(quantity),
    price: price == null ? null : String(price),
    marketValue: marketValue == null ? null : String(marketValue),
    currency: asString(o.waehrung),
    asOf: asDateOnly(o.kursDatum),
  };
}

export function mapBanksapiHoldingList(raw: unknown): readonly RemoteHolding[] {
  const list = unwrapBanksapiList(raw, [
    "depotpositionen",
    "positionen",
    "holdings",
  ]);
  const out: RemoteHolding[] = [];
  for (const item of list) {
    const mapped = mapBanksapiHolding(item);
    if (mapped) out.push(mapped);
  }
  return out;
}

export function mapBanksapiSecuritiesTxnType(
  raw: string | null | undefined,
): RemoteSecuritiesTxnType | null {
  const t = (raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (
    t === "KAUF" ||
    t === "WERTPAPIERKAUF" ||
    t === "PURCHASE" ||
    t === "BUY" ||
    t === "BUYING"
  ) {
    return "buy";
  }
  if (
    t === "VERKAUF" ||
    t === "WERTPAPIERVERKAUF" ||
    t === "SALE" ||
    t === "SELL" ||
    t === "SELLING"
  ) {
    return "sell";
  }
  if (
    t === "DIVIDEND" ||
    t === "DIVIDENDS" ||
    t === "ERTRAGNIS" ||
    t === "ERTRAGNISGUTSCHRIFT"
  ) {
    return "dividend";
  }
  if (t === "TRANSFER_IN" || t === "EINBUCHUNG" || t === "BONUS") {
    return "transfer_in";
  }
  if (t === "TRANSFER_OUT" || t === "AUSBUCHUNG") {
    return "transfer_out";
  }
  if (t === "FEE" || t === "GEBUEHR" || t === "DEPOTENTGELT") {
    return "fee";
  }
  return null;
}

function banksapiSecuritiesTxnTypeFromRow(
  o: Record<string, unknown>,
  purpose: string | null,
  amount: number | null,
): RemoteSecuritiesTxnType | null {
  const labels = [
    asString(o.art),
    asString(o.transaktionsart),
    asString(o.typ),
    asString(o.type),
    asString(o.buchungstext),
  ];
  for (const label of labels) {
    const mapped = mapBanksapiSecuritiesTxnType(label);
    if (mapped) return mapped;
  }
  const upper = (purpose ?? "").toUpperCase();
  if (/VERKAUF/.test(upper) || /\bSALE\b/.test(upper)) return "sell";
  if (
    /KAUF/.test(upper) ||
    /\bPURCHASE\b/.test(upper) ||
    /\bBUY\b/.test(upper)
  ) {
    return "buy";
  }
  if (/DIVIDEND/.test(upper) || /ERTR.GNIS/.test(upper)) return "dividend";
  if (amount != null && amount !== 0) return amount < 0 ? "buy" : "sell";
  return null;
}

function unwrapBanksapiList(raw: unknown, keys: readonly string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  const o = asRecord(raw);
  if (!o) return [];
  for (const key of keys) {
    const nested = o[key];
    if (Array.isArray(nested)) return nested;
  }
  return [];
}

export function mapBanksapiSecuritiesTransaction(
  raw: unknown,
): RemoteSecuritiesTransaction | null {
  const o = asRecord(raw);
  if (!o) return null;
  const security = asRecord(o.wertpapier) ?? asRecord(o.security) ?? o;
  const bookedOn =
    asDateOnly(o.buchungsdatum) ??
    asDateOnly(o.valuta) ??
    asDateOnly(o.handelstag) ??
    asDateOnly(o.datum);
  const purpose =
    asString(o.verwendungszweck) ??
    asString(o.buchungstext) ??
    asString(o.bemerkung);
  const price =
    asBanksapiNumber(o.kurs) ??
    asBanksapiNumber(o.price) ??
    asBanksapiNumber(security.kurs);
  const vendorQuantity =
    asBanksapiNumber(o.menge) ??
    asBanksapiNumber(o.stueck) ??
    asBanksapiNumber(o.nominal);
  const vendorAmount =
    asBanksapiNumber(o.betrag) ?? asBanksapiNumber(o.gesamtwert);
  const txnType = banksapiSecuritiesTxnTypeFromRow(o, purpose, vendorAmount);
  let quantity = vendorQuantity;
  let amount = vendorAmount;
  if (amount == null && quantity != null && price != null) {
    amount = Math.abs(quantity * price);
  }
  if (
    quantity == null &&
    amount != null &&
    price != null &&
    Math.abs(price) > 0
  ) {
    quantity = Math.abs(amount / price);
  }
  if (quantity == null && (txnType === "dividend" || txnType === "fee")) {
    quantity = 0;
  }
  const externalId =
    asBanksapiId(o.id) ??
    asBanksapiId(o.hash) ??
    asBanksapiId(o.transaktionsId);
  if (
    !externalId ||
    !bookedOn ||
    amount == null ||
    quantity == null ||
    !txnType
  ) {
    return null;
  }
  return {
    externalId,
    bookedOn,
    transactionType: txnType,
    quantity: String(quantity),
    amount: String(amount),
    price: price == null ? null : String(price),
    currency: (asString(o.waehrung) ?? "EUR").toUpperCase().slice(0, 3),
    isin: asString(o.isin) ?? asString(security.isin),
    wkn: asString(o.wkn) ?? asString(security.wkn),
    name:
      asString(o.name) ??
      asString(o.bezeichnung) ??
      asString(security.name) ??
      asString(security.bezeichnung),
    description: purpose,
  };
}

export function mapBanksapiSecuritiesTransactionList(
  raw: unknown,
): RemoteSecuritiesTransactionsResult {
  const list = unwrapBanksapiList(raw, [
    "depotumsaetze",
    "depotumsätze",
    "umsaetze",
    "umsätze",
    "transaktionen",
    "kontoumsaetze",
  ]);
  const rows: RemoteSecuritiesTransaction[] = [];
  let unmapped = 0;
  const unmappedTypes: string[] = [];
  for (const item of list) {
    const mapped = mapBanksapiSecuritiesTransaction(item);
    if (mapped) {
      rows.push(mapped);
    } else {
      unmapped += 1;
      const o = asRecord(item);
      unmappedTypes.push(
        asString(o?.art) ??
          asString(o?.transaktionsart) ??
          asString(o?.typ) ??
          "missing_fields",
      );
    }
  }
  return unmappedTypes.length > 0
    ? { rows, unmapped, unmappedTypes: [...new Set(unmappedTypes)] }
    : { rows, unmapped };
}

export function isBanksapiBadSecuritiesQuery(message: string): boolean {
  return message === "BANKSAPI_HTTP_400";
}

function relationHref(relations: unknown, rel: string): string | null {
  if (!Array.isArray(relations)) return null;
  for (const item of relations) {
    const o = asRecord(item);
    if (asString(o?.rel) === rel) return asString(o?.href);
  }
  return null;
}

/** HATEOAS `rel` on an access/product object or a raw `relations` array. */
export function banksapiRelationHref(raw: unknown, rel: string): string | null {
  const fromArray = relationHref(raw, rel);
  if (fromArray) return fromArray;
  const o = asRecord(raw);
  return relationHref(o?.relations, rel);
}

/** Path + search for a BANKS/Connect href (absolute or relative). */
export function banksapiPathFromHref(
  href: string | null | undefined,
  baseUrl: string,
): string | null {
  const raw = href?.trim() ?? "";
  if (!raw) return null;
  try {
    const url = new URL(raw, `${baseUrl.replace(/\/$/, "")}/`);
    return `${url.pathname}${url.search}`;
  } catch {
    return raw.startsWith("/") ? raw : null;
  }
}

export const BANKSAPI_DEMO_PROVIDER_ID = "00000000-0000-0000-0000-000000000000";

export const BANKSAPI_DEFAULT_TOKEN_TTL_MS = 7200 * 1000;

/** OAuth `expires_in` seconds → cache TTL. Default 2h (Quick Start). */
export function mapBanksapiTokenExpiresInMs(raw: unknown): number {
  const o = asRecord(raw);
  const seconds = asNumber(o?.expires_in);
  if (seconds == null || seconds <= 0) return BANKSAPI_DEFAULT_TOKEN_TTL_MS;
  return Math.min(Math.floor(seconds), 24 * 3600) * 1000;
}

/**
 * REG/Protect browser return (`baReentry` query).
 * Success is only the documented success values.
 */
export type BanksapiBaReentryOutcome =
  | "complete"
  | "pending"
  | "failed"
  | "ignore";

const BANKSAPI_BA_REENTRY_COMPLETE = new Set([
  "ACCOUNT_CREATED",
  "PAYMENT_SUCCESS",
  "INI_LETTER_CREATED",
]);

const BANKSAPI_BA_REENTRY_PENDING = new Set(["WAITING_FOR_PROVIDER"]);

const BANKSAPI_BA_REENTRY_FAILED = new Set([
  "LEGAL_NOT_ACCEPTED",
  "USER_CANCELLED",
  "BACKEND_ERROR",
  "INVALID_CREDENTIALS",
  "INVALID_TAN",
  "ERROR",
  "NO_ACCOUNTS",
  "ERROR_CREATING_INI_LETTER",
  "ERROR_NO_ACCOUNTS",
  "INVALID_BANK_TRANSFER_DATA",
  "INVALID_CALLBACK_URL",
  "INVALID_CALLBACK_URL_BASE",
  "NO_CALLBACK_URL",
  "NO_SECURITY_METHOD",
  "CONCURRENT_CREATION_OF_SAME_ACCESS",
  "SESSION_TIMEOUT",
  "NO_SESSION",
  "INVALID_SESSION",
  "NO_USE_CASE",
]);

export function mapBanksapiBaReentry(
  raw: string | null | undefined,
): BanksapiBaReentryOutcome {
  const value = raw?.trim().toUpperCase() ?? "";
  if (!value) return "ignore";
  if (BANKSAPI_BA_REENTRY_COMPLETE.has(value)) return "complete";
  if (BANKSAPI_BA_REENTRY_PENDING.has(value)) return "pending";
  if (BANKSAPI_BA_REENTRY_FAILED.has(value)) return "failed";
  return "ignore";
}

export function isBanksapiBaReentryFailure(
  raw: string | null | undefined,
): boolean {
  return mapBanksapiBaReentry(raw) === "failed";
}

export function banksapiAccessNeedsSca(raw: unknown): boolean {
  return Boolean(
    banksapiRelationHref(raw, "start_sca") ||
      banksapiRelationHref(raw, "authenticate"),
  );
}

export function banksapiIssuesIndicateSca(raw: unknown): boolean {
  const list = unwrapBanksapiList(raw, ["issues", "stoerungen", "störungen"]);
  for (const item of list) {
    const o = asRecord(item);
    const blob = [
      asString(o?.code),
      asString(o?.type),
      asString(o?.typ),
      asString(o?.art),
      asString(o?.message),
      asString(o?.nachricht),
      asString(o?.text),
    ]
      .filter(Boolean)
      .join(" ")
      .toUpperCase();
    if (/SCA|CONSENT|TAN|AUTH|FREIGABE|ZUSTIMMUNG/.test(blob)) return true;
  }
  return false;
}

export function mapBanksapiProvider(raw: unknown): RemoteInstitution | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = asString(o.id);
  const name = asString(o.name);
  if (!id || !name) return null;
  const logo = asString(o.logo) ?? relationHref(o.relations, "logo");
  const capabilities = Array.isArray(o.capabilities)
    ? o.capabilities.filter((c): c is string => typeof c === "string")
    : [];
  const supportedScopes = banksapiScopesFromCapabilities(capabilities);
  return {
    id,
    name,
    bic: asString(o.bic),
    blz: asString(o.blz),
    city: null,
    logo,
    countries: ["DE"],
    transactionTotalDays: null,
    groupId: asString(o.group),
    supportedScopes: supportedScopes.length > 0 ? supportedScopes : null,
  };
}

export function banksapiScopesFromCapabilities(
  capabilities: readonly string[],
): Array<"cash" | "depot" | "card" | "bausparen"> {
  const set = new Set(capabilities.map((c) => c.trim().toUpperCase()));
  const out: Array<"cash" | "depot" | "card" | "bausparen"> = [];
  if (set.has("KONTEN")) out.push("cash");
  if (set.has("DEPOTS")) out.push("depot");
  if (set.has("KARTEN")) out.push("card");
  if (set.has("BAUSPAR")) out.push("bausparen");
  return out;
}

export function mapBanksapiProviderList(
  raw: unknown,
): readonly RemoteInstitution[] {
  const nested = unwrapBanksapiList(raw, [
    "providers",
    "coredata",
    "data",
    "items",
  ]);
  const candidates: unknown[] =
    nested.length > 0 ? nested : banksapiProviderMapValues(raw);
  const out: RemoteInstitution[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const mapped = mapBanksapiProvider(item);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    out.push(mapped);
  }
  return out;
}

function banksapiProviderMapValues(raw: unknown): unknown[] {
  const o = asRecord(raw);
  if (!o) return [];
  const out: unknown[] = [];
  for (const [key, value] of Object.entries(o)) {
    if (key === "relations") continue;
    const rec = asRecord(value);
    if (!rec) continue;
    out.push(rec.id ? rec : { ...rec, id: key });
  }
  return out;
}

/** REG/Protect Demo Provider — always pickable when BANKSapi is the live AISP. */
export function banksapiDemoInstitution(): RemoteInstitution {
  return {
    id: BANKSAPI_DEMO_PROVIDER_ID,
    name: "Demo Provider",
    bic: "DEMO1234",
    blz: "12345678",
    city: null,
    logo: null,
    countries: ["DE"],
    transactionTotalDays: null,
    groupId: "demo",
    supportedScopes: ["cash", "depot", "card"],
  };
}

export function withBanksapiDemoProvider(
  list: readonly RemoteInstitution[],
  query?: string | null,
  groupId?: string | null,
): RemoteInstitution[] {
  const demo = banksapiDemoInstitution();
  const group = groupId?.trim() ?? "";
  if (group && demo.groupId !== group) return [...list];
  const search = query?.trim().toLowerCase() ?? "";
  if (search) {
    const hay =
      `${demo.name} ${demo.blz ?? ""} ${demo.bic ?? ""}`.toLowerCase();
    if (!hay.includes(search)) return [...list];
  }
  if (list.some((row) => row.id === demo.id)) return [...list];
  return [demo, ...list];
}

export function isBanksapiAuthFailure(message: string): boolean {
  return (
    message === "BANKSAPI_HTTP_401" ||
    message === "BANKSAPI_HTTP_403" ||
    message === ACCOUNT_AGGREGATION_NOT_CONFIGURED
  );
}

export type BanksapiAccessStatus = "active" | "pending" | "error" | "revoked";

export function mapBanksapiAccessStatus(raw: unknown): BanksapiAccessStatus {
  const o = asRecord(raw);
  const status = asString(o?.status)?.toUpperCase() ?? "";
  if (status === "VOLLSTAENDIG" || status === "VOLLSTÄNDIG") return "active";
  if (status === "GELOESCHT" || status === "GELÖSCHT") return "revoked";
  if (status.includes("FEHLER") || status === "ERROR") return "error";
  return "pending";
}

/** Adapter connection status — SCA rels become needs_reauth. */
export function banksapiAccessProviderId(raw: unknown): string | null {
  return asString(asRecord(raw)?.providerId);
}

export function mapBanksapiConnectionStatus(
  raw: unknown,
): AggregationConnectionStatus {
  if (banksapiAccessNeedsSca(raw)) return "needs_reauth";
  const mapped = mapBanksapiAccessStatus(raw);
  if (mapped === "active") return "active";
  if (mapped === "error") return "error";
  if (mapped === "revoked") return "revoked";
  return "pending";
}

export function parseBanksapiWebformLocation(
  location: string | null | undefined,
  baseUrl: string,
): { authorizeUrl: string; sessionId: string | null } | null {
  const raw = location?.trim() ?? "";
  if (!raw) return null;
  try {
    const url = new URL(raw, `${baseUrl.replace(/\/$/, "")}/`);
    const sessionId = url.searchParams.get("session")?.trim() || null;
    return { authorizeUrl: url.toString(), sessionId };
  } catch {
    return null;
  }
}

export function withBanksapiCallbackUrl(
  authorizeUrl: string,
  callbackUrl: string,
): string {
  try {
    const url = new URL(authorizeUrl);
    if (!url.searchParams.get("callbackUrl")) {
      url.searchParams.set("callbackUrl", callbackUrl);
    }
    return url.toString();
  } catch {
    return authorizeUrl;
  }
}

/**
 * BANKSapi `maxTransactions`: without it the bank access only ever holds the
 * last 90 days (PSD2 default), so "Dieses Jahr laden" cannot reach 1 January.
 * Ask for the full history only on calls where the user is in the bank
 * Web Form anyway (create, renew, start SCA) — never on the silent refresh.
 */
export const BANKSAPI_MAX_TRANSACTIONS = "all";

/** `path` plus `maxTransactions=all`, keeping any query it already has. */
export function withBanksapiFullHistory(path: string): string {
  if (/[?&]maxTransactions=/.test(path)) return path;
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}maxTransactions=${BANKSAPI_MAX_TRANSACTIONS}`;
}

/** True for the Start SCA call (`POST …/{access-id}/consent`). */
export function isBanksapiStartConsentPath(path: string): boolean {
  const bare = path.split("?")[0] ?? "";
  return /\/customer\/v2\/bankzugaenge\/[^/]+\/consent$/.test(bare);
}

export function isBanksapiOptionalEndpointMiss(message: string): boolean {
  return message === "BANKSAPI_HTTP_404";
}

export function firstBanksapiAccessId(raw: unknown): string | null {
  const o = asRecord(raw);
  if (!o) return null;
  const keys = Object.keys(o).filter((k) => k !== "relations");
  return keys[0] ?? asString(o.id);
}

export function banksapiAccessFromMap(raw: unknown, accessId: string): unknown {
  const o = asRecord(raw);
  if (!o) return null;
  if (o[accessId]) return o[accessId];
  if (asString(o.id) === accessId) return o;
  return null;
}
