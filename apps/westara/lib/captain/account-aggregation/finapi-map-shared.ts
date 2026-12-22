/** Map finAPI Access JSON → capability types. No HTTP, no secrets. */

import {
  type AggregationAccountKind,
  type AggregationConnectScope,
  type RemoteAccount,
  type RemoteAccountDetails,
  type RemoteAccountDownloadStatus,
  type RemoteBalance,
  type RemoteHolding,
  type RemoteInstitution,
  type RemoteSecuritiesTransaction,
  type RemoteSecuritiesTxnType,
  type RemoteTransaction,
  refineAggregationAccountKind,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  finapiCashBookingType,
  isKnownFinapiCashType,
} from "@/lib/captain/account-aggregation/finapi-cash-booking-shared";
import {
  asDateOnly,
  asFinapiNumber,
  asNumber,
  asRecord,
  asString,
  finapiTransactionIsAdjustingEntry,
  readFinapiTypeLabel,
} from "@/lib/captain/account-aggregation/finapi-map-json-shared";

export {
  isKnownFinapiCashType,
  mapFinapiCashBookingType,
} from "@/lib/captain/account-aggregation/finapi-cash-booking-shared";
export { asFinapiNumber } from "@/lib/captain/account-aggregation/finapi-map-json-shared";
export {
  FINAPI_BANK_CONNECTION_EXISTS,
  FINAPI_UPDATE_WAIT_MS,
  FINAPI_WEBFORM_ACCOUNT_TYPES,
  FINAPI_WEBFORM_ADD_MORE_INTERFACES,
  FINAPI_WEBFORM_DEEP_INTERFACES,
  FINAPI_WEBFORM_MEMBERSHIP_INTERFACES,
  FINAPI_WEBFORM_TYPES_BY_SCOPE,
  type FinapiWebformAccountType,
  finapiBackgroundUpdatePlan,
  finapiPsuDeviceOs,
  finapiPsuHeaders,
  finapiUpdateSessionAccountTypes,
  finapiWebformTypesForScope,
  finapiWebformTypesForScopes,
  isFinapiDuplicateBankConnection,
} from "@/lib/captain/account-aggregation/finapi-map-webform-shared";

/**
 * Optional securities endpoints: missing resource / not licensed.
 * 400 is a bad query (wrong date field, wrong account type) — fail closed.
 * Auth / rate-limit / 5xx must still throw.
 */
export function isFinapiOptionalEndpointMiss(message: string): boolean {
  return message === "FINAPI_HTTP_404";
}

/** Wrong date field / account-type query on optional securities GETs. */
export function isFinapiBadSecuritiesQuery(message: string): boolean {
  return message === "FINAPI_HTTP_400";
}

/**
 * Depot trade/position GETs that are missing on this bank — not a Holen fail.
 * 401 / 403 / 429 / 5xx still throw.
 */
export function isFinapiDepotTradeMiss(message: string): boolean {
  return (
    message === "FINAPI_HTTP_400" ||
    message === "FINAPI_HTTP_404" ||
    message === "FINAPI_HTTP_405"
  );
}

/** Access list calls — same cap as the bank catalog pager. */
export const FINAPI_LIST_MAX_PAGES = 20;

/** 1-based page numbers to request after the first page is known. */
export function finapiListPagesToFetch(
  pageCount: number,
  maxPages = FINAPI_LIST_MAX_PAGES,
): number[] {
  const last = Math.min(Math.max(1, Math.trunc(pageCount) || 1), maxPages);
  return Array.from({ length: last }, (_, index) => index + 1);
}

function maskIban(iban: string | null): string | null {
  if (!iban) return null;
  const cleaned = iban.replace(/\s+/g, "").toUpperCase();
  if (cleaned.length < 8) return cleaned;
  return `${cleaned.slice(0, 4)}••••${cleaned.slice(-4)}`;
}

export function finapiAccountKind(raw: string | null): AggregationAccountKind {
  const t = (raw ?? "").toUpperCase();
  if (t === "SAVINGS") return "savings";
  if (t === "BAUSPAREN") return "bausparen";
  if (t === "CREDIT_CARD") return "card";
  if (t === "SECURITY") return "depot";
  if (t === "LOAN") return "loan";
  if (t === "MEMBERSHIP") return "membership";
  return "cash";
}

