/** Calm Actuals payee lines — headline vs leftover bank memo. */

import {
  extractBookingHeadline,
  healBankBookingPayee,
  isGenericBookingType,
  parseBankBookingPayee,
  remainderAfterHeadline,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import { repairHandEnteredPayee } from "@/lib/captain/budget/budget-booking-edit-shared";
import { cleanPayeeCore } from "@/lib/captain/budget/budget-rules-shared";
import {
  cleanPayeeDisplayName,
  isLegalFormOnly,
} from "@/lib/captain/budget/derive-card-merchant-shared";
import { formatDateDayShortMonth } from "@/lib/captain/core/formatters";

export type BudgetInboxPayeeDisplay = {
  title: string;
  memo: string | null;
};

/** Scan title — long enough to name the merchant, short enough to scan. */
const TITLE_MAX = 40;
const TITLE_MIN_BREAK = 18;

const REFUND_PREAMBLE = /^(RETURN\/REFUND|ERSTATTUNG|REFUND)\b\s*[,:]?\s*/i;

export type BudgetInboxPayeeDisplayOptions = {
  /** False = captain typed the name. Show it unchanged. */
  imported?: boolean;
  /** Full merchant title for insight copy (no scan-length clip). */
  insightTitle?: boolean;
  /** Captain or a Regel set this title. Show it unchanged. */
  userEdited?: boolean;
  /** Original bank text when a rename froze it. */
  bankPayee?: string | null;
};

/** True when the stored title is the captain's text, not a bank dump. */
export function payeeDisplayIsUserEdited(
  payee: string,
  options?: BudgetInboxPayeeDisplayOptions,
): boolean {
  if (options?.userEdited === true || options?.imported === false) return true;
  const bank = options?.bankPayee?.trim() ?? "";
  if (!bank) return false;
  const current = parseBankBookingPayee(payee).title.trim();
  const original = parseBankBookingPayee(bank).title.trim();
  return Boolean(current && original && current !== original);
}

function clipTitle(title: string): string {
  const trimmed = title.replace(/[\s.,;:|/-]+$/g, "").trim();
  if (trimmed.length <= TITLE_MAX) return trimmed;
  const slice = trimmed.slice(0, TITLE_MAX);
  const lastSpace = slice.lastIndexOf(" ");
  const shortened =
    lastSpace >= TITLE_MIN_BREAK ? slice.slice(0, lastSpace) : slice;
  const clipped = shortened.trim();
  return clipped.length < trimmed.length ? `${clipped}…` : clipped;
}

/**
 * Split a bank description into a scannable title (~20–40 letters) and
 * optional muted memo. Full original payee stays on the row for search / sheet.
 */
export function budgetInboxPayeeDisplay(
  payee: string | null | undefined,
  options?: BudgetInboxPayeeDisplayOptions,
): BudgetInboxPayeeDisplay {
  const raw = payee?.trim() ?? "";
  if (!raw) return { title: "", memo: null };
  const keepTyped = payeeDisplayIsUserEdited(raw, options);

  const titleFor = (value: string, clean = true) => {
    const named =
      clean && !keepTyped ? cleanPayeeDisplayName(value) || value : value;
    return options?.insightTitle
      ? named.replace(/[\s.,;:|/-]+$/g, "").trim()
      : clipTitle(named);
  };

  if (options?.imported === false) {
    const title = titleFor(repairHandEnteredPayee(raw));
    return { title, memo: null };
  }

  const structured = parseBankBookingPayee(raw);
  if (structured.memo && !isGenericBookingType(structured.memo)) {
    // Processor Empfänger + POS slip → show the shop (display-only heal).
    const healedStructured = healBankBookingPayee(raw);
    const title = titleFor(healedStructured.title);
    if (!title) return { title: raw, memo: null };
    return { title, memo: healedStructured.memo };
  }
  if (structured.memo) {
    const healed = healBankBookingPayee(raw);
    const title = titleFor(healed.title);
    if (!title) return { title: raw, memo: null };
    return { title, memo: healed.memo };
  }

  const refund = raw.match(REFUND_PREAMBLE);
  if (refund && refund[0].length < raw.length) {
    const rest = raw.slice(refund[0].length).trim();
    return {
      title: titleFor(refund[1] ?? "RETURN/REFUND", false),
      memo: rest || null,
    };
  }

  const core = cleanPayeeCore(raw) || raw;
  const title = titleFor(extractBookingHeadline(core) || raw);
  if (!title) return { title: raw, memo: null };
  if (title === raw) return { title, memo: null };
  // The title drops "GmbH". What it dropped is not a booking detail.
  const memo = remainderAfterHeadline(raw, title);
  return { title, memo: memo && isLegalFormOnly(memo) ? null : memo };
}

/** Booking day as `23.10.` (EN `23 Oct`) — month included in a single month and in the year. */
export function formatBudgetInboxDayMeta(
  isoDate: string,
  formatLocale: string,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return "";
  if (formatLocale.toLowerCase().startsWith("en")) {
    return formatDateDayShortMonth(match[0], formatLocale);
  }
  const day = String(Number(match[3]));
  return `${day}.${match[2]}.`;
}
