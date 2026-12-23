/**
 * Pure model for the captain result card.
 * Visual surface: lib/captain/toast/captain-result-toast.tsx
 */

import { formatMonthShort } from "@/lib/captain/core/formatters";
import {
  CAPTAIN_TOAST_DURATION_MS,
  CAPTAIN_TOAST_PERSIST,
} from "@/lib/captain/toast/captain-toast-shared";
import { numberFormatLocale } from "@/lib/i18n/config";

/** Reading budget for a result card when the caller does not pass a duration. */
export const CAPTAIN_RESULT_TOAST_DURATION_MS = 8_000;

export type CaptainResultTone = "success" | "warning" | "error" | "info";

export type CaptainResultFigure = {
  figure: string;
  label: string;
};

export type CaptainResultFact = {
  label: string;
  value: string;
  /** Second line under the value, such as an as-of date. */
  detail?: string;
  tone?: "ok" | "warn";
};

export type CaptainResultModel = {
  tone: CaptainResultTone;
  title: string;
  hero?: CaptainResultFigure;
  support?: CaptainResultFigure | string;
  facts?: CaptainResultFact[];
  notes?: string[];
  actionLabel?: string;
};

/** Error results interrupt. Every other tone is a polite status update. */
export function captainResultLiveRole(
  tone: CaptainResultTone,
): "alert" | "status" {
  return tone === "error" ? "alert" : "status";
}

export function captainResultDuration(
  tone: CaptainResultTone,
  override?: number,
): number {
  if (override != null) return override;
  if (tone === "error") return CAPTAIN_TOAST_PERSIST;
  if (tone === "warning") return CAPTAIN_TOAST_DURATION_MS.warning;
  return CAPTAIN_RESULT_TOAST_DURATION_MS;
}

export function formatResultCount(count: number, formatLocale: string): string {
  return new Intl.NumberFormat(numberFormatLocale(formatLocale), {
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.trunc(count)));
}

function shortMonth(month: number, formatLocale: string): string {
  return formatMonthShort(month, formatLocale).replace(/\.$/u, "");
}

/**
 * First–last month span in the UI language.
 * Same year collapses to `Sep–Okt 2026`. Never an ISO date.
 */
