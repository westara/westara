/**
 * Bank booking identity — ISO 20022 / Berlin Group fields, bank-agnostic.
 *
 * Counterpart = who (Cdtr/Dbtr, counterpartName, Empfänger).
 * Purpose = why (RmtInf, remittance, Verwendungszweck).
 * Booking type = bank label (AddtlNtryInf, Buchungstext) — fallback only.
 *
 * Inbox title is counterpart, memo is purpose — same split as online banking.
 * Invert only when counterpart is a payment rail (acquirer), not the merchant.
 * Girocard often omits Cdtr: extract the merchant from the POS slip, never
 * promote Verwendungszweck or "Kartenzahlung" into Empfänger.
 */

import {
  cashWithdrawalBookingMemo,
  isCashWithdrawalBookingText,
  isPosDebitBookingText,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  deriveCardMerchant,
  extractCardMerchantFromRemittance,
  matchCardPaymentProcessor,
} from "@/lib/captain/budget/derive-card-merchant-shared";

export const BANK_BOOKING_PAYEE_MAX = 256;
export const BANK_BOOKING_MEMO_SEPARATOR = "\n";

export type BankBookingIdentity = {
  counterpart?: string | null;
  purpose?: string | null;
  bookingType?: string | null;
  /** ISO 20022 BkTxCd SubFmlyCd (e.g. POSD, CWDL, CWDR). */
  bankTxCode?: string | null;
  /**
   * German bank CSV only: a card-holder Name + "Umsatz vom" purpose takes the
   * shop as title. Open Banking and CAMT leave it off so their display (and
   * the AIS content hash built from it) stays on the holder (C387-2).
   */
  invertCardHolderSlip?: boolean;
};

export type BankBookingResolved = {
  /** Inbox / edit headline — who, unless a rail hid the merchant. */
  title: string;
  /** Second line — remittance, or the rail name when title came from purpose. */
  memo: string | null;
  /** Stored `budget_transactions.payee` — title + memo so search and rules keep both. */
  payee: string;
};

const FALLBACK_TITLE = "Bank transfer";

/** International + DE acquirers / wallets. Word-bounded so “VR Bank” stays a bank. */
const PAYMENT_RAIL_PATTERN = new RegExp(
  [
    String.raw`\bpaypal\b`,
    String.raw`\bstripe\b`,
    String.raw`\badyen\b`,
    String.raw`\bklarna\b`,
    String.raw`\bsumup\b`,
    String.raw`\bsquare\b`,
    String.raw`\bworldpay\b`,
    String.raw`\bbraintree\b`,
    String.raw`\bmollie\b`,
    String.raw`\bgopay\b`,
    String.raw`\bafterpay\b`,
    String.raw`\baffirm\b`,
    String.raw`\bshopify\s+payments?\b`,
    String.raw`\bcheckout\.com\b`,
    String.raw`\bwirecard\b`,
    String.raw`\bpayone\b`,
    String.raw`\bcomputop\b`,
    String.raw`\bworldline\b`,
    String.raw`\bingenico\b`,
    String.raw`\bglobal\s*payments?\b`,
    String.raw`\bfiserv\b`,
    String.raw`\bfirst\s*data\b`,
    String.raw`\belavon\b`,
    String.raw`\bvr[\s-]?payment\b`,
    String.raw`\bsg[\s-]?vr[\s-]?payment\b`,
    String.raw`\bgirocard\b`,
    String.raw`\bvisa\b`,
    String.raw`\bmastercard\b`,
    String.raw`\bamerican\s+express\b`,
    String.raw`\bamex(?:\s+payments?)?\b`,
  ].join("|"),
  "i",
);

/** Buchungstext that is a payment rail, not a merchant or purpose. */
const GENERIC_BOOKING_TYPE_PATTERN =
  /^(?:kartenzahlung(?:\s+girocard)?|basislastschrift|überweisungsgutschr\.?|ueberweisungsgutschr\.?|dauerauftrag|sepa(?:\s+lastschrift)?|lastschrift|gutschrift|zahlung|entgelt|gebühr|gebuehr)$/i;

const SAGT_DANKE = /sagt\s+danke\b/i;

/**
 * Cut before slip noise: currency+amount, card rails, SEPA refs, order ids,
 * refund tails, country+city, dates. A slash between two digits (`1/4`) is a
 * fraction, not a path. `Adler/Adler-Horn` stays whole because the cut sits
 * before the 8-character minimum.
 */