function finapiAssetUrl(value: unknown): string | null {
  return asString(value) ?? asString(asRecord(value)?.url);
}

export function mapFinapiBank(
  raw: unknown,
  country?: string | null,
): RemoteInstitution | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asNumber(row.id);
  const name = asString(row.name);
  if (id == null || !name) return null;
  const location = asString(row.location);
  const group = asRecord(row.bankGroup);
  const groupId = asNumber(group?.id);
  const fallback = country?.trim().toUpperCase() ?? "";
  const countries = location
    ? [location.toUpperCase()]
    : fallback && fallback !== "XX"
      ? [fallback]
      : [];
  return {
    id: String(id),
    name,
    bic: asString(row.bic),
    blz: asString(row.blz),
    city: asString(row.city),
    logo: finapiAssetUrl(row.icon) ?? finapiAssetUrl(row.logo),
    countries,
    transactionTotalDays: null,
    groupId: groupId != null ? String(groupId) : null,
    supportedScopes: finapiSupportedScopesFromInterfaces(row.interfaces),
  };
}

/** Names from catalog banks or `GET /bankConnections/{id}` `interfaces`. */
export function finapiBankingInterfaceNames(interfaces: unknown): string[] {
  if (!Array.isArray(interfaces) || interfaces.length === 0) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of interfaces) {
    const rec = asRecord(item);
    const name = (
      asString(rec?.bankingInterface) ??
      asString(rec?.interface) ??
      ""
    ).toUpperCase();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

/**
 * Sandbox cannot sign XS2A against a real bank (SIGNATURE_INVALID, same digest).
 * Use the PIN channel when the catalog has it. Test banks stay on the redirect.
 */
export function finapiSandboxRealBankInterfaces(
  bank: unknown,
): readonly string[] | null {
  const row = asRecord(bank);
  if (!row) return null;
  if (row.isTestBank !== false) return null;
  const names = finapiBankingInterfaceNames(row.interfaces);
  if (names.includes("FINTS_SERVER")) return ["FINTS_SERVER"];
  if (names.includes("WEB_SCRAPER")) return ["WEB_SCRAPER"];
  return null;
}

export function finapiBankingInterfaceNamesFromConnection(
  payload: unknown,
): string[] {
  return finapiBankingInterfaceNames(asRecord(payload)?.interfaces);
}

/**
 * FinTS / scraper catalogs usually expose every cluster. XS2A or an empty
 * interface list is “don’t know” — some PSD2 banks still return CREDIT_CARD
 * on XS2A, so do not hide add-more.
 */
export function finapiSupportedScopesFromInterfaces(
  interfaces: unknown,
): AggregationConnectScope[] | null {
  const names = new Set(finapiBankingInterfaceNames(interfaces));
  if (names.size === 0) return null;
  const deep =
    names.has("FINTS_SERVER") ||
    names.has("FINTS") ||
    names.has("WEB_SCRAPER") ||
    names.has("WEB_SCRAPING");
  if (deep) {
    return ["cash", "depot", "card", "bausparen", "loan", "membership"];
  }
  return null;
}

/** GET Web Form by id — 404 / 5xx means the form is gone or the vendor died. */
export function isFinapiWebFormLookupMiss(message: string): boolean {
  return message === "FINAPI_HTTP_404" || message.startsWith("FINAPI_HTTP_5");
}

export const FINAPI_BANK_GROUP_ID_PREFIX = "group:";

function countryFromGroupName(name: string): string[] {
  const match = name.trim().match(/\(([A-Za-z]{2})\)\s*$/);
  const code = match?.[1]?.toUpperCase() ?? "";
  if (!code || code === "XX") return [];
  return [code];
}

export function mapFinapiBankGroup(raw: unknown): RemoteInstitution | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asNumber(row.id);
  const name = asString(row.name);
  if (id == null || !name) return null;
  return {
    id: `${FINAPI_BANK_GROUP_ID_PREFIX}${id}`,
    name,
    bic: null,
    blz: null,
    city: null,
    logo: finapiAssetUrl(row.icon) ?? finapiAssetUrl(row.logo),
    countries: countryFromGroupName(name),
    transactionTotalDays: null,
    groupId: String(id),
  };
}

