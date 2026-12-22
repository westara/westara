/** Client-safe year/month URL helpers for Budget routes. */

import { parseBudgetSpendAccountId } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import {
  type BudgetFlow,
  budgetFlowForCategory,
  isAllowedBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetCustomCategory } from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  BUDGET_INBOX_SEARCH_QUERY,
  normalizeBudgetInboxSearchQuery,
} from "@/lib/captain/budget/budget-inbox-search-shared";
import { calendarPeriodInTimeZone } from "@/lib/captain/profile/timezone-shared";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

/** Numeric month 1–12, or `"all"` for year-scoped Actuals. */
export type BudgetSpendMonth = number | "all";

export type BudgetPeriod = {
  year: number;
  month: number;
};

export type BudgetSpendPeriod = {
  year: number;
  month: BudgetSpendMonth;
};

export type BudgetPeriodParams = {
  year?: string | null;
  month?: string | null;
};

export const BUDGET_SPEND_MONTH_ALL = "all" as const;

/** One-shot Actuals mini-sheet open (`?create=1`), same as logbook. */
export const BUDGET_SPEND_CREATE_QUERY = "create";
export const BUDGET_SPEND_CREATE_OPEN_VALUE = "1";

export function isBudgetSpendCreateOpen(
  raw: string | string[] | null | undefined,
): boolean {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === BUDGET_SPEND_CREATE_OPEN_VALUE;
}

export function stripBudgetSpendCreateParam(params: URLSearchParams): void {
  params.delete(BUDGET_SPEND_CREATE_QUERY);
}

export function isBudgetSpendMonthAll(
  month: BudgetSpendMonth | null | undefined,
): month is "all" {
  return month === BUDGET_SPEND_MONTH_ALL;
}

export function parseBudgetSpendMonth(
  raw: string | null | undefined,
): BudgetSpendMonth | null {
  const trimmed = raw?.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed === BUDGET_SPEND_MONTH_ALL) return BUDGET_SPEND_MONTH_ALL;
  const parsed = Number(trimmed);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12) return parsed;
  return null;
}

/** Parse `YYYY-MM-DD` (or `YYYY-MM`) into a budget period. */
export function parseBudgetPeriodFromIsoDate(
  date: string,
): BudgetPeriod | null {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?/.exec(date.trim());
  if (!match?.[1] || !match[2]) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (
    !Number.isInteger(year) ||
    year < 1990 ||
    year > 2100 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return null;
  }
  return { year, month };
}

export function parseBudgetPeriodFromParams(
  params: BudgetPeriodParams,
  fallback: BudgetPeriod,
): BudgetPeriod {
  const yearRaw = params.year?.trim();
  const monthRaw = params.month?.trim();

  let year = fallback.year;
  if (yearRaw) {
    const parsed = Number(yearRaw);
    if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) {
      year = parsed;
    }
  }

  let month = fallback.month;
  if (monthRaw) {
    const parsed = Number(monthRaw);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12) {
      month = parsed;
    }
  }

  return { year, month };
}

export function buildBudgetPeriodQuery(year: number, month: number): string {
  const params = new URLSearchParams();
  params.set("year", String(year));
  params.set("month", String(month));
  return params.toString();
}

export type BudgetPeriodPath = "/budget" | "/budget/spend";

export function budgetPeriodHref(
  path: BudgetPeriodPath,
  year: number,
  month: number,
): string {
  return `${path}?${buildBudgetPeriodQuery(year, month)}`;
}

export function buildBudgetSpendQuery(
  year: number,
  month: BudgetSpendMonth,
  category?: string | null,
  flow?: BudgetFlow | "all" | null,
  person?: string | null,
  accountId?: string | null,
): string {
  const params = new URLSearchParams();
  params.set("year", String(year));
  params.set(
    "month",
    month === BUDGET_SPEND_MONTH_ALL ? BUDGET_SPEND_MONTH_ALL : String(month),
  );
  if (category) params.set("category", category);
  if (flow === "income" || flow === "expense") params.set("flow", flow);
  const personFilter = parseHouseholdPersonFilter(person);
  if (personFilter.kind !== "all") {
    params.set(
      HOUSEHOLD_PERSON_QUERY,
      serializeHouseholdPersonFilter(personFilter),
    );
  }
  const account = parseBudgetSpendAccountId(accountId);
  if (account) params.set("accountId", account);
  return params.toString();
}

export function budgetSpendHref(
  year: number,
  month: BudgetSpendMonth,
  category?: string | null,
  flow?: BudgetFlow | "all" | null,
  person?: string | null,
  accountId?: string | null,
): string {
  return `/budget/spend?${buildBudgetSpendQuery(year, month, category, flow, person, accountId)}`;
}

