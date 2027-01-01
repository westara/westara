import { accountKnownBank } from "@/lib/captain/accounts/account-bank-name-shared";
import { FIAT_ACCOUNT_CURRENCIES } from "@/lib/captain/accounts/account-currency-shared";
import { accountHubAisOwnsCash } from "@/lib/captain/accounts/account-hub-actions-shared";
import { ACCOUNT_TYPE_VALUES } from "@/lib/captain/accounts/account-type-mapping-shared";
import type { MissingCashBalance } from "@/lib/captain/accounts/cash-balance-shared";
import {
  type IlliquidPhysicalMeta,
  illiquidListDisplayValue,
  isIlliquidAccountType,
  isIlliquidPickerAccountType,
} from "@/lib/captain/accounts/illiquid-shared";
import { loanListBalance } from "@/lib/captain/accounts/loan-list-shared";
import {
  accountTypeFeedsActuals,
  isBtcAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { isBankBookAccountName } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { CAPTAIN_BTC_ORANGE } from "@/lib/captain/core/chart-colors-shared";
import type { AccountType } from "@/lib/captain/core/types";
import type { ReceivableAccountView } from "@/lib/captain/receivables/receivable-types-shared";
import type { AccountAttribution } from "@/lib/household/attribution-shared";

export {
  FIAT_ACCOUNT_CURRENCIES,
  resolveAccountCurrencyOptions,
} from "@/lib/captain/accounts/account-currency-shared";

export type AccountLiveBookSources = {
  ais: boolean;
  etoro: boolean;
  wealthapi: boolean;
  ibkr: boolean;
};

export const EMPTY_ACCOUNT_LIVE_BOOK_SOURCES: AccountLiveBookSources = {
  ais: false,
  etoro: false,
  wealthapi: false,
  ibkr: false,
};

export type AccountLinkExtras = {
  actualsCount: number;
  actualsNet: number;
  statementCount: number;
  /** Strategy sleeves on an ending-value depot. Not bank statement checks. */
  statementSleeveCount: number;
  liveBookSources: AccountLiveBookSources;
  hasWatchOnly: boolean;
  institutionLogoUrl: string | null;
  aisStatus: string | null;
  aisLastError: string | null;
  aisRemoteCount: number;
  aisRemoteLabels: string[];
  aisRemoteKind: string | null;
};

export const EMPTY_ACCOUNT_LINK_EXTRAS: AccountLinkExtras = {
  actualsCount: 0,
  actualsNet: 0,
  statementCount: 0,
  statementSleeveCount: 0,
  liveBookSources: EMPTY_ACCOUNT_LIVE_BOOK_SOURCES,
  hasWatchOnly: false,
  institutionLogoUrl: null,
  aisStatus: null,
  aisLastError: null,
  aisRemoteCount: 0,
  aisRemoteLabels: [],
  aisRemoteKind: null,
};

export type AccountSettingsRow = {
  id: string;
  /** Book owner. Used to see whether this login's Portemonnaie slot is taken. */
  userId?: string;
  name: string;
  slug: string;
  accountType: string;
  nativeCurrency: string;
  ownerLabel: string | null;
  attribution: AccountAttribution;
  color: string | null;
  connectionStatus: string;
  isActive: boolean;
  /** Designated EUR Portemonnaie. Absent on older payloads. */
  isPortemonnaie?: boolean;
  /**
   * Always null on the settings DTO. The edit field stays empty.
   * Display uses `ibanLast4` (the column, or the last four of a legacy full IBAN).
   */
  iban: string | null;
  ibanLast4: string | null;
  /**
   * The row holds a full IBAN in `accounts.iban` (plaintext legacy or sealed).
   * Only this flag reaches the browser, never the value. Drives "Remove IBAN".
   */
  hasStoredFullIban: boolean;
  /** Bank, broker, or exchange institution label. */
  institutionName: string | null;
  /** HTTPS bank mark from a live AIS link — list/picker only. */
  institutionLogoUrl?: string | null;
  /**
   * Depot number, exchange UID, or wallet label (maps to external_account_id).
   */
  externalRef: string | null;
  /** BTC network slug when accountType is btc_wallet. */
  network: string | null;
  notes: string | null;
  positionCount: number;
  /**
   * Open BTC quantity (sum of BTC holdings) for wallet/exchange rows.
   * Used by the Positions column — not a free accent metric.
   */
  btcQuantity: number;
  /** Open BLAKE2b quantity (BTCB2). Never folded into `btcQuantity`. */
  xbtQuantity?: number;
  /** Home-currency value (sum of holdings.marketValue). */
  totalValue: number;
  /**
   * Open quantity of the cash holding in `nativeCurrency`, in that currency.
   * Null when the account holds no cash in its own currency.
   */
  nativeCashBalance?: number | null;
  /** Portfolio-base open cost (Einstand) from holdings — for live vs cost on BTC hub. */
  costBasisBase: number;
  transactionCount: number;
  /** Actuals (bank CSV / Open Banking) on this cash account. */
  actualsCount?: number;
  /** Signed Istwert net (income − expense) on this account. */
  actualsNet?: number;
  statementCount?: number;
  /** Strategy sleeves. Absent means none were counted. */
  statementSleeveCount?: number;
  hasBankLink?: boolean;
  hasWatchOnly?: boolean;
  /** Live eToro book link on this depot. */
  hasEtoroConnect?: boolean;
  /** Live WealthAPI broker-rail on this depot. */
  hasWealthapiConnect?: boolean;
  /** Live IBKR Flex connect on this depot. */
  hasIbkrConnect?: boolean;
  /** Live bank/broker book links (not BTC watch). */
  liveBookSources?: AccountLiveBookSources;
  yourValue?: number | null;
  yourValueBase?: number | null;
  valueAsOf?: string | null;
  /**
   * Canonical EUR `opening_balance` date on this cash account.
   * Import fleet-cash uses it. Null when none is stored.
   */
  cashOpeningAsOf?: string | null;
  /** Timestamp of the latest canonical EUR cash-opening write on this account. */
  cashOpeningUpdatedAt?: string | null;
  purchaseAmount?: number | null;
  purchaseDate?: string | null;
  includeInTotal?: boolean;
  /** Null means guess from type and name. */
  savingsAccount?: boolean | null;
  /** End-value depot. Absent means a trade depot. */
  statementBook?: boolean;
  linkedLoanAccountId?: string | null;
  illiquidMeta?: IlliquidPhysicalMeta;
  remainingPrincipal?: number | null;
  remainingPrincipalBase?: number | null;
  /**
   * Latest loan statement closing already converted to portfolio base.
   * The Konten table prefers this over the native statement map.
   */
  loanClosingBase?: number | null;
  remainingPrincipalAsOf?: string | null;
  /** Darlehensbetrag (loan's original principal), native currency. Loans only. */
  originalPrincipal?: number | null;
  /** Darlehensbetrag in portfolio base. Null when unset or no FX rate. */
  originalPrincipalBase?: number | null;
  /**
   * Loan Wert. `false` is an em dash (unknown Restschuld).
   * Absent means this row is not a loan, or the number in `totalValue` is known.
   */
  loanBalanceKnown?: boolean;
  /**
   * Bank account with bookings but no balance. `totalValue` is 0 then and
   * stands for "unknown": screens say so, totals name the account.
   */
  balanceMissing?: MissingCashBalance | null;
  /** Manual EUR cash with a known balance: the day that balance holds for. */
  balanceAsOf?: string | null;
  /**
   * Native balance exists, but no portfolio-base rate was found.
   * The list shows the missing-rate label instead of a bare em dash.
   */
  loanFxMissing?: boolean;
  aisRemoteKind?: string | null;
  /** Live Open Banking remotes on this row — tooltip when 2+. */
  aisRemoteCount?: number;
  aisRemoteLabels?: string[];
  netFlowEur: number;
  cashValue: number;
  btcValue: number;
  /** BLAKE2b XBT. Absent on fixtures that predate the sleeve. */
  xbtValue?: number;
  equitiesValue: number;
  /** Loans given. Absent on every other account type. */
  receivable?: ReceivableAccountView | null;
  receivableFxMissing?: boolean;
};

export type AccountFormValues = {
  name: string;
  accountType: AccountType;
  /** Create-list Portemonnaie. Still stored as `bank_cash`. */
  asPortemonnaie?: boolean;
  nativeCurrency: string;
  ownerLabel: string;
  attribution: AccountAttribution;
  color: string;
  /** Raw IBAN input (spaces ok); normalized on save. */
  iban: string;
  institutionName: string;
  externalRef: string;
  network: string;
  notes: string;
  yourValue: string;
  valueAsOf: string;
  purchaseAmount: string;
  purchaseDate: string;
  includeInTotal: boolean;
  /** Null until the captain moves the Sparkonto switch. */
  savingsAccount: boolean | null;
  /** Depot valued by a closing figure on a date. */
  statementBook: boolean;
  linkedLoanAccountId: string;
  remainingPrincipal: string;
  remainingPrincipalAsOf: string;
  /** Darlehensbetrag — loans only, optional. */
  originalPrincipal: string;
  livingSpaceM2: string;
  yearBuilt: string;
  mileageKm: string;
  /** Precious-metal notes. Empty string means unset. */
  metal: string;
  form: string;
  weightGrams: string;
  fineness: string;
  /** Empty on a building. `land` is still stored as home. */
  siteKind: "" | "land";
  landUse: string;
  landArea: string;
  landAreaUnit: "m2" | "ha";
  /** Empty on precious metal. `misc` is still stored as valuable. */
  itemKind: "" | "misc";
  miscKind: string;
};

/** BTC network options — value stored, labels from i18n. */
export const BTC_NETWORK_VALUES = ["bitcoin", "liquid", "other"] as const;
export type BtcNetworkValue = (typeof BTC_NETWORK_VALUES)[number];

export function normalizeExternalRef(
  raw: string | null | undefined,
): string | null {
  const cleaned = raw?.trim().replace(/\s+/g, " ") ?? "";
  if (!cleaned) return null;
  return cleaned.slice(0, 128);
}

export function normalizeAccountNetwork(
  raw: string | null | undefined,
): string | null {
  const cleaned = raw?.trim().toLowerCase() ?? "";
  if (!cleaned) return null;
  return cleaned.slice(0, 32);
}

export function normalizeAccountNotes(
  raw: string | null | undefined,
): string | null {
  const cleaned = raw?.trim() ?? "";
  if (!cleaned) return null;
  return cleaned.slice(0, 500);
}

/** @deprecated Prefer resolveAccountCurrencyOptions(accountType) — fiat-only for cash. */
export const ACCOUNT_CURRENCY_OPTIONS = FIAT_ACCOUNT_CURRENCIES;

/**
 * Product-owned accent per account **type** (not user-editable).
 * BTC uses the shared asset-class colour. Other types follow their pill hue.
 */
export const ACCOUNT_TYPE_ACCENT: Record<AccountType, string> = {
  bank_cash: "#059669", // emerald-600
  credit_card: "#0d9488", // teal-600
  bank_portfolio: "#4f46e5", // indigo-600
  btc_wallet: CAPTAIN_BTC_ORANGE,
  btc_exchange: CAPTAIN_BTC_ORANGE,
  loan: "#94a3b8", // slate-400
  membership: "#4f46e5", // indigo-600 — share, same family as depot
  other: "#94a3b8", // slate-400 — leftover until backfill
  home: "#78716c", // stone-500 — dedicated illiquid; icons/accents polish is PR 4
  property: "#78716c",
  vehicle: "#78716c",
  valuable: "#78716c",
  receivable: "#a8a29e",
};

/** @deprecated Prefer {@link accountTypeAccentColor} — free accents retired. */
export const DEFAULT_ACCOUNT_COLOR = ACCOUNT_TYPE_ACCENT.bank_portfolio;

/** Import fallback when a workbook name does not map — stay depot, not cash. */
export const DEFAULT_ACCOUNT_TYPE: AccountType = "bank_portfolio";

/** Add-manual-account form: cash box (Giro, savings, petty cash). */
export const DEFAULT_MANUAL_CREATE_ACCOUNT_TYPE: AccountType = "bank_cash";

export type AccountTypeChangeBlock =
  | "has_actuals"
  | "has_activity"
  | "connected"
  | "illiquid_valued";

export function accountLiveBookSourcesFromFlags(input: {
  hasBankLink?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
  liveBookSources?: AccountLiveBookSources;
}): AccountLiveBookSources {
  if (input.liveBookSources) {
    return {
      ais: input.liveBookSources.ais,
      etoro: input.liveBookSources.etoro,
      wealthapi: Boolean(input.liveBookSources.wealthapi),
      ibkr: Boolean(input.liveBookSources.ibkr),
    };
  }
  return {
    ais: Boolean(input.hasBankLink),
    etoro: Boolean(input.hasEtoroConnect),
    wealthapi: Boolean(input.hasWealthapiConnect),
    ibkr: Boolean(input.hasIbkrConnect),
  };
}

export function accountHasLiveBookSource(
  sources: AccountLiveBookSources,
): boolean {
  return sources.ais || sources.etoro || sources.wealthapi || sources.ibkr;
}

/**
 * AIS remotes still on the row that should warn on the hub.
 * Consent/row status only — a Holen `lastError` on a still-`linked` remote
 * is not hub-error (who is linked, not how).
 */
export function aisRemoteHubUnhealthy(
  aisStatus: string | null | undefined,
): boolean {
  return aisStatus === "error" || aisStatus === "expired";
}

/**
 * Hub badge from remaining live sources.
 * eToro / BTC watch win over an unhealthy AIS remote (who is linked, not how).
 * AIS-only error/expired → `error`. Nothing live → `manual`.
 */
export function accountConnectionStatusFromLiveLinks(input: {
  book: AccountLiveBookSources;
  watchOnly?: boolean;
  aisStatus?: string | null;
}): "connected" | "error" | "manual" {
  if (
    input.book.etoro ||
    input.book.wealthapi ||
    input.book.ibkr ||
    input.watchOnly
  ) {
    return "connected";
  }
  if (input.book.ais) {
    return aisRemoteHubUnhealthy(input.aisStatus) ? "error" : "connected";
  }
  return "manual";
}

/** Live book link or BTC watch owns the mapped type — do not retarget Holen. */
export function accountLiveSourceOwnsType(input: {
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasWatchOnly?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
  liveBookSources?: AccountLiveBookSources;
}): boolean {
  const book = accountLiveBookSourcesFromFlags(input);
  if (accountHasLiveBookSource(book) || input.hasWatchOnly) return true;
  return (
    input.connectionStatus === "connected" || input.connectionStatus === "error"
  );
}

/**
 * "Remove IBAN" on a manual account: clears only `accounts.iban` and keeps
 * `ibanLast4`, which is a display label (the CAMT full-IBAN match never reads
 * it). A live link or BTC watch owns the row's identity (AIS writes the full
 * IBAN back), so those rows are refused. Idempotent: a row without a stored
 * full IBAN gets the same `iban: null` write.
 */
export function fullIbanRemovalPatch(
  input: Parameters<typeof accountLiveSourceOwnsType>[0],
): { ok: true; updates: { iban: null } } | { ok: false } {
  if (accountLiveSourceOwnsType(input)) return { ok: false };
  return { ok: true, updates: { iban: null } };
}

/** Edit form shows "Remove IBAN": manual account with a stored full IBAN. */
export function accountOffersFullIbanRemoval(
  account: Parameters<typeof accountLiveSourceOwnsType>[0] & {
    hasStoredFullIban?: boolean;
  },
): boolean {
  return account.hasStoredFullIban === true && fullIbanRemovalPatch(account).ok;
}

/**
 * A live link locks every type (cash, depot, loan, BTC).
 * Cash/loan with Istwerte stay on that ledger (loan may promote to cash).
 * Any type with Fleet holdings or logbook activity stays put
 * (loan may still promote to cash — same Istwerte family).
 */
export function accountTypeChangeAllowed(input: {
  from: string;
  to: string;
  actualsCount?: number;
  transactionCount?: number;
  positionCount?: number;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasWatchOnly?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
  liveBookSources?: AccountLiveBookSources;
  /** Set when `your_value` is not null (including 0). */
  yourValueSet?: boolean;
  hasLinkedLoan?: boolean;
}): { ok: true } | { ok: false; reason: AccountTypeChangeBlock } {
  if (input.from === input.to) return { ok: true };
  if (accountLiveSourceOwnsType(input)) {
    return { ok: false, reason: "connected" };
  }
  if (
    isIlliquidAccountType(input.from) &&
    (input.yourValueSet || input.hasLinkedLoan) &&
    !isIlliquidAccountType(input.to)
  ) {
    return { ok: false, reason: "illiquid_valued" };
  }
  const promoteLoanToCash =
    (input.from === "loan" || input.from === "other") &&
    (input.to === "bank_cash" || input.to === "credit_card");
  if (promoteLoanToCash) return { ok: true };
  const actuals = Math.max(0, input.actualsCount ?? 0);
  if (actuals > 0 && accountTypeFeedsActuals(input.from)) {
    return { ok: false, reason: "has_actuals" };
  }
  const activity =
    Math.max(0, input.transactionCount ?? 0) +
    Math.max(0, input.positionCount ?? 0);
  if (activity > 0) {
    return { ok: false, reason: "has_activity" };
  }
  return { ok: true };
}

/** Why the type select should be read-only, or null when another type is still valid. */
export function accountTypeChangeLock(
  input: Omit<Parameters<typeof accountTypeChangeAllowed>[0], "to">,
): AccountTypeChangeBlock | null {
  let firstReason: AccountTypeChangeBlock | null = null;
  for (const to of ACCOUNT_TYPE_VALUES) {
    if (to === input.from) continue;
    const result = accountTypeChangeAllowed({ ...input, to });
    if (result.ok) return null;
    firstReason ??= result.reason;
  }
  return firstReason;
}

export type StatementBookMarkBlock = "has_activity" | "connected";

/**
 * Ending-value mark. The same value is always allowed.
 * Turning it on needs an empty manual depot.
 * Turning it off needs no trades, positions, or strategy sleeves.
 */
export function statementBookMarkAllowed(input: {
  next: boolean;
  current: boolean;
  transactionCount?: number;
  positionCount?: number;
  statementSleeveCount?: number;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasWatchOnly?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
  liveBookSources?: AccountLiveBookSources;
}): { ok: true } | { ok: false; reason: StatementBookMarkBlock } {
  if (input.next === input.current) return { ok: true };
  const activity =
    Math.max(0, input.transactionCount ?? 0) +
    Math.max(0, input.positionCount ?? 0) +
    Math.max(0, input.statementSleeveCount ?? 0);
  if (input.next) {
    if (accountLiveSourceOwnsType(input)) {
      return { ok: false, reason: "connected" };
    }
    if (activity > 0) return { ok: false, reason: "has_activity" };
    return { ok: true };
  }
  if (activity > 0) return { ok: false, reason: "has_activity" };
  return { ok: true };
}

/**
 * Form type select — only types this row may still become (always includes current).
 * Illiquid-only applies to create on Sachwerte and to editing an illiquid row.
 * A non-illiquid current (loan) never gets the four types, even if a
 * caller passes `illiquidOnly`. Leftover `other` stays selectable only on
 * a row that is already `other`.
 */
export function accountTypeValuesForSelect(
  input: Omit<Parameters<typeof accountTypeChangeAllowed>[0], "to"> | null,
  options?: { illiquidOnly?: boolean },
): readonly AccountType[] {
  const current = input?.from;
  const illiquidOnly =
    options?.illiquidOnly === true &&
    (current == null || isIlliquidAccountType(current));
  const pool = ACCOUNT_TYPE_VALUES.filter((type) => {
    if (type === "receivable") return false;
    if (type === "other" && current !== "other") return false;
    // Cards arrive via bank import; only an existing cash/card row may switch.
    if (
      type === "credit_card" &&
      current !== "bank_cash" &&
      current !== "credit_card"
    ) {
      return false;
    }
    if (!isIlliquidPickerAccountType(type) && isIlliquidAccountType(type)) {
      return false;
    }
    if (illiquidOnly) return isIlliquidAccountType(type);
    return !isIlliquidAccountType(type);
  });
  if (!input) return pool;
  return pool.filter((to) => accountTypeChangeAllowed({ ...input, to }).ok);
}

/** Value-only options — labels live in the `accounts` i18n namespace. */

export const ACCOUNT_TYPE_MESSAGE_KEYS: Record<AccountType, string> = {
  bank_cash: "types.bankCash",
  credit_card: "types.creditCard",
  bank_portfolio: "types.bankPortfolio",
  btc_wallet: "types.btcWallet",
  btc_exchange: "types.btcExchange",
  loan: "types.loan",
  membership: "types.membership",
  other: "types.other",
  home: "types.home",
  property: "types.property",
  vehicle: "types.vehicle",
  valuable: "types.valuable",
  receivable: "types.receivable",
};

/** Short list labels — not form / filter jargon (“Bank Cash”). */
export const ACCOUNT_TYPE_LIST_MESSAGE_KEYS: Record<AccountType, string> = {
  bank_cash: "typesList.bankCash",
  credit_card: "typesList.creditCard",
  bank_portfolio: "typesList.bankPortfolio",
  btc_wallet: "typesList.btcWallet",
  btc_exchange: "typesList.btcExchange",
  loan: "typesList.loan",
  membership: "typesList.membership",
  other: "typesList.other",
  home: "typesList.home",
  property: "typesList.property",
  vehicle: "typesList.vehicle",
  valuable: "typesList.valuable",
  receivable: "typesList.receivable",
};

/**
 * Bar is cash with no bank behind it. A link, an institution, or an IBAN
 * is a bank or broker shell (Giro), even when Open Banking is not connected.
 * So is a name like "DKB" or "Girokonto".
 */
export function isCashOnHandAccount(input: {
  name?: string | null;
  hasBankLink?: boolean;
  institutionName?: string | null;
  ibanLast4?: string | null;
}): boolean {
  if (input.hasBankLink) return false;
  if (input.institutionName?.trim()) return false;
  if (input.ibanLast4?.trim()) return false;
  return !isBankBookAccountName(input.name) && !accountKnownBank(input);
}

export type { AccountTypeMarkKind } from "@/lib/captain/accounts/account-type-mark-shared";
export {
  accountListIsPortemonnaie,
  accountTypeMarkKind,
  isCardAccount,
  isStatementBookDepot,
} from "@/lib/captain/accounts/account-type-mark-shared";

/** Under the type select — what this type is for (and not). */
export type AccountFormTypeHintKind =
  | "cash"
  | "depot"
  | "wallet"
  | "exchange"
  | "loan"
  | "membership"
  | "other"
  | "illiquid";

export function accountFormTypeHintKind(
  accountType: string | null | undefined,
): AccountFormTypeHintKind | null {
  switch (accountType) {
    case "bank_cash":
    case "credit_card":
      return "cash";
    case "bank_portfolio":
      return "depot";
    case "btc_wallet":
      return "wallet";
    case "btc_exchange":
      return "exchange";
    case "loan":
      return "loan";
    case "membership":
      return "membership";
    case "other":
      return "other";
    case "home":
    case "property":
    case "vehicle":
    case "valuable":
      return "illiquid";
    default:
      return null;
  }
}

/** Collapsed identity panel — never a mixed bank/depot line. */
export type AccountIdentityEmptyHintKind = "cash" | "depot" | "exchange";

export function accountIdentityEmptyHintKind(
  accountType: string | null | undefined,
): AccountIdentityEmptyHintKind | null {
  if (accountType === "bank_cash" || accountType === "credit_card") {
    return "cash";
  }
  if (accountType === "bank_portfolio") return "depot";
  if (accountType === "btc_exchange") return "exchange";
  return null;
}

const ACCOUNT_TYPE_ENGLISH_LABELS: Record<AccountType, string> = {
  bank_cash: "Bank Cash",
  credit_card: "Credit card",
  bank_portfolio: "Bank Portfolio",
  btc_wallet: "BTC Wallet",
  btc_exchange: "BTC Exchange",
  loan: "Loan",
  membership: "Membership",
  other: "Other",
  home: "Real estate",
  property: "Real estate",
  vehicle: "Vehicle",
  valuable: "Precious metal",
  receivable: "Receivable",
};

export function accountTypeMessageKey(type: string): string | undefined {
  const key = type as AccountType;
  return key in ACCOUNT_TYPE_MESSAGE_KEYS
    ? ACCOUNT_TYPE_MESSAGE_KEYS[key]
    : undefined;
}

export function accountTypeListMessageKey(type: string): string | undefined {
  const key = type as AccountType;
  return key in ACCOUNT_TYPE_LIST_MESSAGE_KEYS
    ? ACCOUNT_TYPE_LIST_MESSAGE_KEYS[key]
    : undefined;
}

/** Hex accent for filter dots / row markers — always derived from type. */
export function accountTypeAccentColor(
  type: string | null | undefined,
): string {
  const key = type as AccountType;
  if (key && key in ACCOUNT_TYPE_ACCENT) {
    return ACCOUNT_TYPE_ACCENT[key];
  }
  return ACCOUNT_TYPE_ACCENT.other;
}

/** Same asset-class tokens as the BTC badge (`--captain-btc`, `--captain-btc-text`). */
const BTC_ACCOUNT_TYPE_CLASS =
  "border-[color-mix(in_srgb,var(--captain-btc)_30%,transparent)] bg-[color-mix(in_srgb,var(--captain-btc)_8%,transparent)] text-[var(--captain-btc-text)]";

const ACCOUNT_TYPE_CLASS: Record<AccountType, string> = {
  bank_cash:
    "border-emerald-500/30 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300",
  credit_card:
    "border-teal-500/30 bg-teal-500/8 text-teal-700 dark:text-teal-300",
  bank_portfolio:
    "border-indigo-500/30 bg-indigo-500/8 text-indigo-700 dark:text-indigo-300",
  btc_wallet: BTC_ACCOUNT_TYPE_CLASS,
  btc_exchange: BTC_ACCOUNT_TYPE_CLASS,
  loan: "border-border/60 bg-muted/20 text-muted-foreground",
  membership:
    "border-indigo-500/30 bg-indigo-500/8 text-indigo-700 dark:text-indigo-300",
  other: "border-border/60 bg-muted/20 text-muted-foreground",
  home: "border-stone-500/30 bg-stone-500/8 text-stone-700 dark:text-stone-300",
  property:
    "border-stone-500/30 bg-stone-500/8 text-stone-700 dark:text-stone-300",
  vehicle:
    "border-stone-500/30 bg-stone-500/8 text-stone-700 dark:text-stone-300",
  valuable:
    "border-stone-500/30 bg-stone-500/8 text-stone-700 dark:text-stone-300",
  receivable:
    "border-stone-400/40 bg-stone-400/10 text-stone-700 dark:text-stone-300",
};

export function accountTypeLabel(
  type: string,
  translate?: (key: string) => string,
) {
  const messageKey = accountTypeMessageKey(type);
  if (translate && messageKey) return translate(messageKey);
  const key = type as AccountType;
  if (key in ACCOUNT_TYPE_ENGLISH_LABELS) {
    return ACCOUNT_TYPE_ENGLISH_LABELS[key];
  }
  return type.replace(/_/g, " ");
}

export function accountTypeBadge(
  type: string,
  labelFor?: (type: string) => string,
) {
  const key = type as AccountType;
  return {
    label: labelFor ? labelFor(type) : accountTypeLabel(type),
    className: ACCOUNT_TYPE_CLASS[key] ?? ACCOUNT_TYPE_CLASS.other,
  };
}

/** DB connection_status values on accounts. */
export type AccountConnectionStatus =
  | "manual"
  | "connected"
  | "error"
  | "disconnected";

/**
 * Accounts list / sort / PDF events column.
 * Types that host Istwerte use actuals. Depot and BTC stay logbook.
 */
export function accountListEventsCount(row: {
  accountType: string;
  transactionCount: number;
  actualsCount?: number;
}): number {
  if (accountTypeFeedsActuals(row.accountType)) {
    return Math.max(0, row.actualsCount ?? 0);
  }
  return Math.max(0, row.transactionCount);
}

/**
 * Accounts list / hub value.
 * A loan is the signed Restschuld (`loanListBalance`), never Istwerte net.
 * Fleet holdings (cash snapshot, positions) win when present.
 * Connected AIS cash keeps the snapshot even when it is 0
 * (never invent Wert from 90-day Istwerte).
 * Manual cash with Istwerte and no holding uses signed actuals net
 * so a first income on an empty box is not shown as 0 next to 1 event.
 */
export function accountListDisplayValue(input: {
  accountType: string;
  holdingsValue: number;
  positionCount: number;
  actualsNet: number;
  actualsCount: number;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  remoteKind?: string | null;
  remainingPrincipal?: number | string | null;
  statementClosingBalance?: number | string | null;
  /** Illiquid your-value; ignored for cash/depot/BTC/loan. */
  yourValue?: number | string | null;
}): number {
  if (isIlliquidAccountType(input.accountType)) {
    return illiquidListDisplayValue({ yourValue: input.yourValue }) ?? 0;
  }
  const loan = loanListBalance({
    accountType: input.accountType,
    remoteKind: input.remoteKind,
    hasBankLink: input.hasBankLink,
    statementClosingBalance: input.statementClosingBalance,
    holdingsValue: input.holdingsValue,
    positionCount: input.positionCount,
    remainingPrincipal: input.remainingPrincipal,
  });
  if (loan) return loan.known ? loan.value : 0;
  const holdingsValue = Number.isFinite(input.holdingsValue)
    ? input.holdingsValue
    : 0;
  const hasHolding = input.positionCount > 0 || holdingsValue !== 0;
  if (hasHolding) return holdingsValue;
  if (
    accountHubAisOwnsCash({
      accountType: input.accountType,
      connectionStatus: input.connectionStatus,
      hasBankLink: input.hasBankLink,
    })
  ) {
    return holdingsValue;
  }
  if (input.actualsCount <= 0 || !accountTypeFeedsActuals(input.accountType)) {
    return holdingsValue;
  }
  return Number.isFinite(input.actualsNet) ? input.actualsNet : 0;
}

export function isAccountConnectionStatus(
  raw: string | null | undefined,
): raw is AccountConnectionStatus {
  return (
    raw === "manual" ||
    raw === "connected" ||
    raw === "error" ||
    raw === "disconnected"
  );
}

/** Surface only non-manual statuses so the hub stays calm for ordinary accounts. */
export function accountConnectionBadge(status: string | null | undefined): {
  kind: "connected" | "error" | "disconnected";
  /** Maps to {@link CaptainStatusTone} for CaptainStatusPill. */
  tone: "ok" | "warn" | "idle" | "muted";
} | null {
  // Connected: ok tone (emerald link icon in compact UI); pills keep a short label.
  if (status === "connected") {
    return { kind: "connected", tone: "ok" };
  }
  if (status === "error") {
    return { kind: "error", tone: "warn" };
  }
  if (status === "disconnected") {
    return { kind: "disconnected", tone: "idle" };
  }
  return null;
}

function uniqueAisRemoteLabels(labels: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of labels) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Tooltip / aria when one Westara row hosts 2+ Open Banking remotes. */
export function formatAisLinkedRemoteAria(input: {
  remoteCount: number;
  labels?: readonly string[] | null;
  fallback: string;
  countLabel: (count: number) => string;
}): string {
  if (input.remoteCount < 2) return input.fallback;
  const names = uniqueAisRemoteLabels(input.labels ?? []);
  const count = input.countLabel(input.remoteCount);
  return names.length > 0 ? `${count} · ${names.join(" · ")}` : count;
}

/** Prefix for internal Day-0 atomic first-balance idempotency keys stored in external_account_id. */
export const FIRST_BALANCE_IDEMPOTENCY_REF_PREFIX = "first-balance:";

/** True when `externalRef` is an internal idempotency marker rather than a user-facing account number. */
export function isInternalAccountExternalRef(
  externalRef: string | null | undefined,
): boolean {
  return Boolean(
    externalRef?.trim().startsWith(FIRST_BALANCE_IDEMPOTENCY_REF_PREFIX),
  );
}

/**
 * Konto-column connection copy: bank Open Banking vs BTC watch/chain.
 * BTC wallets (and exchanges) must never say “Bank-Link”.
 */
export function accountConnectionUsesBtcWatchCopy(
  accountType: string | null | undefined,
): boolean {
  return isBtcAccountType(accountType ?? undefined);
}

export {
  ACCOUNT_TYPE_OPTIONS,
  ACCOUNT_TYPE_VALUES,
  mapAccountType,
  normalizeAccountColor,
  slugifyAccountName,
} from "@/lib/captain/accounts/account-type-mapping-shared";