export function formatCaptainPeriodRange(
  periods: readonly { year: number; month: number }[],
  formatLocale: string,
): string | null {
  const usable = periods.filter(
    (period) =>
      Number.isInteger(period.year) && period.month >= 1 && period.month <= 12,
  );
  if (usable.length === 0) return null;
  const sorted = [...usable].sort((a, b) =>
    a.year === b.year ? a.month - b.month : a.year - b.year,
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;
  if (first.year === last.year && first.month === last.month) {
    return `${shortMonth(first.month, formatLocale)} ${first.year}`;
  }
  if (first.year === last.year) {
    return `${shortMonth(first.month, formatLocale)}–${shortMonth(last.month, formatLocale)} ${first.year}`;
  }
  return `${shortMonth(first.month, formatLocale)} ${first.year}–${shortMonth(last.month, formatLocale)} ${last.year}`;
}

/** Split a legacy ` · ` fact line into separate card lines. */
export function captainResultNotesFromRunOn(
  text: string | null | undefined,
): string[] {
  if (!text) return [];
  return text
    .split(/\s*·\s*/u)
    .map((part) => part.trim())
    .filter(Boolean);
}

export type PortfolioImportResultInput = {
  transactions: number;
  skipped: number;
  positionsRemoved: number;
  unknownAccount?: number;
  missingFx?: number;
  errors?: number;
  holdings?: number;
  yearEnd?: { imported: number; updated: number; skipped: number } | null;
  formatLocale: string;
};

export type PortfolioImportResultCopy = {
  title: string;
  nothingTitle: string;
  addedLabel: (count: number) => string;
  skippedLabel: (count: number) => string;
  removedLabel: (count: number) => string;
  unknownAccountLabel: (count: number) => string;
  missingFxLabel: (count: number) => string;
  errorsLabel: (count: number) => string;
  yearNew: string;
  yearUpdated: string;
  yearSkipped: string;
};

function nonNegativeCount(value: number | undefined): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

/** Persist errors include missing-FX warnings. This is the other failures. */
export function portfolioImportErrorCount(input: {
  errorsLength: number;
  missingFx: number;
}): number {
  return Math.max(
    0,
    nonNegativeCount(input.errorsLength) - nonNegativeCount(input.missingFx),
  );
}

export function portfolioImportResultInputFromPersist(
  persist: {
    counts: {
      transactions: number;
      transactionsSkipped: number;
      holdingsRemoved: number;
      holdings: number;
      rowsSkippedUnknownAccount: number;
      rowsSkippedMissingFx?: number;
    };
    errors: readonly unknown[];
  },
  formatLocale: string,
  yearEnd?: { imported: number; updated: number; skipped: number } | null,
): PortfolioImportResultInput {
  const missingFx = nonNegativeCount(persist.counts.rowsSkippedMissingFx);
  return {
    transactions: persist.counts.transactions,
    skipped: persist.counts.transactionsSkipped,
    positionsRemoved: persist.counts.holdingsRemoved,
    unknownAccount: persist.counts.rowsSkippedUnknownAccount,
    missingFx,
    errors: portfolioImportErrorCount({
      errorsLength: persist.errors.length,
      missingFx,
    }),
    holdings: persist.counts.holdings,
    yearEnd,
    formatLocale,
  };
}

export function buildPortfolioImportResultModel(
  input: PortfolioImportResultInput,
  copy: PortfolioImportResultCopy,
): CaptainResultModel {
  const transactions = nonNegativeCount(input.transactions);
  const skipped = nonNegativeCount(input.skipped);
  const removed = nonNegativeCount(input.positionsRemoved);
  const unknownAccount = nonNegativeCount(input.unknownAccount);
  const missingFx = nonNegativeCount(input.missingFx);
  const errors = nonNegativeCount(input.errors);
  const holdings = nonNegativeCount(input.holdings);
  const yearImported = nonNegativeCount(input.yearEnd?.imported);
  const yearUpdated = nonNegativeCount(input.yearEnd?.updated);
  const yearSkipped = nonNegativeCount(input.yearEnd?.skipped);
  const formatLocale = input.formatLocale;

  const importedSomething =
    transactions > 0 || holdings > 0 || yearImported > 0 || yearUpdated > 0;
  const anythingSkipped =
    skipped > 0 ||
    unknownAccount > 0 ||
    missingFx > 0 ||
    errors > 0 ||
    yearSkipped > 0;
  const tone: CaptainResultTone =
    !importedSomething || errors > 0
      ? "error"
      : anythingSkipped
        ? "warning"
        : "success";

  let hero: CaptainResultFigure | undefined;
  let support: CaptainResultFigure | undefined;
  if (transactions > 0) {
    hero = {
      figure: formatResultCount(transactions, formatLocale),
      label: copy.addedLabel(transactions),
    };
    if (skipped > 0) {
      support = {
        figure: formatResultCount(skipped, formatLocale),
        label: copy.skippedLabel(skipped),
      };
    }
  }

  let yearNewAsHero = false;
  if (!hero && yearImported > 0) {
    hero = {
      figure: formatResultCount(yearImported, formatLocale),
      label: copy.yearNew,
    };
    yearNewAsHero = true;
  }

  const duplicatesOnly =
    !importedSomething &&
    skipped > 0 &&
    unknownAccount === 0 &&
    missingFx === 0 &&
    errors === 0 &&
    yearSkipped === 0;
  if (!support && duplicatesOnly) {
    support = {
      figure: formatResultCount(skipped, formatLocale),
      label: copy.skippedLabel(skipped),
    };
  }

  const facts: CaptainResultFact[] = [];
  const count = (value: number) => formatResultCount(value, formatLocale);
  if (removed > 0) {
    facts.push({
      label: copy.removedLabel(removed),
      value: count(removed),
    });
  }
  if (yearImported > 0 && !yearNewAsHero) {
    facts.push({ label: copy.yearNew, value: count(yearImported) });
  }
  if (yearUpdated > 0) {
    facts.push({ label: copy.yearUpdated, value: count(yearUpdated) });
  }
  if (skipped > 0 && !support) {
    facts.push({
      label: copy.skippedLabel(skipped),
      value: count(skipped),
      tone: "warn",
    });
  }
  if (unknownAccount > 0) {
    facts.push({
      label: copy.unknownAccountLabel(unknownAccount),
      value: count(unknownAccount),
      tone: "warn",
    });
  }
  if (missingFx > 0) {
    facts.push({
      label: copy.missingFxLabel(missingFx),
      value: count(missingFx),
      tone: "warn",
    });
  }
  if (errors > 0) {
    facts.push({
      label: copy.errorsLabel(errors),
      value: count(errors),
      tone: "warn",
    });
  }
  if (yearSkipped > 0) {
    facts.push({
      label: copy.yearSkipped,
      value: count(yearSkipped),
      tone: "warn",
    });
  }

  return {
    tone,
    title: importedSomething ? copy.title : copy.nothingTitle,
    hero,
    support,
    facts,
  };
}