const HEADLINE_CUT = new RegExp(
  [
    String.raw`\s+(?:MREF|EREF|CRED|IBAN|BIC|PID|NXSID)\s*:?`,
    String.raw`\s+(?:EUR|USD|GBP|CHF)\s+[\d]`,
    String.raw`\s+Umsatz\b`,
    String.raw`\s+AUSLANDSUMS`,
    String.raw`\s+(?:Visa|Mastercard|Maestro)\b`,
    String.raw`\s*\(?\s*orderId\b`,
    String.raw`\s+Lastschrift\b`,
    String.raw`\s+SEPA\b`,
    String.raw`,\s*Retoure\b`,
    String.raw`\s+vom\s+\d{1,2}\.\d{2}\.\d{4}`,
    String.raw`\s+\d{1,2}\.\d{2}\.\d{4}`,
    String.raw`\s+(?:DE|AT|CH|NL|FR|IT|ES|US|GB|BE|LU|PL)\s+[A-ZÄÖÜ]`,
    String.raw`\s+(?:Beitragsnr\.?|Mitgliedsbeitrag|Quartalsbeitrag)\b`,
    String.raw`\s+Kartenumsatz\b`,
    String.raw`\s+POS\b`,
    String.raw`\.\s*\d{5,}`,
    String.raw`\s+\d{5,}`,
    String.raw`(?<!\d)\s*/\s*(?!\d)`,
  ].join("|"),
  "i",
);

const HEADLINE_MIN_SLASH = 8;
const HEADLINE_MIN_SCHEME = 2;
/** Slip tails safe to cut even before HEADLINE_MIN_SLASH (G387-1). */
const HEADLINE_SLIP_TAIL = new RegExp(
  [
    String.raw`\s+(?:EUR|USD|GBP|CHF)\s+[\d]`,
    String.raw`\s+Umsatz\b`,
    String.raw`\s+AUSLANDSUMS`,
  ].join("|"),
  "i",
);