export function mapFinapiBankGroupList(payload: unknown): RemoteInstitution[] {
  const root = asRecord(payload);
  const groups = root?.bankGroups;
  if (!Array.isArray(groups)) return [];
  const out: RemoteInstitution[] = [];
  for (const group of groups) {
    const mapped = mapFinapiBankGroup(group);
    if (mapped) out.push(mapped);
  }
  return out;
}

function finapiAccountRecord(raw: unknown): Record<string, unknown> | null {
  const root = asRecord(raw);
  if (!root) return null;
  const nested = asRecord(root.account);
  if (nested && asNumber(nested.id) != null) return nested;
  return root;
}

export function finapiAccountDownloadStatus(
  raw: string | null | undefined,
): RemoteAccountDownloadStatus | null {
  switch ((raw ?? "").trim().toUpperCase()) {
    case "UPDATED":
      return "updated";
    case "DOWNLOAD_FAILED":
      return "download_failed";
    case "UPDATED_FIXED":
      return "updated_fixed";
    case "DEPRECATED":
      return "deprecated";
    default:
      return null;
  }
}

/** DEPRECATED is an existing account finAPI could not match. Do not insert a twin. */
export function finapiShouldInsertAccount(
  status: RemoteAccountDownloadStatus | null | undefined,
): boolean {
  return status !== "deprecated";
}

export function mapFinapiAccount(raw: unknown): RemoteAccountDetails | null {
  const row = finapiAccountRecord(raw);
  if (!row) return null;
  const id = asNumber(row.id);
  if (id == null) return null;
  const ibanFull = asString(row.iban);
  const currency =
    asString(row.accountCurrency) ?? asString(row.currency) ?? "EUR";
  const officialKind = finapiAccountKind(asString(row.accountType));
  const account: RemoteAccount = {
    externalId: String(id),
    kind: refineAggregationAccountKind(officialKind, asString(row.accountName)),
    currency: currency.toUpperCase().slice(0, 3),
    displayName: asString(row.accountName),
    ibanMasked: maskIban(ibanFull),
    accountHolderName: asString(row.accountHolderName),
    downloadStatus: finapiAccountDownloadStatus(asString(row.status)),
  };
  return {
    ...account,
    ibanFull,
    officialKind,
  };
}

export function mapFinapiBalance(raw: unknown): RemoteBalance | null {
  const details = mapFinapiAccount(raw);
  if (!details) return null;
  const row = finapiAccountRecord(raw);
  const amount = asNumber(row?.balance);
  if (amount == null) return null;
  return {
    externalId: details.externalId,
    amount: String(amount),
    currency: details.currency,
    asOf: asString(row?.balanceDate),
  };
}

export function mapFinapiTransaction(raw: unknown): RemoteTransaction | null {
  const row = asRecord(raw);
  if (!row) return null;
  if (finapiTransactionIsAdjustingEntry(row)) return null;
  const id = asNumber(row.id);
  const amount = asNumber(row.amount);
  const bookedOn =
    asString(row.bankBookingDate) ?? asString(row.finapiBookingDate);
  if (id == null || amount == null || !bookedOn) return null;
  const extra = asString(row.additionalInformation);
  const bookingType = finapiCashBookingType(
    asString(row.type) ?? asString(row.transactionType),
    extra,
  );
  const purpose =
    asString(row.purpose) ??
    (extra && !isKnownFinapiCashType(extra) ? extra : null);
  const counterpart = asString(row.counterpartName);
  return {
    externalId: String(id),
    bookedOn,
    amount: String(amount),
    currency: (asString(row.currency) ?? "EUR").toUpperCase().slice(0, 3),
    description: counterpart || purpose || "Bank transaction",
    counterpartName: counterpart,
    purpose,
    bookingType,
  };
}

