/**
 * C-1 card follow-up: a card-account CSV line is keyed on its Buchungstag,
 * while the CAMT twin of the same purchase may sit on Valuta or on the card
 * slip day ("Umsatz vom"). A refless line whose text carries an
 * "Umsatz vom" date may take a cleared (hidden) text slot on a key from
 * that slip day up to the day before its booking day. Only hidden text
 * slots (text must match), never a text-blind visible slot. Preview and
 * persist share this helper. The UI bank CSV path clamps the row
 * description to its headline (holder); it carries the full parsed text on
 * `slotMatchText`. Of the duplicate checks only this window reads it.
 */

import { extractBookingHeadline } from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  type BudgetActualsSoftIdentitySlotTally,
  type BudgetActualsSoftSlotUse,
  budgetActualsIncomingSlotText,
  budgetActualsSlotTextMatches,
  budgetActualsTakeSoftSlotForLine,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";

/** Card slip to booking: settlement lag cap, in days. */
const CARD_SLIP_MAX_LAG_DAYS = 7;
const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** No leading \b: card exports glue it to the fee ("0,22Umsatz vom ..."). */
const CARD_SLIP_UMSATZ_VOM =
  /umsatz\s+vom\s+(\d{1,2}\.\d{1,2}\.)(\d{4}|\d{2})\b/i;

/** Slip day (ISO). A 2-digit year ("27.09.23") is 20YY; the lag cap still applies. */
function cardSlipDay(text: string | null | undefined): string | null {
  const hit = CARD_SLIP_UMSATZ_VOM.exec(text ?? "");
  if (!hit?.[1] || !hit[2]) return null;
  const year = hit[2].length === 2 ? `20${hit[2]}` : hit[2];
  return parseGermanDateInput(`${hit[1]}${year}`);
}

/** Card slip day ("Umsatz vom") of a booking text (ISO), or null. */
export function budgetActualsCardSlipDay(
  text: string | null | undefined,
): string | null {
  return cardSlipDay(text);
}