export function cleanBankBookingField(
  raw: string | null | undefined,
): string | null {
  const cleaned = (raw ?? "").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** VR / card slip: shop and "Umsatz vom <date>" live in Verwendungszweck. */
const CARD_SLIP_UMSATZ_VOM =
  /umsatz\s+vom\s+(\d{1,2}\.\d{1,2}\.)(\d{4}|\d{2})\b/i;

export function purposeLooksLikeCardSlip(
  purpose: string | null | undefined,
): boolean {
  return CARD_SLIP_UMSATZ_VOM.test(purpose ?? "");
}

export function isPaymentRailName(name: string | null | undefined): boolean {
  const cleaned = cleanBankBookingField(name);
  if (!cleaned) return false;
  return PAYMENT_RAIL_PATTERN.test(cleaned);
}

export function isGenericBookingType(
  label: string | null | undefined,
): boolean {
  const cleaned = cleanBankBookingField(label);
  if (!cleaned) return false;
  return GENERIC_BOOKING_TYPE_PATTERN.test(cleaned);
}

/** POS slip / card-scheme remittance stuffed into a name field. */
export function isRemittanceLikeText(name: string | null | undefined): boolean {
  const cleaned = cleanBankBookingField(name);
  if (!cleaned) return false;
  if (SAGT_DANKE.test(cleaned)) return true;
  if (cleaned.includes("//")) return true;
  if (/\.\s*\d{5,}/.test(cleaned)) return true;
  if (/\s+\d{5,}/.test(cleaned)) return true;
  if (/\/(?:DE|AT|CH|NL|FR|IT|ES|US|GB|BE|LU|PL)\b/i.test(cleaned)) {
    return true;
  }
  // Street / house number after a slash — not Adler/Adler-Horn, not 1/4.
  if (/(?<!\d)\/(?!\d)[^\n]*\d/.test(cleaned)) return true;
  return false;
}

/** `SUMUP *REWE` / `PayPal *NETFLIX` — shop after the star. */
export function shopFromRailStarName(
  name: string | null | undefined,
): string | null {
  const cleaned = cleanBankBookingField(name);
  if (!cleaned) return null;
  const star = cleaned.indexOf("*");
  if (star < 0) return null;
  const shop = cleaned.slice(star + 1).trim();
  return shop.length >= 2 ? shop : null;
}

/**
 * Merchant headline from a POS remittance. Does not clip scan length —
 * `budgetInboxPayeeDisplay` does that.
 */
export function extractBookingHeadline(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return cleaned;

  const slogan = SAGT_DANKE.exec(cleaned);
  if (slogan && slogan.index !== undefined) {
    const end = slogan.index + slogan[0].length;
    if (end < cleaned.length) return cleaned.slice(0, end).trim();
  }

  const scheme = cleaned.search(/\/\//);
  if (scheme >= HEADLINE_MIN_SCHEME) {
    return cleaned.slice(0, scheme).trim();
  }

  const cut = cleaned.search(HEADLINE_CUT);
  if (cut >= HEADLINE_MIN_SLASH) return cleaned.slice(0, cut).trim();
  // G387-1: a postcode can match HEADLINE_CUT before index 8 ("LIDL 12345
  // BERLIN Umsatz vom …"), so the Umsatz cut never runs and invert sees
  // a slip-like headline. Still drop currency / Ausland / Umsatz tails.
  const slipCut = cleaned.search(HEADLINE_SLIP_TAIL);
  if (slipCut >= 0) {
    const shop = cleaned.slice(0, slipCut).trim();
    if (shop) return shop;
  }
  return cleaned;
}

export function remainderAfterHeadline(
  raw: string,
  headline: string,
): string | null {
  if (!headline) return cleanBankBookingField(raw);
  const idx = raw.toLowerCase().indexOf(headline.toLowerCase());
  if (idx < 0) return null;
  const rest = raw
    .slice(idx + headline.length)
    .replace(/^[\s.,;:|/-]+/, "")
    .trim();
  return rest || null;
}

function sameBookingText(left: string, right: string): boolean {
  return (
    left.replace(/\s+/g, " ").trim().toLowerCase() ===
    right.replace(/\s+/g, " ").trim().toLowerCase()
  );
}

function memoIfDistinct(
  title: string,
  candidate: string | null,
): string | null {
  if (!candidate) return null;
  if (sameBookingText(title, candidate)) return null;
  if (isGenericBookingType(candidate)) return null;
  return candidate;
}

export function composeBankBookingPayee(
  title: string,
  memo: string | null | undefined,
): string {
  const headline = cleanBankBookingField(title) ?? FALLBACK_TITLE;
  const note = cleanBankBookingField(memo);
  if (!note || sameBookingText(headline, note)) {
    return headline.slice(0, BANK_BOOKING_PAYEE_MAX);
  }
  const separator = BANK_BOOKING_MEMO_SEPARATOR;
  const titleBudget = Math.min(headline.length, BANK_BOOKING_PAYEE_MAX - 8);
  const clippedTitle = headline.slice(0, titleBudget);
  const rest = BANK_BOOKING_PAYEE_MAX - clippedTitle.length - separator.length;
  if (rest <= 0) return headline.slice(0, BANK_BOOKING_PAYEE_MAX);
  return `${clippedTitle}${separator}${note.slice(0, rest)}`;
}

export function parseBankBookingPayee(payee: string | null | undefined): {
  title: string;
  memo: string | null;
} {
  const raw = payee ?? "";
  const separator = raw.indexOf(BANK_BOOKING_MEMO_SEPARATOR);
  if (separator < 0) {
    const title = cleanBankBookingField(raw) ?? "";
    return { title, memo: null };
  }
  const title = cleanBankBookingField(raw.slice(0, separator)) ?? "";
  const memo = cleanBankBookingField(raw.slice(separator + 1));
  return { title, memo };
}

/**
 * Names of a stored file line that also keeps its purpose. A later import of
 * the same line compares its short text, so the name has to match alone.
 */
export function bankFileRowNames(row: {
  payee?: string | null;
  bankPayee?: string | null;
  importHash?: string | null;
}): string[] {
  if (!row.importHash?.trim().startsWith("bankcsv:")) return [];
  return [row.bankPayee, row.payee].flatMap((text) => {
    const { title, memo } = parseBankBookingPayee(text);
    return title && memo ? [title] : [];
  });
}

function resolvedBooking(
  title: string,
  memo: string | null,
): BankBookingResolved {
  return { title, memo, payee: composeBankBookingPayee(title, memo) };
}

/** Title from a remittance slip; leftover beats a generic Buchungstext. */
function resolveFromRemittance(
  remittance: string,
  preferredMemo: string | null,
): BankBookingResolved {
  const title = extractBookingHeadline(remittance) || remittance;
  const leftover = remainderAfterHeadline(remittance, title);
  const extra = memoIfDistinct(title, preferredMemo);
  return resolvedBooking(title, leftover ?? extra);
}

function attachAtmBookingType(
  resolved: BankBookingResolved,
  bookingType: string | null | undefined,
  bankTxCode: string | null | undefined,
): BankBookingResolved {
  if (isPosDebitBookingText(bankTxCode)) return resolved;
  const extra =
    cashWithdrawalBookingMemo(bookingType) ??
    cashWithdrawalBookingMemo(bankTxCode);
  if (!extra) return resolved;
  if (isCashWithdrawalBookingText(resolved.payee)) return resolved;
  const memo = [resolved.memo, extra].filter(Boolean).join("\n");
  return resolvedBooking(resolved.title, memo);
}

/**
 * Pick inbox title + memo from structured bank fields.
 * Does not clip slogans — `budgetInboxPayeeDisplay` handles scan length.
 * An ATM Buchungstext is kept when the purpose line never names the machine.
 */
export function resolveBankBookingDisplay(
  identity: BankBookingIdentity,
): BankBookingResolved {
  return attachAtmBookingType(
    resolveBankBookingFields(identity),
    identity.bookingType,
    identity.bankTxCode,
  );
}

/**
 * Processor Cdtr + POS remittance → shop title.
 * Keeps the acquirer in memo when the slip has no leftover city line.
 */
function resolveDerivedCardMerchant(
  counterpart: string,
  purpose: string | null,
): BankBookingResolved | null {
  const derived = deriveCardMerchant({
    counterpartyName: counterpart,
    remittance: purpose,
  });
  if (!derived) return null;
  if (!purpose) {
    return resolvedBooking(derived, counterpart);
  }
  const rawHead = extractCardMerchantFromRemittance(purpose);
  const leftover = rawHead
    ? remainderAfterHeadline(purpose, rawHead)
    : remainderAfterHeadline(purpose, derived);
  return resolvedBooking(derived, leftover ?? counterpart);
}

function resolveBankBookingFields(
  identity: BankBookingIdentity,
): BankBookingResolved {
  const counterpart = cleanBankBookingField(identity.counterpart);
  const purpose = cleanBankBookingField(identity.purpose);
  const bookingType = cleanBankBookingField(identity.bookingType);

  if (counterpart) {
    const cardShop = resolveDerivedCardMerchant(counterpart, purpose);
    if (cardShop) return cardShop;
  }

  if (
    counterpart &&
    (isPaymentRailName(counterpart) ||
      (isPosDebitBookingText(identity.bankTxCode) &&
        matchCardPaymentProcessor(counterpart)))
  ) {
    if (purpose) {
      return resolveFromRemittance(purpose, counterpart);
    }
    const shop = shopFromRailStarName(counterpart);
    if (shop) return resolvedBooking(shop, counterpart);
    return resolvedBooking(counterpart, null);
  }

  // VR card CSV: Name is the card holder; the shop is in Verwendungszweck
  // ahead of "Umsatz vom". Use that shop as the title (and thus inbox payee
  // and soft-identity text). A payment-rail / processor name already inverted
  // above. A genuine second identical charge is unchanged (C384-1). CSV only:
  // AIS hashes its description without a provider id (C387-2).
  if (
    identity.invertCardHolderSlip &&
    counterpart &&
    purpose &&
    purposeLooksLikeCardSlip(purpose) &&
    !matchCardPaymentProcessor(counterpart)
  ) {
    const shopTitle = extractBookingHeadline(purpose);
    // Only invert when the purpose actually names a shop (not a bare
    // "Umsatz vom <date>" line that would replace a real counterpart).
    if (
      shopTitle &&
      shopTitle.length >= HEADLINE_MIN_SLASH &&
      !purposeLooksLikeCardSlip(shopTitle)
    ) {
      return resolveFromRemittance(purpose, counterpart);
    }
  }

  if (counterpart && !isRemittanceLikeText(counterpart)) {
    return resolvedBooking(counterpart, memoIfDistinct(counterpart, purpose));
  }

  if (counterpart && isRemittanceLikeText(counterpart)) {
    const slip = resolveFromRemittance(counterpart, null);
    // The name is only a short slip. A different Ustrd is the Bankvermerk.
    if (!purpose || sameBookingText(purpose, counterpart)) return slip;
    const purposeBody = purpose
      .toLowerCase()
      .startsWith(slip.title.toLowerCase())
      ? remainderAfterHeadline(purpose, slip.title)
      : purpose;
    const purposeMemo = memoIfDistinct(slip.title, purposeBody);
    if (!purposeMemo) return slip;
    const slipTail = slip.memo;
    if (
      slipTail &&
      !purposeMemo.toLowerCase().includes(slipTail.toLowerCase())
    ) {
      return resolvedBooking(
        slip.title,
        memoIfDistinct(slip.title, `${purposeMemo} ${slipTail}`),
      );
    }
    return resolvedBooking(slip.title, purposeMemo);
  }

  if (purpose) {
    return resolveFromRemittance(purpose, memoIfDistinct(purpose, bookingType));
  }

  if (bookingType) {
    if (isGenericBookingType(bookingType)) {
      return resolvedBooking(bookingType, null);
    }
    return resolveFromRemittance(bookingType, null);
  }

  return resolvedBooking(FALLBACK_TITLE, null);
}

/**
 * Re-split a stored payee (title + newline + memo) through the resolver.
 * Heals Girocard rows that parked the POS slip in Empfänger (`…\nKartenzahlung`).
 * Structured title+memo that the captain already saved is trusted as-is — do
 * not re-extract a bank headline or the edit panel looks like it never saved.
 * Exception: a processor Empfänger with a POS remittance still surfaces the shop
 * (display-only; stored rows are not rewritten).
 */
export function healBankBookingPayee(
  payee: string | null | undefined,
): BankBookingResolved {
  const stored = parseBankBookingPayee(payee);
  if (!stored.title) {
    return resolvedBooking(FALLBACK_TITLE, stored.memo);
  }
  const cardShop = resolveDerivedCardMerchant(stored.title, stored.memo);
  if (cardShop) return cardShop;
  if (stored.memo && !isGenericBookingType(stored.memo)) {
    return resolvedBooking(stored.title, stored.memo);
  }
  return resolveBankBookingDisplay({
    counterpart: stored.title,
    purpose: stored.memo,
  });
}

/**
 * Quiet “über DZ BANK AG” label when Empfänger is a derived card shop.
 * Manual renames (title is not a processor) keep their name with no hint.
 */
export function cardProcessorViaLabel(input: {
  payee: string | null | undefined;
  bankPayee?: string | null | undefined;
}): string | null {
  const bankTitle = parseBankBookingPayee(input.bankPayee).title;
  const stored = parseBankBookingPayee(input.payee);
  const displayTitle = healBankBookingPayee(input.payee).title;

  if (bankTitle) {
    const processor = matchCardPaymentProcessor(bankTitle);
    if (processor && displayTitle.toLowerCase() !== bankTitle.toLowerCase()) {
      return processor;
    }
  }

  const fromStored = matchCardPaymentProcessor(stored.title);
  if (fromStored && displayTitle.toLowerCase() !== stored.title.toLowerCase()) {
    return fromStored;
  }
  return null;
}

/** Inbox / toast / Grok headline — Empfänger without POS remittance. */
export function bankBookingHeadline(payee: string | null | undefined): string {
  return healBankBookingPayee(payee).title;
}

/**
 * Example line on a rule suggestion. Cash slips keep the purpose after the
 * bank name, so two ATM rows are not shown as the same bank twice.
 */
export function budgetSuggestExampleLabel(
  payee: string | null | undefined,
  options?: { cashWithdrawal?: boolean },
): string {
  const healed = healBankBookingPayee(payee);
  const title = healed.title.replace(/\s+/g, " ").trim();
  const memo = healed.memo?.replace(/\s+/g, " ").trim() ?? "";
  if (!options?.cashWithdrawal) return title || memo;
  let text = memo || title;
  if (title && text.toLowerCase().startsWith(title.toLowerCase())) {
    const rest = text
      .slice(title.length)
      .replace(/^[\s.,;:/|-]+/, "")
      .trim();
    if (rest) text = rest;
  }
  return text || title;
}

export function budgetSuggestExampleLabels(
  payees: readonly string[],
  options?: { cashWithdrawal?: boolean },
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const payee of payees) {
    const label = budgetSuggestExampleLabel(payee, options);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= 2) break;
  }
  return out;
}

