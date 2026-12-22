/** Robinhood CSV identity. Same depot only — never merge two accounts on ticker. */

export type RobinhoodSkipReason = "empty" | "unknown" | "unmapped";

export type RobinhoodSkipCounts = Record<RobinhoodSkipReason, number>;

export type RobinhoodBook = "us" | "crypto" | "eu";

export function emptyRobinhoodSkipCounts(): RobinhoodSkipCounts {
  return { empty: 0, unknown: 0, unmapped: 0 };
}

export const ROBINHOOD_EXTERNAL_REF_PREFIX = "robinhood:";

export function isRobinhoodImportExternalRef(
  value: string | null | undefined,
): boolean {
  const raw = value?.trim() ?? "";
  return raw.startsWith(ROBINHOOD_EXTERNAL_REF_PREFIX);
}

/**
 * Stable row id. Occurrence disambiguates two identical fills in one file.
 * Re-import of the same rows in the same order keeps the same refs.
 */
function robinhoodAccountToken(account: string): string {
  const token = account
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return token || "robinhood";
}

export function robinhoodImportIdentity(input: {
  book: RobinhoodBook;
  /** Workbook account, so IRA and brokerage never share one ref. */
  account: string;
  date: string;
  code: string;
  symbol: string;
  qty: string;
  amountMinor: string;
  occurrence: number;
}): string {
  const base = [
    "robinhood",
    input.book,
    robinhoodAccountToken(input.account),
    input.date,
    input.code.trim().toLowerCase() || "row",
    input.symbol.trim().toUpperCase() || "CASH",
    input.qty,
    input.amountMinor,
  ].join(":");
  return input.occurrence > 1 ? `${base}#${input.occurrence}` : base;
}

export function totalRobinhoodSkipped(skipped: RobinhoodSkipCounts): number {
  return skipped.empty + skipped.unknown + skipped.unmapped;
}