/** Keep `?search` on a period navigation so a remount reads the draft back. */
export function budgetSpendHrefWithInboxSearch(
  href: string,
  rawSearch: string | null | undefined,
): string {
  const search = normalizeBudgetInboxSearchQuery(rawSearch);
  const url = new URL(href, "https://westara.local");
  if (search) url.searchParams.set(BUDGET_INBOX_SEARCH_QUERY, search);
  else url.searchParams.delete(BUDGET_INBOX_SEARCH_QUERY);
  const qs = url.searchParams.toString();
  return `${url.pathname}${qs ? `?${qs}` : ""}`;
}

/** Open a specific Actuals booking (`?tx=`). */
export const BUDGET_SPEND_TX_QUERY = "tx";

export function budgetSpendInboxSearchHref(
  year: number,
  month: BudgetSpendMonth,
  payee: string,
  person?: string | null,
): string {
  const params = new URLSearchParams(
    buildBudgetSpendQuery(year, month, null, "expense", person, null),
  );
  const trimmed = payee.trim();
  if (trimmed) params.set(BUDGET_INBOX_SEARCH_QUERY, trimmed);
  return `/budget/spend?${params.toString()}`;
}

export function budgetSpendBookingHref(
  date: string,
  options?: { tx?: string | null; person?: string | null },
): string {
  const period = parseBudgetPeriodFromIsoDate(date);
  const params = new URLSearchParams();
  if (period) {
    params.set("year", String(period.year));
    params.set("month", String(period.month));
  }
  const tx = options?.tx?.trim();
  if (tx) params.set(BUDGET_SPEND_TX_QUERY, tx);
  const person = options?.person?.trim();
  if (person) params.set(HOUSEHOLD_PERSON_QUERY, person);
  const query = params.toString();
  return query ? `/budget/spend?${query}` : "/budget/spend";
}

/** Alle when omitted or unknown — Other exists on both income and expense. */
export function resolveBudgetSpendFlowFilter(
  raw: string | null | undefined,
): BudgetFlow | "all" {
  if (raw === "income" || raw === "expense") return raw;
  return "all";
}

/** Accept category from URL when it matches rows or a known household category. */
export function resolveBudgetCategoryFilter(
  raw: string | null | undefined,
  rows: Array<{ category: string }>,
  custom: readonly BudgetCustomCategory[] = [],
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (rows.some((row) => row.category === trimmed)) return trimmed;
  const flow = budgetFlowForCategory(trimmed);
  if (isAllowedBudgetCategory(trimmed, flow, custom)) return trimmed;
  return null;
}

/**
 * Live calendar year/month for budget surfaces.
 * Prefer the captain’s IANA timezone so Vercel UTC does not flip the month early
 * for Europe/Berlin (and other) households.
 */
export function currentBudgetCalendarPeriod(
  now: Date = new Date(),
  timeZone?: string | null,
): BudgetPeriod {
  if (timeZone) {
    return calendarPeriodInTimeZone(timeZone, now);
  }
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function monthsWithDataForYear(
  rows: Array<{ year: number; month: number }>,
  year: number,
): number[] {
  return [
    ...new Set(rows.filter((row) => row.year === year).map((row) => row.month)),
  ].sort((a, b) => a - b);
}

/** Month chips for Actuals — always include the live calendar month for the current year. */
export function listBudgetSpendMonthsForYear(
  rows: Array<{ year: number; month: number }>,
  year: number,
  calendar: BudgetPeriod = currentBudgetCalendarPeriod(),
): number[] {
  const months = monthsWithDataForYear(rows, year);
  if (year === calendar.year) {
    if (months.includes(calendar.month)) return months;
    return [...months, calendar.month].sort((a, b) => a - b);
  }
  return months;
}

function latestBudgetDataPeriod(
  rows: Array<{ year: number; month: number }>,
): BudgetPeriod | null {
  const sorted = [...rows].sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year;
    return b.month - a.month;
  });
  return sorted[0] ?? null;
}

export function clampBudgetSpendPeriodToData(
  period: BudgetSpendPeriod,
  rows: Array<{ year: number; month: number }>,
  calendar: BudgetPeriod = currentBudgetCalendarPeriod(),
): BudgetSpendPeriod {
  if (period.month === BUDGET_SPEND_MONTH_ALL) {
    if (rows.length === 0) return period;
    const hasYear = rows.some((row) => row.year === period.year);
    if (hasYear || period.year === calendar.year) return period;
    const latest = latestBudgetDataPeriod(rows);
    return latest
      ? { year: latest.year, month: BUDGET_SPEND_MONTH_ALL }
      : period;
  }

  if (rows.length === 0) return period as BudgetPeriod;

  const hasExact = rows.some(
    (row) => row.year === period.year && row.month === period.month,
  );
  if (hasExact) return period;

  if (period.year === calendar.year && period.month === calendar.month) {
    return period;
  }

  const latest = latestBudgetDataPeriod(rows);
  return latest ?? period;
}