/**
 * Categorize / Autopilot haystack — counterpart plus remittance.
 * AIS Holen must not send the title alone or Wertpapierabrechnung is dropped.
 */
export function bankBookingCategorizeText(
  payee: string | null | undefined,
): string {
  const healed = healBankBookingPayee(payee);
  if (!healed.memo) return healed.title;
  return `${healed.title} ${healed.memo}`.replace(/\s+/g, " ").trim();
}

/**
 * Legacy content-hash key so re-import does not duplicate.
 * CAMT historically hashed remittance first; German CSV hashed counterpart first.
 */
export function bankBookingHashDescription(
  identity: BankBookingIdentity,
  prefer: "purpose" | "counterpart",
): string {
  const counterpart = cleanBankBookingField(identity.counterpart);
  const purpose = cleanBankBookingField(identity.purpose);
  const bookingType = cleanBankBookingField(identity.bookingType);
  if (prefer === "purpose") {
    return (purpose ?? bookingType ?? counterpart ?? FALLBACK_TITLE).slice(
      0,
      BANK_BOOKING_PAYEE_MAX,
    );
  }
  return (counterpart ?? bookingType ?? purpose ?? FALLBACK_TITLE).slice(
    0,
    BANK_BOOKING_PAYEE_MAX,
  );
}
