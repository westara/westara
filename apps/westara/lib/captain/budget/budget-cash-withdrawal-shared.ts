/**
 * ATM cash withdrawals — the machine wording, not the bank name.
 *
 * Girocard alone is a shop payment. `GA` is Geldautomat. Volksbank writes
 * `girocard GA` in the purpose; Sparkasse, ING, Deutsche Bank and
 * Commerzbank usually put `GA`, `Geldautomat`, `Bargeldauszahlung` or
 * `Barauszahlung` in Buchungstext, or ISO 20022 `CWDL`/`CWDR` in BkTxCd.
 * Bare `Kartenverfügung` is NOT an ATM marker (VR Bank sets it on ordinary
 * POS shop debits `PMNT/CCRD/POSD`). Matching is the detector, because a
 * short token such as `atm` must not hit as a plain substring.
 */

import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

/** Beats own-account transfer rules (priority 200). */
export const BUDGET_RULE_CASH_WITHDRAWAL_PRIORITY = 220;

/** Logbook external_ref prefix. One Giro booking, one tin deposit. */
export const CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX = "atm:";

/** Spending default when the captain has not chosen a tin. */
export const CASH_WITHDRAWAL_SPENDING_CATEGORY = "Miscellaneous";

/**
 * Canonical rule needles, longest-first. Stored `payee_contains` values.
 * `sb-automat` keeps the hyphen so it stays one needle after whitespace fold.
 */
export const CASH_WITHDRAWAL_NEEDLES = [
  "girocard ga",
  "cash withdrawal",
  "cash advance",
  "bargeldauszahlung",
  "bargeldabhebung",
  "bargeldbehebung",
  "bargeldausz",
  "bargeldbezug",
  "barauszahlung",
  "sb-auszahlung",
  "geldautomat",
  "sb-automat",
  "bankomat",
  "bancomat",
  "ga nr",
  "ga",
  "atm",
] as const;

export type CashWithdrawalNeedle = (typeof CASH_WITHDRAWAL_NEEDLES)[number];

const NEEDLE_SET = new Set<string>(CASH_WITHDRAWAL_NEEDLES);

type NeedlePattern = {
  needle: CashWithdrawalNeedle;
  pattern: RegExp;
};

/** Haystack already folds hyphens to spaces, so `sb-automat` is `sb automat`. */
const NEEDLE_PATTERNS: readonly NeedlePattern[] = [
  { needle: "girocard ga", pattern: /\bgirocard\s+ga\b/ },
  { needle: "cash withdrawal", pattern: /\bcash\s+withdrawal\b/ },
  { needle: "cash advance", pattern: /\bcash\s+advance\b/ },
  { needle: "bargeldauszahlung", pattern: /\bbargeld\s*auszahlung\b/ },
  { needle: "bargeldabhebung", pattern: /\bbargeld\s*abhebung\b/ },
  { needle: "bargeldbehebung", pattern: /\bbargeld\s*behebung\b/ },
  { needle: "bargeldausz", pattern: /\bbargeldausz/ },
  { needle: "bargeldbezug", pattern: /\bbargeldbezug\b/ },
  { needle: "barauszahlung", pattern: /\bbar\s*auszahlung\b/ },
  { needle: "sb-auszahlung", pattern: /\bsb\s+auszahlung\b/ },
  { needle: "geldautomat", pattern: /\b(?:bar)?geld(?:ausgabe)?automat\b/ },
  { needle: "sb-automat", pattern: /\bsb\s+automat\b/ },
  { needle: "bankomat", pattern: /\bbankomat\b/ },
  { needle: "bancomat", pattern: /\bbancomat\b/ },
  { needle: "ga nr", pattern: /\bga\s+nr\s*\d/ },
  { needle: "ga", pattern: /\b(?:ec\s+)?ga\s*\d{4,}/ },
  { needle: "atm", pattern: /\batm\b/ },
  { needle: "cash withdrawal", pattern: /\bcwd[lr]\b/ },
];

/** ISO 20022 Point-of-Sale Debit (PMNT/CCRD/POSD) — shop payment, never ATM. */
const POS_DEBIT_PATTERN = /\bposd\b/;

/** ISO 20022 Cash Withdrawal / Reversal (PMNT/CCRD/CWDL, CWDR). */
const CWDL_CWDR_PATTERN = /\bcwd[lr]\b/;

/** Whole Buchungstext that is only the two-letter ATM mark. */
const BARE_GA_LABEL = /^(?:ga|ec ga|karte ga)$/;