/** Official sandbox banks that accept documented demo logins. */
const FINAPI_PINNED_TEST_BANK_IDS = new Set([
  "280001", // finAPI Test Bank DEMO0001 — demo / demo
  "280002", // finAPI Test Redirect Bank
  "281022", // finAPI Demobank
  "277672", // FinAPI Test Bank (legacy BLZ 00000000)
]);

export function mergeFinapiInstitutionLists(
  testBanks: readonly RemoteInstitution[],
  popular: readonly RemoteInstitution[],
): RemoteInstitution[] {
  const pinned: RemoteInstitution[] = [];
  const otherTest: RemoteInstitution[] = [];
  for (const bank of testBanks) {
    if (FINAPI_PINNED_TEST_BANK_IDS.has(bank.id)) pinned.push(bank);
    else otherTest.push(bank);
  }
  pinned.sort((a, b) => a.id.localeCompare(b.id));
  const seen = new Set<string>();
  const out: RemoteInstitution[] = [];
  for (const bank of [...pinned, ...otherTest, ...popular]) {
    if (seen.has(bank.id)) continue;
    seen.add(bank.id);
    out.push(bank);
  }
  return out;
}

export function readFinapiPaging(payload: unknown): {
  page: number;
  pageCount: number;
} {
  const root = asRecord(payload);
  const paging = asRecord(root?.paging);
  const page = asNumber(paging?.page) ?? 1;
  const pageCount = asNumber(paging?.pageCount) ?? 1;
  return {
    page: Math.max(1, page),
    pageCount: Math.max(1, pageCount),
  };
}

export function mapFinapiBankList(
  payload: unknown,
  country?: string | null,
): RemoteInstitution[] {
  const root = asRecord(payload);
  const banks = root?.banks;
  if (!Array.isArray(banks)) return [];
  const out: RemoteInstitution[] = [];
  for (const bank of banks) {
    const mapped = mapFinapiBank(bank, country);
    if (mapped) out.push(mapped);
  }
  return out;
}

export function mapFinapiAccountList(payload: unknown): RemoteAccountDetails[] {
  const root = asRecord(payload);
  const accounts = root?.accounts;
  if (!Array.isArray(accounts)) return [];
  const out: RemoteAccountDetails[] = [];
  for (const account of accounts) {
    const mapped = mapFinapiAccount(account);
    if (mapped) out.push(mapped);
  }
  return out;
}

export function mapFinapiTransactionList(
  payload: unknown,
): RemoteTransaction[] {
  const root = asRecord(payload);
  const transactions = root?.transactions;
  if (!Array.isArray(transactions)) return [];
  const out: RemoteTransaction[] = [];
  for (const tx of transactions) {
    const mapped = mapFinapiTransaction(tx);
    if (mapped) out.push(mapped);
  }
  return out;
}

