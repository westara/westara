/**
 * Stable selectors and copy contracts shared by Playwright and Vitest.
 * When logbook sheet UX changes, update here once — tests follow.
 */

import { logbookFormTitleForAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";

export const LOGBOOK_E2E = {
  tradeSheet: "logbook-trade-sheet",
  symbolInput: "logbook-symbol-input",
  wknInput: "logbook-wkn-input",
  isinInput: "logbook-isin-input",
  knownInstrumentStrip: "logbook-known-instrument-strip",
  missingInstrumentStrip: "logbook-missing-instrument-strip",
} as const;

export const ACCOUNT_E2E = {
  formSheet: "account-form-sheet",
  nameInput: "account-name-input",
} as const;

/** Create-mode sheet titles for portfolio / cash / share / BTC accounts. */
export const LOGBOOK_CREATE_TITLE_PATTERN =
  /^Log a trade$|^Record cash movement$|^Record a share$|^Record Bitcoin BTC balance$|^Record Bitcoin XBT balance$|^Log BTC transaction$|^Set BTC opening balance$/;

export function logbookCreateTitleForAccountType(
  accountType: string | undefined,
): string {
  return logbookFormTitleForAccountType(accountType, true);
}