/** Short label when a long booking line only mentions the machine. */
const CANONICAL_ATM_MEMO: Record<CashWithdrawalNeedle, string> = {
  "girocard ga": "girocard GA",
  "cash withdrawal": "Cash withdrawal",
  "cash advance": "Cash advance",
  bargeldauszahlung: "Bargeldauszahlung",
  bargeldabhebung: "Bargeldabhebung",
  bargeldbehebung: "Bargeldbehebung",
  bargeldausz: "Bargeldausz",
  bargeldbezug: "Bargeldbezug",
  barauszahlung: "Barauszahlung",
  "sb-auszahlung": "SB-Auszahlung",
  geldautomat: "Geldautomat",
  "sb-automat": "SB-Automat",
  bankomat: "Bankomat",
  bancomat: "Bancomat",
  "ga nr": "Geldautomat",
  ga: "Geldautomat",
  atm: "ATM",
};

/**
 * Memo to keep when the ATM word lives in Buchungstext.
 * A bare `GA` is stored as Geldautomat so a two-letter token is not a rule.
 * A short slip (terminal id, branch) is kept so the same needle still clusters.
 */
export function cashWithdrawalBookingMemo(
  bookingType: string | null | undefined,
): string | null {
  const trimmed = bookingType?.replace(/\s+/g, " ").trim() || "";
  const hay = cashWithdrawalMatchText(trimmed);
  if (!hay) return null;
  if (POS_DEBIT_PATTERN.test(hay)) return null;
  if (BARE_GA_LABEL.test(hay)) return "Geldautomat";
  const needle = cashWithdrawalClusterNeedle(trimmed);
  if (!needle) return null;
  if (needle === "cash withdrawal" && CWDL_CWDR_PATTERN.test(hay)) {
    return CANONICAL_ATM_MEMO[needle];
  }
  if (hay.length <= 120) return trimmed;
  return CANONICAL_ATM_MEMO[needle];
}

export type CashTinAccount = {
  id: string;
  accountType: string | null | undefined;
  isActive?: boolean;
  hasBankLink?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
  connectionStatus?: string | null;
  /** Empty means EUR. Any other code cannot receive an ATM deposit. */
  nativeCurrency?: string | null;
  /** When set, a Giro / savings / card title is not cash on hand. */
  name?: string | null;
};

/**
 * Bank book (Giro, Tagesgeld, card, depot), not cash on hand.
 * "Cash (Giro / on hand)" and "Portemonnaie" stay cash on hand.
 */
const CASH_ON_HAND_NAME =
  /\b(bargeld|petty|portemonnaie|portemonnee|porte[\s-]?monnaie|on hand)\b/i;
const BANK_BOOK_NAME =
  /\b(giro|girokonto|kontokorrent|checking|tagesgeld|sparkonto|festgeld|savings)\b|\bbauspar|kreditkarte|kartenkonto|\bdepot\b|verm[oö]gensverwaltung|\brevolut\b/i;

/** Cash on hand by its title. Such a box starts empty, not at a bank balance. */
export function isCashOnHandAccountName(
  name: string | null | undefined,
): boolean {
  return CASH_ON_HAND_NAME.test(name?.trim() ?? "");
}

export function isBankBookAccountName(
  name: string | null | undefined,
): boolean {
  const title = name?.trim() ?? "";
  if (!title) return false;
  if (CASH_ON_HAND_NAME.test(title)) return false;
  return BANK_BOOK_NAME.test(title);
}

/**
 * Open banking (a live AIS link, or a connected/error bank status).
 * That account's balance already comes from the bank, so it is not a
 * Portemonnaie. `error` stays excluded: the link failed, the book is still
 * the bank's.
 */
export function isOpenBankingCashAccount(account: {
  hasBankLink?: boolean;
  connectionStatus?: string | null;
}): boolean {
  if (account.hasBankLink) return true;
  const connection = account.connectionStatus?.trim();
  return connection === "connected" || connection === "error";
}

/**
 * The one EUR Portemonnaie: the captain flagged this cash account, it is not
 * a Giro/savings/card title, and it is not open banking.
 */
export function isDesignatedPortemonnaie(
  account: CashTinAccount & { isPortemonnaie?: boolean },
): boolean {
  if (account.isPortemonnaie !== true) return false;
  if (!account.id.trim()) return false;
  if (account.isActive === false) return false;
  if (account.accountType !== "bank_cash") return false;
  if (isOpenBankingCashAccount(account)) return false;
  if (isBankBookAccountName(account.name)) return false;
  const currency = account.nativeCurrency?.trim().toUpperCase();
  if (currency && currency !== "EUR") return false;
  return true;
}