export function mapFinapiSecuritiesTxnType(
  raw: string | null | undefined,
): RemoteSecuritiesTxnType | null {
  const t = (raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (
    t === "PURCHASE" ||
    t === "BUY" ||
    t === "BUYING" ||
    t === "BUY_TO_OPEN" ||
    t === "KAUF" ||
    t === "WERTPAPIERKAUF" ||
    t === "WP_KAUF" ||
    t === "BUY_SECURITY" ||
    t === "SECURITY_BUY" ||
    t === "SECURITY_PURCHASE" ||
    t === "BUY_ORDER" ||
    t === "EXECUTED_BUY" ||
    t === "TRADE_BUY" ||
    t === "ACQUISITION" ||
    t === "SUBSCRIPTION" ||
    t === "REINVESTMENT"
  ) {
    return "buy";
  }
  if (
    t === "SALE" ||
    t === "SELL" ||
    t === "SELLING" ||
    t === "SELL_TO_CLOSE" ||
    t === "VERKAUF" ||
    t === "WERTPAPIERVERKAUF" ||
    t === "WP_VERKAUF" ||
    t === "SELL_SECURITY" ||
    t === "SECURITY_SELL" ||
    t === "SECURITY_SALE" ||
    t === "SELL_ORDER" ||
    t === "EXECUTED_SELL" ||
    t === "TRADE_SELL" ||
    t === "DISPOSAL" ||
    t === "REDEMPTION"
  ) {
    return "sell";
  }
  if (
    t === "DIVIDEND" ||
    t === "DIVIDENDS" ||
    t === "INTEREST" ||
    t === "COUPON" ||
    t === "STOCK_DIVIDEND" ||
    t === "ERTRAGNIS" ||
    t === "ERTRAGNISGUTSCHRIFT" ||
    t === "WP_ERTRAGNISGUTSCHRIFT"
  ) {
    return "dividend";
  }
  if (
    t === "TRANSFER_IN" ||
    t === "DEPOSIT" ||
    t === "BOOKING_IN" ||
    t === "INBOUND" ||
    t === "BONUS" ||
    t === "SPIN_OFF"
  ) {
    return "transfer_in";
  }
  if (
    t === "TRANSFER_OUT" ||
    t === "WITHDRAWAL" ||
    t === "BOOKING_OUT" ||
    t === "OUTBOUND"
  ) {
    return "transfer_out";
  }
  if (
    t === "FEE" ||
    t === "FEES" ||
    t === "COST" ||
    t === "TAX" ||
    t === "TAXES" ||
    t === "WITHHOLDING_TAX" ||
    t === "KAPITALERTRAGSTEUER" ||
    t === "DEPOTENTGELT"
  ) {
    return "fee";
  }
  return null;
}

/** Infer a type from the same securities row's purpose text — never Giro. */
export function mapFinapiSecuritiesTxnTypeFromPurpose(
  raw: string | null | undefined,
): RemoteSecuritiesTxnType | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  const upper = text.toUpperCase();
  if (
    /VERKAUF/.test(upper) ||
    /\bSALE\b/.test(upper) ||
    /\bSELL\b/.test(upper)
  ) {
    return "sell";
  }
  if (
    /KAUF/.test(upper) ||
    /\bPURCHASE\b/.test(upper) ||
    /\bBUY\b/.test(upper)
  ) {
    return "buy";
  }
  if (
    /DIVIDEND/.test(upper) ||
    /ERTR.GNIS/.test(upper) ||
    /\bCOUPON\b/.test(upper)
  ) {
    return "dividend";
  }
  if (/DEPOTENTGELT/.test(upper) || /\bGEB.HR/.test(upper)) {
    return "fee";
  }
  return null;
}

function firstNonZeroFinapiNumber(
  ...values: Array<number | null | undefined>
): number | null {
  for (const value of values) {
    if (value != null && Math.abs(value) > 0) return value;
  }
  for (const value of values) {
    if (value != null) return value;
  }
  return null;
}

function finapiSecurityQuote(row: Record<string, unknown>): number | null {
  return firstNonZeroFinapiNumber(
    asFinapiNumber(row.entryQuote),
    asFinapiNumber(row.entry_quote),
    asFinapiNumber(row.price),
    asFinapiNumber(row.quote),
    asFinapiNumber(row.quoteValue),
    asFinapiNumber(row.quote_value),
  );
}

function finapiSecurityAccountId(row: Record<string, unknown>): string | null {
  const id = asNumber(row.accountId) ?? asNumber(row.account_id);
  return id != null ? String(id) : null;
}

function asGermanDay(value: string | null | undefined): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value?.trim() ?? "");
  if (!match) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export type FinapiDepotPurposeFields = {
  type: RemoteSecuritiesTxnType | null;
  wkn: string | null;
  isin: string | null;
  name: string | null;
  quantity: number | null;
  price: number | null;
  tradeDate: string | null;
};

/**
 * VR / German depot booking text on Access `purpose` — same SECURITY remote,
 * never a sibling Giro. Fills ISIN / WKN / Menge / Kurs / Handelstag when the
 * official Transaction schema has no instrument fields.
 */