function isoDayMs(value: string): number | null {
  if (!ISO_DAY.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Days from the day before `booked` back to the line's "Umsatz vom" day,
 * nearest first (ISO). Empty without a slip date, or when the slip is not
 * 1..7 days before the booking day. Persist loads these days too.
 */
export function budgetActualsCardSlipWindowDates(
  booked: string,
  incomingText: string | null | undefined,
): string[] {
  const slip = cardSlipDay(incomingText);
  if (!slip) return [];
  const bookedMs = isoDayMs(booked);
  const slipMs = isoDayMs(slip);
  if (bookedMs == null || slipMs == null) return [];
  const lag = Math.round((bookedMs - slipMs) / DAY_MS);
  if (lag < 1 || lag > CARD_SLIP_MAX_LAG_DAYS) return [];
  const days: string[] = [];
  for (let back = 1; back <= lag; back++) {
    days.push(new Date(bookedMs - back * DAY_MS).toISOString().slice(0, 10));
  }
  return days;
}

/** Days persist loads for a line: its own day plus its card slip window. */
export function budgetActualsLineLookupDates(line: {
  date?: string | null;
  payee?: string | null;
  description?: string | null;
  bankPayee?: string | null;
  slotMatchText?: string | null;
}): string[] {
  if (!line.date) return [];
  const text = budgetActualsCardSlipLineText(
    budgetActualsIncomingSlotText(line),
    line.slotMatchText,
  );
  return [line.date, ...budgetActualsCardSlipWindowDates(line.date, text)];
}

/**
 * Card slip window text of a line: the full parsed booking text when the
 * client sent one (`slotMatchText`, UI path clamps `payee` to the holder),
 * else the incoming slot text. Own-key slot matching never uses it.
 */
export function budgetActualsCardSlipLineText(
  incomingText: string | null | undefined,
  slotMatchText: string | null | undefined,
): string {
  return slotMatchText?.trim() || (incomingText ?? "");
}

/** Soft keys (same account + signed amount) on the card slip window days. */
export function budgetActualsCardSlipAltIdents(
  ident: string,
  incomingText: string | null | undefined,
): string[] {
  const parts = ident.split("|");
  if (parts.length !== 3) return [];
  const [accountId, booked, signed] = parts;
  return budgetActualsCardSlipWindowDates(booked ?? "", incomingText).map(
    (day) => `${accountId}|${day}|${signed}`,
  );
}

/** Foreign-currency fee boilerplate after the shop ("EUR 17,23 1,00% ..."). */
const CARD_SLIP_FX_TAIL = /\s[A-Z]{3}\s+\d[\d.]*,\d{2}\b/;
const CARD_SLIP_UMSATZ_HEAD = /umsatz\s+vom\s/i;

/**
 * Window match text: the shop part of the card line only. A card CSV puts
 * the holder (Name) first, then shop + fee + "Umsatz vom". The same holder
 * or the same fee/slip boilerplate on another shop's cleared line must not
 * make them match. Empty when no shop text is left.
 */
function cutCardSlipShop(body: string): string {
  let end = body.length;
  for (const re of [CARD_SLIP_FX_TAIL, CARD_SLIP_UMSATZ_HEAD]) {
    const at = re.exec(body)?.index;
    if (at != null && at < end) end = at;
  }
  return body.slice(0, end).trim();
}

/**
 * Window / cover text of a card line. Two shapes reach here:
 * - shop first (#387 CSV path): "headline\nremainder", where the headline was
 *   cut from the purpose and the holder lives only in `hashDescription`.
 *   Rejoined, the purpose names line 1 as its own headline again. Use line 1
 *   plus the remainder up to the FX / "Umsatz vom" cut ("REWE SAGT DANKE" +
 *   "12345 KOELN"), never the remainder alone (C387-1).
 * - holder first (legacy clamp): "MUSTER MAX\nSHOP … Umsatz vom …". Drop the
 *   holder; use the shop part of line 2+, else line 1.
 */
function cardSlipMatch(text: string | null | undefined): {
  text: string;
  shopFirst: boolean;
} {
  const lines = (text ?? "").split("\n");
  const first = (lines[0] ?? "").trim();
  const rest = lines.slice(1).join(" ").trim();
  if (!first || !rest || CARD_SLIP_UMSATZ_HEAD.test(first)) {
    return { text: cutCardSlipShop(lines.join(" ")), shopFirst: false };
  }
  const joined = `${first} ${rest}`;
  if (extractBookingHeadline(joined) === first) {
    return { text: cutCardSlipShop(joined), shopFirst: true };
  }
  return {
    text: cutCardSlipShop(rest) || cutCardSlipShop(first) || first,
    shopFirst: false,
  };
}

function cardSlipMatchText(text: string | null | undefined): string {
  return cardSlipMatch(text).text;
}

type CardSlipCoverLine = {
  payee?: string | null;
  description?: string | null;
  bankPayee?: string | null;
  slotMatchText?: string | null;
};

/**
 * C384-1 (real VR CSV path): stored hash -> window match texts of the file
 * lines that claim that visible row by its own stored hash in this import.
 * A row stored by an earlier CSV import keeps only the holder headline, so
 * its claimer's full text (`slotMatchText`, else incoming text) is what lets
 * it cover its hidden CAMT twin. Preview and persist both call this with the
 * hash claims of the whole file, resolved before any line takes a slot, so
 * the result does not depend on file order. Unclaimed rows get nothing here.
 */
export function budgetActualsClaimedCoverTexts<T extends CardSlipCoverLine>(
  lines: readonly T[],
  claimedHashOf: (line: T) => string | null | undefined,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const line of lines) {
    const hash = claimedHashOf(line)?.trim();
    if (!hash) continue;
    const text = cardSlipMatchText(
      budgetActualsCardSlipLineText(
        budgetActualsIncomingSlotText(line),
        line.slotMatchText,
      ),
    );
    if (text) out.set(hash, [...(out.get(hash) ?? []), text]);
  }
  return out;
}

/**
 * Take one slot for a file line: the line's own key first (hidden text
 * slot, then visible), then a hidden text slot on its card slip window
 * (matched on the text without the holder line; a shop-first line also
 * retries its own key on that text). Returns null when new.
 */
export function budgetActualsTakeSoftSlotWithCardSlip(input: {
  ident: string;
  slots: ReadonlyMap<string, BudgetActualsSoftIdentitySlotTally>;
  incomingHash: string | null | undefined;
  incomingText: string | null | undefined;
  /** Full parsed booking text (window only); absent = `incomingText`. */
  slotMatchText?: string | null;
  use: BudgetActualsSoftSlotUse;
}): { openBanking: boolean; matchedIdent: string } | null {
  const { slots, slotMatchText, ...line } = input;
  const windowText = budgetActualsCardSlipLineText(
    input.incomingText,
    slotMatchText,
  );
  const alts = budgetActualsCardSlipAltIdents(input.ident, windowText);
  const { text: shopText, shopFirst } = cardSlipMatch(windowText);
  // G387-2: when a shop-first line has window days, do not let the first
  // take (booking-day, stored text) consume a hidden twin that belongs to
  // a same-amount charge whose slip is the booking day. Passing covered
  // as every hidden row leaves visible / AIS slots on the own key intact.
  const own = budgetActualsTakeSoftSlotForLine({
    ...line,
    tally: slots.get(input.ident),
    covered:
      shopFirst && alts.length > 0 ? Number.POSITIVE_INFINITY : undefined,
  });
  if (own) return { ...own, matchedIdent: input.ident };
  if (!shopText) return null;
  // No window days (slip on the booking day): a shop-first card line still
  // retries its own key on the full shop text (O387-2).
  const slip = cardSlipDay(windowText);
  const ownRetry = shopFirst && slip != null;
  if (alts.length === 0 && !ownRetry) return null;
  // C384-1: a visible keep (claimed by its own hash or not) with this shop
  // text on the booking day or any window day covers one hidden twin, so a
  // genuine second charge does not take the twin of the first. Keeps cover
  // the booking day's hidden rows first, then the window days, nearest first.
  const coverageKeys = [input.ident, ...alts];
  const matches = coverageKeys.map((key) =>
    budgetActualsSlotTextMatches(slots.get(key), shopText),
  );
  let keepsLeft = matches.reduce((sum, m) => sum + m.keeps, 0);
  const coveredByKey = new Map<string, number>();
  for (const [at, key] of coverageKeys.entries()) {
    const covered = Math.min(keepsLeft, matches[at]?.hidden ?? 0);
    keepsLeft -= covered;
    coveredByKey.set(key, covered);
  }
  // G387-2: prefer the slip day when it differs from the booking day, then
  // the booking day, then the other window days (nearest first).
  const slipIdent = slip
    ? alts.find((key) => key.split("|")[1] === slip)
    : undefined;
  const takeKeys = [
    ...(slipIdent ? [slipIdent] : []),
    input.ident,
    ...alts.filter((key) => key !== slipIdent),
  ];
  for (const key of takeKeys) {
    // Own key: taken above on the stored text. A shop-first line may retry it
    // with its full shop text (a short headline such as "REWE SAGT DANKE" is
    // not the CAMT "REWE SAGT DANKE 12345 KOELN", C387-1). A holder-first
    // line never does: the holder is not the shop.
    if (key === input.ident && !ownRetry) continue;
    const tally = slots.get(key);
    if (!tally?.hiddenTexts?.length) continue;
    const taken = budgetActualsTakeSoftSlotForLine({
      ...line,
      incomingText: shopText,
      ident: key,
      tally,
      hiddenOnly: true,
      covered: coveredByKey.get(key) ?? 0,
    });
    if (taken) return { ...taken, matchedIdent: key };
  }
  return null;
}