/** Actuals opens on the live calendar month unless year/month are explicitly set. */
export function resolveBudgetSpendPeriod(
  params: BudgetPeriodParams,
  rows: Array<{ year: number; month: number }>,
  now: Date = new Date(),
): BudgetSpendPeriod {
  const calendar = currentBudgetCalendarPeriod(now);
  const hasExplicitYear = Boolean(params.year?.trim());
  const hasExplicitMonth = Boolean(params.month?.trim());

  if (!hasExplicitYear && !hasExplicitMonth) {
    return calendar;
  }

  const yearRaw = params.year?.trim();
  let year = calendar.year;
  if (yearRaw) {
    const parsed = Number(yearRaw);
    if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) {
      year = parsed;
    }
  }

  const spendMonth = parseBudgetSpendMonth(params.month);

  if (spendMonth === BUDGET_SPEND_MONTH_ALL) {
    return clampBudgetSpendPeriodToData(
      { year, month: BUDGET_SPEND_MONTH_ALL },
      rows,
      calendar,
    );
  }

  const numericMonth =
    typeof spendMonth === "number" ? spendMonth : calendar.month;

  return clampBudgetSpendPeriodToData(
    { year, month: numericMonth },
    rows,
    calendar,
  );
}

/**
 * Href that fills a missing year or month from the address bar.
 * Null when both are already there.
 *
 * Pass `window.location.search`, not `useSearchParams`. Those can be empty
 * while a month-chip navigation is in flight, and a replace back to the
 * calendar month aborts `month=all`.
 */
export function budgetSpendMissingPeriodHref(
  liveSearch: string,
  period: BudgetSpendPeriod,
): string | null {
  const live = new URLSearchParams(
    liveSearch.startsWith("?") ? liveSearch.slice(1) : liveSearch,
  );
  const raw: Record<string, string | string[] | undefined> = {};
  live.forEach((value, key) => {
    raw[key] = value;
  });
  return budgetSpendOpenHref(raw, period);
}

export function budgetSpendOpenHref(
  params: Record<string, string | string[] | undefined>,
  period: BudgetSpendPeriod,
): string | null {
  const hasYear = Boolean(String(params.year ?? "").trim());
  const hasMonth = Boolean(String(params.month ?? "").trim());
  if (hasYear && hasMonth) return null;

  const query = new URLSearchParams();
  query.set("year", String(period.year));
  query.set(
    "month",
    period.month === BUDGET_SPEND_MONTH_ALL
      ? BUDGET_SPEND_MONTH_ALL
      : String(period.month),
  );
  for (const [key, value] of Object.entries(params)) {
    if (key === "year" || key === "month") continue;
    if (key === "accountId") {
      const raw =
        typeof value === "string"
          ? value
          : Array.isArray(value)
            ? value[0]
            : undefined;
      const parsed = parseBudgetSpendAccountId(raw);
      if (parsed) query.set("accountId", parsed);
      continue;
    }
    if (typeof value === "string" && value.trim()) {
      query.set(key, value);
    }
  }
  return `/budget/spend?${query.toString()}`;
}

/** Drop a leftover `accountId` (unknown host / wrong person scope). */
export function budgetSpendHrefWithoutAccountId(
  params: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "accountId") continue;
    if (typeof value === "string" && value.trim()) {
      query.set(key, value);
    } else if (Array.isArray(value) && value[0]?.trim()) {
      query.set(key, value[0]);
    }
  }
  const qs = query.toString();
  return qs ? `/budget/spend?${qs}` : "/budget/spend";
}

export function clampBudgetPeriodToData(
  period: BudgetPeriod,
  rows: Array<{ year: number; month: number }>,
): BudgetPeriod {
  if (rows.length === 0) return period;

  const hasExact = rows.some(
    (r) => r.year === period.year && r.month === period.month,
  );
  if (hasExact) return period;

  const latest = latestBudgetDataPeriod(rows);
  if (!latest) return period;
  return latest;
}

/** Default month for create/edit sheets when viewing year-All. */
export function defaultMonthForSpendCreate(
  period: BudgetSpendPeriod,
  calendar: BudgetPeriod = currentBudgetCalendarPeriod(),
): number {
  if (period.month !== BUDGET_SPEND_MONTH_ALL) return period.month;
  if (period.year === calendar.year) return calendar.month;
  return 12;
}
