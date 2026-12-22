/**
 * Account statement period, book balances, and PDF payload.
 * Client-safe. Cash and leftover `other` are a booking ledger.
 * A loan lists bookings and the recorded Restschuld — instalments are not principal.
 */

import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import { roundStatementMoney } from "@/lib/captain/budget/budget-statement-integrity-shared";

/** Refuse a line list this long so a PDF cannot silently drop bookings. */
export const ACCOUNT_STATEMENT_MAX_LINES = 2500;

export const ACCOUNT_STATEMENT_PRESETS = [
  "thisMonth",
  "lastQuarter",
  "thisYear",
  "last12Months",
] as const;

export type AccountStatementPreset = (typeof ACCOUNT_STATEMENT_PRESETS)[number];

export type AccountStatementPresentation = "ledger" | "activity";

export type AccountStatementPeriodIssue = "invalid" | "order";

export type AccountStatementLineInput = {
  date: string;
  text: string;
  signedAmount: number;
};

export type AccountStatementMovement = {
  date: string;
  text: string;
  signedAmount: number;
  /** Running book balance. Null on a loan activity list. */
  balance: number | null;
};

export type AccountStatementImportedRow = {
  periodStart: string | null;
  periodEnd: string | null;
  closingBalance: number | null;
  currency: string;
};

export type AccountStatementBookInput = {
  presentation: AccountStatementPresentation;
  bookBefore: number;
  lines: readonly AccountStatementLineInput[];
  /** Native cash quantity when a cash holding exists. Never mixed into the sum. */
  snapshotBalance: number | null;
  /** Captain's today (`YYYY-MM-DD`). Snapshot compare only when the period ends here. */
  asOf: string;
  periodEnd: string;
  /** Closing figure from an imported file for this period, when one exists. */
  importedClosing: number | null;
};

export type AccountStatementBook = {
  opening: number;
  closing: number;
  inflow: number;
  outflow: number;
  net: number;
  rows: AccountStatementMovement[];
  snapshotDiffers: boolean;
  importedClosingDiffers: boolean;
};