export function parseFinapiDepotPurpose(
  raw: string | null | undefined,
): FinapiDepotPurposeFields {
  const empty: FinapiDepotPurposeFields = {
    type: null,
    wkn: null,
    isin: null,
    name: null,
    quantity: null,
    price: null,
    tradeDate: null,
  };
  const text = (raw ?? "").trim();
  if (!text) return empty;
  const wknMatch = /\bWKN\s+([A-Z0-9]{6})\b/i.exec(text);
  const isinMatch = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/i.exec(text);
  const dayMatch = /HANDELSTAG\s+(\d{2}\.\d{2}\.\d{4})/i.exec(text);
  const mengeMatch = /MENGE\s+([0-9.\s]+,[0-9]+|[0-9]+(?:[.,][0-9]+)?)/i.exec(
    text,
  );
  const kursMatch = /KURS\s+([0-9.\s]+,[0-9]+|[0-9]+(?:[.,][0-9]+)?)/i.exec(
    text,
  );
  let name: string | null = null;
  if (isinMatch?.index != null) {
    const after = text.slice(isinMatch.index + isinMatch[0].length);
    const stop = after.search(
      /\s+(DEPOTNR|HANDELSTAG|MENGE|KURS|AUFTRAGSNR)\b/i,
    );
    const sliced = (stop >= 0 ? after.slice(0, stop) : after)
      .replace(/^[/\s,.-]+/, "")
      .trim();
    name = sliced || null;
  }
  return {
    type: mapFinapiSecuritiesTxnTypeFromPurpose(text),
    wkn: wknMatch?.[1]?.toUpperCase() ?? null,
    isin: isinMatch?.[1]?.toUpperCase() ?? null,
    name,
    quantity: asFinapiNumber(mengeMatch?.[1] ?? null),
    price: asFinapiNumber(kursMatch?.[1] ?? null),
    tradeDate: asGermanDay(dayMatch?.[1] ?? null),
  };
}

export function mapFinapiSecurity(raw: unknown): RemoteHolding | null {
  const row = asRecord(raw);
  if (!row) return null;
  const nested = asRecord(row.security) ?? row;
  const id = asNumber(row.id) ?? asNumber(nested.id);
  const quantity =
    asFinapiNumber(row.quantityNominal) ??
    asFinapiNumber(row.quantity_nominal) ??
    asFinapiNumber(row.quantity) ??
    asFinapiNumber(row.nominal) ??
    asFinapiNumber(nested.quantityNominal) ??
    asFinapiNumber(nested.quantity_nominal) ??
    asFinapiNumber(nested.quantity);
  if (id == null || quantity == null) return null;
  const price = finapiSecurityQuote(row) ?? finapiSecurityQuote(nested);
  const marketValue =
    asFinapiNumber(row.marketValue) ??
    asFinapiNumber(row.market_value) ??
    asFinapiNumber(nested.marketValue) ??
    asFinapiNumber(nested.market_value);
  return {
    externalId: String(id),
    symbol:
      asString(row.ticker) ??
      asString(row.symbol) ??
      asString(nested.ticker) ??
      asString(nested.symbol),
    isin: asString(row.isin) ?? asString(nested.isin),
    wkn: asString(row.wkn) ?? asString(nested.wkn),
    name:
      asString(row.name) ??
      asString(row.securityName) ??
      asString(nested.name) ??
      asString(nested.securityName),
    quantity: String(quantity),
    price: price != null ? String(price) : null,
    marketValue: marketValue != null ? String(marketValue) : null,
    currency:
      asString(row.currencyMarketValue) ??
      asString(row.currency_market_value) ??
      asString(row.currencyQuote) ??
      asString(row.currency) ??
      asString(nested.currency),
    asOf:
      asDateOnly(row.quoteDate) ??
      asDateOnly(row.quote_date) ??
      asDateOnly(row.balanceDate) ??
      asDateOnly(nested.quoteDate) ??
      asDateOnly(nested.quote_date),
  };
}

export function mapFinapiSecurityList(payload: unknown): RemoteHolding[] {
  return mapFinapiSecurityListResult(payload).rows;
}