export function cashWithdrawalMatchText(
  text: string | null | undefined,
): string {
  return foldEuropeanLetters(text ?? "")
    .replace(/[-_/]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * An ATM rule recognises bank text and files the booking as a transfer.
 * The tin is the destination. The rule itself is not deleted.
 */
export function isAtmRecognitionRule(rule: {
  payeeContains?: string | null;
  category?: string | null;
}): boolean {
  return (
    isCashWithdrawalRuleNeedle(rule.payeeContains) &&
    isBudgetAccountTransferCategory(rule.category ?? "")
  );
}

export type AtmRecognitionHint = {
  id: string;
  needle: string;
  /** Set when the booking title differs from the bank text. */
  displayPayee: string | null;
  /** Kontotransfer onto the Portemonnaie. False is a detected Ausgabe. */
  feedsTin: boolean;
};

/** Saved ATM needles, armed or not. One line per wording. */
export function atmRecognitionHints(
  rules: readonly {
    id?: string | null;
    payeeContains?: string | null;
    category?: string | null;
    displayPayee?: string | null;
  }[],
): AtmRecognitionHint[] {
  const byNeedle = new Map<string, AtmRecognitionHint>();
  for (const rule of rules) {
    if (!isCashWithdrawalRuleNeedle(rule.payeeContains)) continue;
    const id = rule.id?.trim() ?? "";
    const needle = rule.payeeContains?.trim() ?? "";
    if (!id || !needle) continue;
    const display = rule.displayPayee?.trim() ?? "";
    const same =
      display.length > 0 &&
      display.localeCompare(needle, undefined, { sensitivity: "accent" }) === 0;
    const hint: AtmRecognitionHint = {
      id,
      needle,
      displayPayee: display && !same ? display : null,
      feedsTin: isAtmRecognitionRule(rule),
    };
    const prev = byNeedle.get(needle);
    // An armed row wins. Otherwise keep a booking title over a bare needle.
    if (!prev || (hint.feedsTin && !prev.feedsTin)) {
      byNeedle.set(needle, hint);
      continue;
    }
    if (
      prev.feedsTin === hint.feedsTin &&
      !prev.displayPayee &&
      hint.displayPayee
    ) {
      byNeedle.set(needle, hint);
    }
  }
  return [...byNeedle.values()];
}

/**
 * Where a new ATM deposit goes.
 * An armed needle and a Portemonnaie land on that tin from the link day on.
 * Earlier dates create nothing. With no tin, a stored cash account is used.
 */
/**
 * Link day for this Giro. A link that already names the tin keeps its day.
 * A first link, or none yet, starts today.
 */
export function cashTinApplyFromForBank(input: {
  links: readonly {
    bankAccountId: string;
    walletAccountId: string;
    applyFrom: string;
  }[];
  bankAccountId: string;
  tinAccountId: string;
  today: string;
}): string {
  const bank = input.bankAccountId.trim();
  const tin = input.tinAccountId.trim();
  const today = input.today.slice(0, 10);
  const link = input.links.find(
    (row) => row.bankAccountId === bank && row.walletAccountId === tin,
  );
  const stored = link?.applyFrom.slice(0, 10) ?? "";
  return stored || today;
}

export function cashWithdrawalDepositAccount(input: {
  armed: boolean;
  bookingDate: string;
  tinAccountId?: string | null;
  /** YYYY-MM-DD. Dates before this are not deposited. */
  tinApplyFrom?: string | null;
  ruleDestinationId?: string | null;
}): string | null {
  if (!input.armed) return null;
  const date = input.bookingDate.slice(0, 10);
  const tin = input.tinAccountId?.trim() ?? "";
  const from = input.tinApplyFrom?.slice(0, 10) ?? "";
  if (tin && from) return date >= from ? tin : null;
  const legacy = input.ruleDestinationId?.trim() ?? "";
  return legacy || null;
}

export function isCashWithdrawalRuleNeedle(
  needle: string | null | undefined,
): needle is CashWithdrawalNeedle {
  const folded = foldEuropeanLetters(needle ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return NEEDLE_SET.has(folded);
}

/** True when the text or ISO 20022 BkTxCd marks a Point-of-Sale Debit (POSD). */
export function isPosDebitBookingText(
  text: string | null | undefined,
): boolean {
  const hay = cashWithdrawalMatchText(text);
  return hay ? POS_DEBIT_PATTERN.test(hay) : false;
}

/** Purpose token for clustering and rule match. Null when this is not an ATM slip. */
export function cashWithdrawalClusterNeedle(
  text: string | null | undefined,
): CashWithdrawalNeedle | null {
  const hay = cashWithdrawalMatchText(text);
  if (!hay) return null;
  if (POS_DEBIT_PATTERN.test(hay)) return null;
  for (const entry of NEEDLE_PATTERNS) {
    if (entry.pattern.test(hay)) return entry.needle;
  }
  return null;
}

export function isCashWithdrawalBookingText(
  text: string | null | undefined,
): boolean {
  return cashWithdrawalClusterNeedle(text) != null;
}

/** Inbox title or frozen bank text of an ATM slip that can keep a transfer rest. */
export function isCashWithdrawalSplitSource(
  payee: string | null | undefined,
  bankPayee?: string | null,
): boolean {
  if (isPosDebitBookingText(bankPayee) || isPosDebitBookingText(payee)) {
    return false;
  }
  return (
    isCashWithdrawalBookingText(bankPayee) || isCashWithdrawalBookingText(payee)
  );
}

export function cashWithdrawalLogbookExternalRef(
  budgetTransactionId: string,
): string {
  return `${CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX}${budgetTransactionId.trim()}`;
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The booking behind an `atm:` reference. Null for any other reference. */
export function withdrawalBookingId(
  externalRef: string | null | undefined,
): string | null {
  const ref = externalRef?.trim() ?? "";
  if (!ref.startsWith(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX)) return null;
  const id = ref.slice(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX.length);
  return UUID.test(id) ? id : null;
}

/**
 * Manual cash the captain keeps (Petty Cash). Not the Giro the slip is on,
 * and not a balance the bank or a broker already reports.
 */
export function isEligibleCashTinAccount(
  account: CashTinAccount,
  hostAccountIds: readonly string[] = [],
): boolean {
  if (!account.id.trim()) return false;
  if (account.isActive === false) return false;
  if (account.accountType !== "bank_cash") return false;
  if (hostAccountIds.some((id) => id === account.id)) return false;
  if (account.hasBankLink) return false;
  if (account.hasEtoroConnect) return false;
  if (account.hasWealthapiConnect) return false;
  if (account.hasIbkrConnect) return false;
  const connection = account.connectionStatus?.trim();
  if (connection === "connected" || connection === "error") return false;
  const currency = account.nativeCurrency?.trim().toUpperCase();
  if (currency && currency !== "EUR") return false;
  if (isBankBookAccountName(account.name)) return false;
  return true;
}

/**
 * D2 deposit side of the ATM rule: a Giro credit is a cash deposit only when
 * its text names one of these words. Whole words only (after the same fold
 * as withdrawals, so `Bargeld-Einzahlung` reads `bargeld einzahlung`).
 * Never auto-booked; a hit always becomes an Offen deposit with the picker.
 */
export const CASH_DEPOSIT_NEEDLES = [
  "bargeldeinzahlung",
  "bareinzahlung",
  "einzahlung",
  "cash deposit",
] as const;

export type CashDepositNeedle = (typeof CASH_DEPOSIT_NEEDLES)[number];

const DEPOSIT_PATTERNS: readonly {
  needle: CashDepositNeedle;
  pattern: RegExp;
}[] = [
  { needle: "bargeldeinzahlung", pattern: /\bbargeld\s?einzahlung\b/ },
  { needle: "bareinzahlung", pattern: /\bbar\s?einzahlung\b/ },
  { needle: "einzahlung", pattern: /\beinzahlung\b/ },
  { needle: "cash deposit", pattern: /\bcash\s+deposit\b/ },
];

/** Which deposit word a credit's text names, or null. Whole words only. */
export function cashDepositNeedle(
  text: string | null | undefined,
): CashDepositNeedle | null {
  const hay = cashWithdrawalMatchText(text);
  if (!hay) return null;
  for (const { needle, pattern } of DEPOSIT_PATTERNS) {
    if (pattern.test(hay)) return needle;
  }
  return null;
}

/**
 * D2 (a)–(c): a credit on the viewer's own Giro, on/after the rule cut-off,
 * whose text names a deposit word. Joint or partner Giros never qualify.
 */
export function isCashDepositCandidate(input: {
  flow: string;
  text: string | null | undefined;
  accountOwnerUserId: string | null;
  viewerUserId: string;
  date: string;
  cutOff: string | null;
}): boolean {
  if (input.flow !== "income") return false;
  if (!input.accountOwnerUserId) return false;
  if (input.accountOwnerUserId !== input.viewerUserId) return false;
  if (!input.cutOff || input.date < input.cutOff) return false;
  return cashDepositNeedle(input.text) !== null;
}