export type AccountStatementDocument = {
  accountId: string;
  accountName: string;
  accountSlug: string;
  currency: string;
  institutionName: string | null;
  ibanMasked: string | null;
  captainName: string | null;
  periodStart: string;
  periodEnd: string;
  presentation: AccountStatementPresentation;
  opening: number;
  closing: number;
  inflow: number;
  outflow: number;
  net: number;
  rows: AccountStatementMovement[];
  snapshotDiffers: boolean;
  importedClosingDiffers: boolean;
  /** Recorded Restschuld, absolute. Loans only. */
  loanPrincipal: number | null;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function accountStatementPresentation(
  accountType: string | null | undefined,
): AccountStatementPresentation | null {
  if (!accountTypeFeedsActuals(accountType)) return null;
  if (accountType === "loan") return "activity";
  return "ledger";
}

export function isRealIsoDate(iso: string): boolean {
  const match = ISO_DATE.exec(iso);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const probed = new Date(Date.UTC(year, month - 1, day));
  return (
    probed.getUTCFullYear() === year &&
    probed.getUTCMonth() === month - 1 &&
    probed.getUTCDate() === day
  );
}

function isoParts(iso: string): { year: number; month: number; day: number } {
  const match = ISO_DATE.exec(iso);
  if (!match || !isRealIsoDate(iso)) {
    throw new Error("INVALID_DATE");
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function formatIso(year: number, month: number, day: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Shift a real ISO date by calendar months. Day clamps to the target month. */
export function shiftIsoMonths(iso: string, deltaMonths: number): string {
  const { year, month, day } = isoParts(iso);
  const index = month - 1 + deltaMonths;
  const nextYear = year + Math.floor(index / 12);
  const nextMonth = ((index % 12) + 12) % 12;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth + 1));
  return formatIso(nextYear, nextMonth + 1, nextDay);
}

export function accountStatementClampDate(iso: string, today: string): string {
  if (!isRealIsoDate(iso) || !isRealIsoDate(today)) return iso;
  return iso > today ? today : iso;
}

export function accountStatementPresetRange(
  preset: AccountStatementPreset,
  today: string,
): { start: string; end: string } {
  const { year, month } = isoParts(today);
  if (preset === "thisMonth") {
    return { start: formatIso(year, month, 1), end: today };
  }
  if (preset === "thisYear") {
    return { start: formatIso(year, 1, 1), end: today };
  }
  if (preset === "last12Months") {
    return { start: shiftIsoMonths(today, -12), end: today };
  }
  const quarter = Math.floor((month - 1) / 3);
  if (quarter === 0) {
    return {
      start: formatIso(year - 1, 10, 1),
      end: formatIso(year - 1, 12, 31),
    };
  }
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = quarter * 3;
  return {
    start: formatIso(year, startMonth, 1),
    end: formatIso(year, endMonth, daysInMonth(year, endMonth)),
  };
}

/** Null when the period can be built. Future dates are clamped before this runs. */
export function accountStatementPeriodIssue(
  start: string,
  end: string,
): AccountStatementPeriodIssue | null {
  if (!isRealIsoDate(start) || !isRealIsoDate(end)) return "invalid";
  if (start > end) return "order";
  return null;
}

export function accountStatementLineText(input: {
  payee?: string | null;
  notes?: string | null;
}): string {
  const payee = collapseStatementText(input.payee ?? "");
  const notes = collapseStatementText(input.notes ?? "");
  const combined =
    payee && notes && notes !== payee && notes.length <= 80
      ? `${payee} · ${notes}`
      : payee || notes;
  return trimStatementText(combined || "—");
}

function collapseStatementText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function trimStatementText(value: string): string {
  if (value.length <= 120) return value;
  return `${value.slice(0, 117)}...`;
}

export function accountStatementFilename(
  slug: string,
  periodStart: string,
  periodEnd: string,
): string {
  const stem =
    slug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "account";
  return `westara-statement-${stem}-${periodStart}-${periodEnd}.pdf`;
}

export function pickImportedStatementClosing(
  periodStart: string,
  periodEnd: string,
  currency: string,
  rows: readonly AccountStatementImportedRow[],
): number | null {
  const code = currency.trim().toUpperCase();
  const sameCurrency = rows.filter(
    (row) =>
      row.currency.trim().toUpperCase() === code && row.closingBalance != null,
  );
  const exact = sameCurrency.find(
    (row) => row.periodStart === periodStart && row.periodEnd === periodEnd,
  );
  if (exact?.closingBalance != null) return exact.closingBalance;
  const endMatch = sameCurrency.find((row) => row.periodEnd === periodEnd);
  return endMatch?.closingBalance ?? null;
}

function finiteMoney(value: number): number {
  return Number.isFinite(value) ? roundStatementMoney(value) : 0;
}

export function buildAccountStatementBook(
  input: AccountStatementBookInput,
): AccountStatementBook {
  const indexed = input.lines.map((line, index) => ({ line, index }));
  indexed.sort(
    (a, b) => a.line.date.localeCompare(b.line.date) || a.index - b.index,
  );
  const opening = finiteMoney(input.bookBefore);
  let cursor = opening;
  let inflow = 0;
  let outflow = 0;
  const ledger = input.presentation === "ledger";
  const rows: AccountStatementMovement[] = indexed.map(({ line }) => {
    const signed = finiteMoney(line.signedAmount);
    if (signed > 0) inflow += signed;
    else if (signed < 0) outflow += Math.abs(signed);
    cursor = finiteMoney(cursor + signed);
    return {
      date: line.date,
      text: trimStatementText(collapseStatementText(line.text) || "—"),
      signedAmount: signed,
      balance: ledger ? cursor : null,
    };
  });
  inflow = finiteMoney(inflow);
  outflow = finiteMoney(outflow);
  const closing = cursor;
  const snapshot = input.snapshotBalance;
  const snapshotDiffers =
    ledger &&
    input.periodEnd === input.asOf &&
    snapshot != null &&
    Number.isFinite(snapshot) &&
    Math.abs(finiteMoney(snapshot) - closing) > 0.01;
  const imported = input.importedClosing;
  const importedClosingDiffers =
    ledger &&
    imported != null &&
    Number.isFinite(imported) &&
    Math.abs(finiteMoney(imported) - closing) > 0.01;
  return {
    opening,
    closing,
    inflow,
    outflow,
    net: finiteMoney(closing - opening),
    rows,
    snapshotDiffers,
    importedClosingDiffers,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Reject a statement payload that cannot drive the PDF. */
export function parseAccountStatementDocument(
  value: unknown,
): AccountStatementDocument | null {
  if (!isRecord(value)) return null;
  const accountId = readString(value.accountId);
  const accountName = readString(value.accountName);
  const accountSlug = readString(value.accountSlug);
  const currency = readString(value.currency);
  const periodStart = readString(value.periodStart);
  const periodEnd = readString(value.periodEnd);
  const presentation = value.presentation;
  const opening = readNumber(value.opening);
  const closing = readNumber(value.closing);
  const inflow = readNumber(value.inflow);
  const outflow = readNumber(value.outflow);
  const net = readNumber(value.net);
  if (
    !accountId ||
    accountName == null ||
    !accountSlug ||
    !currency ||
    !periodStart ||
    !periodEnd ||
    (presentation !== "ledger" && presentation !== "activity") ||
    opening == null ||
    closing == null ||
    inflow == null ||
    outflow == null ||
    net == null ||
    !Array.isArray(value.rows)
  ) {
    return null;
  }
  const rows: AccountStatementMovement[] = [];
  for (const row of value.rows) {
    if (!isRecord(row)) return null;
    const date = readString(row.date);
    const text = readString(row.text);
    const signedAmount = readNumber(row.signedAmount);
    const balance = row.balance == null ? null : readNumber(row.balance);
    if (
      !date ||
      text == null ||
      signedAmount == null ||
      (row.balance != null && balance == null)
    ) {
      return null;
    }
    rows.push({ date, text, signedAmount, balance });
  }
  const loanPrincipal =
    value.loanPrincipal == null ? null : readNumber(value.loanPrincipal);
  if (value.loanPrincipal != null && loanPrincipal == null) return null;
  return {
    accountId,
    accountName,
    accountSlug,
    currency,
    institutionName: readString(value.institutionName),
    ibanMasked: readString(value.ibanMasked),
    captainName: readString(value.captainName),
    periodStart,
    periodEnd,
    presentation,
    opening,
    closing,
    inflow,
    outflow,
    net,
    rows,
    snapshotDiffers: value.snapshotDiffers === true,
    importedClosingDiffers: value.importedClosingDiffers === true,
    loanPrincipal,
  };
}

/** Browser file-share probe. SSR stays false. */
export function probeCanSharePdfFile(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };
  if (typeof nav.share !== "function") return false;
  if (typeof nav.canShare !== "function") return true;
  try {
    const probe = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46])],
      "statement.pdf",
      { type: "application/pdf" },
    );
    return nav.canShare({ files: [probe] });
  } catch {
    return false;
  }
}