export function mapFinapiSecurityListResult(
  payload: unknown,
  accountRef?: string | null,
): FinapiMappedList<RemoteHolding> {
  const root = asRecord(payload);
  const nested = asRecord(root?.securityList);
  const list = root?.securities ?? nested?.securities;
  if (!Array.isArray(list)) return { rows: [], unmapped: 0 };
  const wanted = accountRef?.trim() ?? "";
  const rows: RemoteHolding[] = [];
  let unmapped = 0;
  for (const item of list) {
    const record = asRecord(item);
    const accountId = record ? finapiSecurityAccountId(record) : null;
    if (wanted && accountId && accountId !== wanted) continue;
    const mapped = mapFinapiSecurity(item);
    if (mapped) rows.push(mapped);
    else unmapped += 1;
  }
  return { rows, unmapped };
}

function finapiSecuritiesTxnTypeFromRow(
  row: Record<string, unknown>,
  purpose: string | null,
  amount: number | null,
): RemoteSecuritiesTxnType | null {
  const labels = [
    readFinapiTypeLabel(row.type),
    readFinapiTypeLabel(row.transactionType),
    readFinapiTypeLabel(row.orderType),
    readFinapiTypeLabel(row.securitiesTransactionType),
    readFinapiTypeLabel(row.securityTransactionType),
  ];
  for (const label of labels) {
    const mapped = mapFinapiSecuritiesTxnType(label);
    if (mapped) return mapped;
  }
  const fromPurpose = mapFinapiSecuritiesTxnTypeFromPurpose(purpose);
  if (fromPurpose) return fromPurpose;
  if (amount != null && amount !== 0) {
    return amount < 0 ? "buy" : "sell";
  }
  return null;
}

export function mapFinapiSecuritiesTransaction(
  raw: unknown,
): RemoteSecuritiesTransaction | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asNumber(row.id) ?? asNumber(row.transactionId);
  const security = asRecord(row.security) ?? asRecord(row.instrument) ?? row;
  const purpose =
    asString(row.purpose) ??
    asString(row.additionalInformation) ??
    asString(row.typeDescription);
  const parsedPurpose = parseFinapiDepotPurpose(purpose);
  const bookedOn =
    parsedPurpose.tradeDate ??
    asDateOnly(row.bankBookingDate) ??
    asDateOnly(row.finapiBookingDate) ??
    asDateOnly(row.valueDate) ??
    asDateOnly(row.bookingDate) ??
    asDateOnly(row.tradeDate);
  const price =
    asFinapiNumber(row.price) ??
    asFinapiNumber(row.quote) ??
    asFinapiNumber(row.entryQuote) ??
    finapiSecurityQuote(security) ??
    parsedPurpose.price;
  const vendorQuantity =
    asFinapiNumber(row.quantity) ??
    asFinapiNumber(row.quantityNominal) ??
    asFinapiNumber(row.nominal) ??
    parsedPurpose.quantity;
  const vendorAmount =
    asFinapiNumber(row.amount) ?? asFinapiNumber(row.marketValue);
  const txnType = finapiSecuritiesTxnTypeFromRow(row, purpose, vendorAmount);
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
  if (
    id == null ||
    !bookedOn ||
    amount == null ||
    quantity == null ||
    !txnType
  ) {
    return null;
  }
  return {
    externalId: String(id),
    bookedOn,
    transactionType: txnType,
    quantity: String(quantity),
    amount: String(amount),
    price: price != null ? String(price) : null,
    currency: (asString(row.currency) ?? "EUR").toUpperCase().slice(0, 3),
    isin: asString(security.isin) ?? asString(row.isin) ?? parsedPurpose.isin,
    wkn: asString(security.wkn) ?? asString(row.wkn) ?? parsedPurpose.wkn,
    name:
      asString(security.name) ??
      asString(security.securityName) ??
      parsedPurpose.name ??
      asString(row.purpose),
    description: purpose,
  };
}

export type FinapiMappedList<T> = {
  rows: T[];
  /** Vendor rows we saw but could not map (unknown type / missing fields). */
  unmapped: number;
  unmappedTypes?: string[];
};

function finapiSecuritiesUnmappedLabel(raw: unknown): string {
  const row = asRecord(raw);
  if (!row) return "invalid";
  return (
    readFinapiTypeLabel(row.type) ??
    readFinapiTypeLabel(row.transactionType) ??
    readFinapiTypeLabel(row.orderType) ??
    "missing_fields"
  );
}

export function mapFinapiSecuritiesTransactionList(
  payload: unknown,
): FinapiMappedList<RemoteSecuritiesTransaction> {
  const root = asRecord(payload);
  const list =
    root?.securitiesTransactions ??
    root?.securityTransactions ??
    root?.transactions;
  if (!Array.isArray(list)) return { rows: [], unmapped: 0 };
  const rows: RemoteSecuritiesTransaction[] = [];
  let unmapped = 0;
  const unmappedTypes: string[] = [];
  for (const item of list) {
    const mapped = mapFinapiSecuritiesTransaction(item);
    if (mapped) {
      rows.push(mapped);
    } else {
      unmapped += 1;
      unmappedTypes.push(finapiSecuritiesUnmappedLabel(item));
    }
  }
  return unmappedTypes.length > 0
    ? { rows, unmapped, unmappedTypes }
    : { rows, unmapped };
}

export function readFinapiWebFormPayload(payload: unknown): {
  id: string | null;
  url: string | null;
  status: string | null;
  bankConnectionId: number | null;
} {
  const root = asRecord(payload);
  const inner = asRecord(root?.payload);
  const bankConnectionId = asNumber(inner?.bankConnectionId);
  return {
    id: asString(root?.id),
    url: asString(root?.url),
    status: asString(root?.status),
    bankConnectionId,
  };
}

/** Web Form 2.0 `POST /api/tasks/backgroundUpdate` + `GET /api/tasks/{id}`. */
export function readFinapiTaskPayload(payload: unknown): {
  id: string | null;
  status: string | null;
  webFormId: string | null;
  webFormUrl: string | null;
  bankConnectionId: number | null;
  errorCode: string | null;
} {
  const root = asRecord(payload);
  const inner = asRecord(root?.payload);
  const webForm = asRecord(inner?.webForm) ?? asRecord(root?.webForm);
  return {
    id: asString(root?.id),
    status: asString(root?.status),
    webFormId: asString(webForm?.id),
    webFormUrl: asString(webForm?.url),
    bankConnectionId: asNumber(inner?.bankConnectionId),
    errorCode: asString(inner?.errorCode),
  };
}

/** Still running — poll until a web-form URL or a terminal status. */
export function finapiTaskIsOpen(status: string | null): boolean {
  const value = (status ?? "").toUpperCase();
  if (!value) return true;
  return (
    value !== "COMPLETED" &&
    value !== "COMPLETED_WITH_ERROR" &&
    value !== "EXPIRED" &&
    value !== "ABORTED"
  );
}

export type FinapiBackgroundUpdateOutcome =
  | "form"
  | "completed"
  | "failed"
  | "open";

/** How createUpdateSession should treat a polled backgroundUpdate task. */
export function finapiBackgroundUpdateOutcome(task: {
  status: string | null;
  webFormUrl: string | null;
}): FinapiBackgroundUpdateOutcome {
  if (task.webFormUrl?.trim()) return "form";
  const status = (task.status ?? "").toUpperCase();
  // The task freezes here. Watch the web form, do not keep polling the task.
  if (status === "WEB_FORM_REQUIRED") return "failed";
  if (status === "COMPLETED") return "completed";
  if (
    status === "COMPLETED_WITH_ERROR" ||
    status === "EXPIRED" ||
    status === "ABORTED"
  ) {
    return "failed";
  }
  if (finapiTaskIsOpen(task.status)) return "open";
  return "failed";
}

/** Map a silent backgroundUpdate poll to the Holen refresh contract. */
export function aggregationRefreshFromBackgroundUpdate(
  outcome: FinapiBackgroundUpdateOutcome,
): "updated" | "sca" | "unchanged" {
  if (outcome === "completed") return "updated";
  if (outcome === "form") return "sca";
  return "unchanged";
}

/** Finished vendor talk — cache TTL. Timeout / still-open must retry. */
export function finapiSilentRefreshShouldCache(
  outcome: FinapiBackgroundUpdateOutcome,
): boolean {
  return outcome === "completed" || outcome === "form" || outcome === "failed";
}
