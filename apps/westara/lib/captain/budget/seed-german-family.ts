/**
 * Realistic German small-family budget seed data (Jan 2025 – Dec 2026).
 * Pure functions — safe to import from Vitest and seed scripts.
 *
 * Category values stay English (canonical DB keys; UI localizes via
 * budgetCategoryMessageKey). Free-text notes are locale-aware (en|de).
 */

export const BUDGET_SEED_START_YEAR = 2025;
export const BUDGET_SEED_END_YEAR = 2026;

import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_CATEGORY_VALUES,
  usesRecurrenceSchedule,
} from "@/lib/captain/budget/budget-categories-shared";
import { type CaptainLocale, normalizeCaptainLocale } from "@/lib/i18n/config";

export const GERMAN_FAMILY_BUDGET_CATEGORIES = BUDGET_CATEGORY_VALUES;

export type BudgetSeedRow = {
  year: number;
  month: number;
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | "";
  planned: number;
  actual: number;
  notes: string | null;
};

/** Net household income context — not stored as rows; anchors planned spend. */
export const GERMAN_FAMILY_INCOME = {
  husbandNetEur: 4200,
  wifeNetEur: 1200,
  totalNetEur: 5400,
} as const;

type NoteContext = {
  year: number;
  month: number;
  locale: CaptainLocale;
};

type CategoryProfile = {
  flow: BudgetFlow;
  category: string;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence;
  /** Typical plan per recurrence period in 2025 (EUR). */
  basePlanned2025: number;
  /** Typical deviation from plan when month is closed (fraction of planned). */
  actualJitter: number;
  seasonal(month: number): number;
  note?(ctx: NoteContext): string | null;
};

/** Pick EN/DE note copy — categories stay EN keys. */
function noteCopy(locale: CaptainLocale, en: string, de: string): string {
  return locale === "de" ? de : en;
}

function roundEur(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Deterministic 0–1 float for stable seeds across runs. */
export function budgetSeedRandom(
  year: number,
  month: number,
  category: string,
  salt = 0,
): number {
  let h = (year * 37 + month * 13 + salt * 97) >>> 0;
  for (let i = 0; i < category.length; i++) {
    h = Math.imul(h ^ category.charCodeAt(i), 0x5bd1e995);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 15), h | 1);
  h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
}

function yearInflation(year: number): number {
  if (year <= BUDGET_SEED_START_YEAR) return 1;
  return 1.025;
}

function heatingSeason(month: number): number {
  if (month === 12 || month <= 2) return 1.28;
  if (month >= 6 && month <= 8) return 0.82;
  return 1;
}

function schoolSeason(month: number): number {
  if (month === 8 || month === 9) return 1.55;
  if (month === 1 || month === 2) return 1.12;
  return 1;
}

function holidaySeason(month: number): number {
  if (month === 7 || month === 8) return 1.35;
  if (month === 12) return 1.5;
  return 1;
}

function seedMonthsForRecurrence(recurrence: BudgetRecurrence): number[] {
  if (recurrence === "monthly") {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  }
  if (recurrence === "quarterly") {
    return [1, 4, 7, 10];
  }
  if (recurrence === "half_yearly") {
    return [1, 7];
  }
  return [1];
}

const INCOME_PROFILES: CategoryProfile[] = [
  {
    flow: "income",
    category: "Salary — Full-time",
    entryKind: "fixed",
    recurrence: "monthly",
    basePlanned2025: 4200,
    actualJitter: 0.02,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Net pay — full-time IT engineer",
        "Netto — IT-Ingenieur, Vollzeit",
      ),
  },
  {
    flow: "income",
    category: "Salary — Part-time",
    entryKind: "fixed",
    recurrence: "monthly",
    basePlanned2025: 1200,
    actualJitter: 0.03,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Net pay — part-time office assistant",
        "Netto — Teilzeit Büroassistenz",
      ),
  },
  {
    flow: "income",
    category: "Dividends & Interest",
    entryKind: "fixed",
    recurrence: "quarterly",
    basePlanned2025: 95,
    actualJitter: 0.18,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "ETF distributions, savings interest",
        "ETF-Ausschüttungen, Tagesgeld",
      ),
  },
];

const CATEGORY_PROFILES: CategoryProfile[] = [
  {
    flow: "expense",
    category: "Rent",
    entryKind: "fixed",
    recurrence: "monthly",
    basePlanned2025: 1350,
    actualJitter: 0.01,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Warm rent — 3-bed outside city centre",
        "Warmmiete — 3-Zimmer außerhalb Innenstadt",
      ),
  },
  {
    flow: "expense",
    category: "Groceries",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 910,
    actualJitter: 0.09,
    seasonal: (month) => (month === 12 ? 1.14 : month === 4 ? 0.94 : 1),
    note: ({ month, locale }) =>
      month === 12
        ? noteCopy(locale, "Holiday meals & guests", "Weihnachtsessen & Gäste")
        : noteCopy(
            locale,
            "Aldi, Lidl, weekly market",
            "Aldi, Lidl, Wochenmarkt",
          ),
  },
  {
    flow: "expense",
    category: "Utilities",
    entryKind: "fixed",
    recurrence: "monthly",
    basePlanned2025: 295,
    actualJitter: 0.11,
    seasonal: heatingSeason,
    note: ({ month, locale }) =>
      month <= 2 || month === 12
        ? noteCopy(
            locale,
            "Power, gas, water — winter instalment",
            "Strom, Gas, Wasser — Winterabschlag",
          )
        : noteCopy(
            locale,
            "Power, gas, water, broadband",
            "Strom, Gas, Wasser, DSL",
          ),
  },
  {
    flow: "expense",
    category: "Childcare & School",
    entryKind: "fixed",
    recurrence: "monthly",
    basePlanned2025: 365,
    actualJitter: 0.08,
    seasonal: schoolSeason,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Daycare Lena (4), school Tom (8), after-school Mia (11)",
        "Kita Lena (4), Schule Tom (8), Hort Mia (11)",
      ),
  },
  {
    flow: "expense",
    category: "Transport",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 420,
    actualJitter: 0.1,
    seasonal: (month) => (month === 3 || month === 9 ? 1.15 : 1),
    note: ({ month, locale }) =>
      month === 3 || month === 9
        ? noteCopy(locale, "MOT/service (2 cars)", "TÜV/Inspektion (2 Autos)")
        : noteCopy(
            locale,
            "Fuel, parking, transit — 2 cars",
            "Sprit, Parken, ÖPNV — 2 Autos",
          ),
  },
  {
    flow: "expense",
    category: "Insurance",
    entryKind: "fixed",
    recurrence: "yearly",
    basePlanned2025: 1840,
    actualJitter: 0.02,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Car + liability — 2 cars, annual",
        "KFZ + Haftpflicht — 2 Autos, jährlich",
      ),
  },
  {
    flow: "expense",
    category: "Health & Medical",
    entryKind: "fixed",
    recurrence: "yearly",
    basePlanned2025: 4020,
    actualJitter: 0.12,
    seasonal: (month) => (month === 1 || month === 6 ? 1.18 : 1),
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Supplementary insurance, dentist, pharmacy",
        "Zusatzversicherung, Zahnarzt, Apotheke",
      ),
  },
  {
    flow: "expense",
    category: "Donations",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 185,
    actualJitter: 0.04,
    seasonal: (month) => (month === 12 ? 1.35 : 1),
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Parish + World Vision sponsorship",
        "Kirchengemeinde + World Vision Patenschaft",
      ),
  },
  {
    flow: "expense",
    category: "Entertainment & Sport",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 88,
    actualJitter: 0.18,
    seasonal: holidaySeason,
    note: ({ month, locale }) =>
      month === 7 || month === 8
        ? noteCopy(
            locale,
            "Short Harz weekend trip",
            "Kurzurlaub Harz — ein Wochenende",
          )
        : noteCopy(
            locale,
            "Streaming, club fees, rare cinema",
            "Streaming, Vereinsbeitrag, selten Kino",
          ),
  },
  {
    flow: "expense",
    category: "Clothing",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 155,
    actualJitter: 0.14,
    seasonal: (month) =>
      month === 3 || month === 9 ? 1.45 : month === 12 ? 1.2 : 1,
    note: ({ month, locale }) =>
      month === 3 || month === 9
        ? noteCopy(
            locale,
            "Shoes & jackets for three kids",
            "Schuhe & Jacken für drei Kinder",
          )
        : noteCopy(locale, "H&M, C&A, second-hand", "H&M, C&A, Second Hand"),
  },
  {
    flow: "expense",
    category: "Savings",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 115,
    actualJitter: 0.35,
    seasonal: (month) => (month === 12 || month === 8 ? 0.35 : 1),
    note: ({ month, locale }) =>
      month === 12 || month === 8
        ? noteCopy(
            locale,
            "Skipped month — holiday/Christmas",
            "Monat übersprungen — Urlaub/Weihnachten",
          )
        : noteCopy(
            locale,
            "Emergency buffer — tight room",
            "Notgroschen — wenig Spielraum",
          ),
  },
  {
    flow: "expense",
    category: "Debt Repayment",
    entryKind: "fixed",
    recurrence: "monthly",
    basePlanned2025: 330,
    actualJitter: 0.03,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Kitchen loan + remaining car loan (Golf)",
        "Ratenkredit Küche + Rest Autokredit (Golf)",
      ),
  },
  {
    flow: "expense",
    category: "Personal Care",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 75,
    actualJitter: 0.14,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Drugstore, haircuts, skincare",
        "Drogerie, Friseur, Hautpflege",
      ),
  },
  {
    flow: "expense",
    category: "Miscellaneous",
    entryKind: "variable",
    recurrence: "monthly",
    basePlanned2025: 70,
    actualJitter: 0.14,
    seasonal: () => 1,
    note: ({ locale }) =>
      noteCopy(
        locale,
        "Pets, post, small repairs",
        "Haustier, Post, kleine Reparaturen",
      ),
  },
  {
    flow: "expense",
    category: "Gifts & Events",
    entryKind: "one_time",
    recurrence: "monthly",
    basePlanned2025: 95,
    actualJitter: 0.12,
    seasonal: (month) =>
      month === 12 ? 2.4 : month === 5 ? 1.8 : month === 6 ? 1.3 : 0.35,
    note: ({ month, year, locale }) => {
      if (month === 12) {
        return noteCopy(
          locale,
          "Christmas — gifts, tree, nativity",
          "Weihnachten — Geschenke, Baum, Krippe",
        );
      }
      if (month === 5 && year === 2025) {
        return noteCopy(
          locale,
          "Tom's communion — party",
          "Kommunion Tom — Feier",
        );
      }
      if (month === 6) {
        return noteCopy(
          locale,
          "Lena's birthday — small party",
          "Geburtstag Lena — kleine Feier",
        );
      }
      return null;
    },
  },
];

/** Last calendar month (inclusive) with full realistic actuals in the default seed. */
export const BUDGET_SEED_ACTUALS_THROUGH = {
  year: BUDGET_SEED_END_YEAR,
  month: 6,
} as const;

export type BudgetSeedOptions = {
  /** Inclusive last month with complete actual amounts; later months → actual 0. */
  closedThroughYear: number;
  closedThroughMonth: number;
  /**
   * Free-text note language only. Category keys stay English (UI localizes).
   * Default `de` preserves the German-family demo flavour for scripts.
   */
  locale?: CaptainLocale;
};

function isFutureMonth(
  year: number,
  month: number,
  closedThroughYear: number,
  closedThroughMonth: number,
): boolean {
  return (
    year > closedThroughYear ||
    (year === closedThroughYear && month > closedThroughMonth)
  );
}

function isFixedExpense(profile: CategoryProfile): boolean {
  return profile.flow === "expense" && profile.entryKind === "fixed";
}

function plannedAmount(profile: CategoryProfile, year: number, month: number) {
  const base = profile.basePlanned2025 * yearInflation(year);
  return roundEur(base * profile.seasonal(month));
}

function actualAmount(
  profile: CategoryProfile,
  year: number,
  month: number,
  planned: number,
  options: BudgetSeedOptions,
): number {
  if (
    isFutureMonth(
      year,
      month,
      options.closedThroughYear,
      options.closedThroughMonth,
    )
  ) {
    return 0;
  }

  if (planned <= 0) return 0;

  const rng = budgetSeedRandom(year, month, profile.category);
  const bias = budgetSeedRandom(year, month, profile.category, 1);

  if (profile.flow === "income") {
    if (profile.category.startsWith("Salary")) {
      return planned;
    }
    if (
      profile.category === "Government Benefits" ||
      profile.category === "Child Benefit"
    ) {
      return planned;
    }
    return roundEur(planned * (0.88 + rng * 0.22));
  }

  if (isFixedExpense(profile)) {
    if (
      profile.category === "Rent" ||
      profile.category === "Debt Repayment" ||
      profile.category === "Insurance"
    ) {
      return planned;
    }
    if (profile.category === "Childcare & School") {
      return roundEur(planned * (0.98 + rng * 0.04));
    }
    if (profile.category === "Utilities") {
      return roundEur(planned * (0.94 + rng * 0.14));
    }
    if (profile.category === "Health & Medical") {
      return roundEur(planned * (0.92 + rng * 0.16));
    }
    return roundEur(planned * (0.97 + rng * 0.06));
  }

  if (profile.entryKind === "one_time" && planned < 60 && bias < 0.42) {
    return 0;
  }

  let multiplier = 1 + (rng - 0.5) * 2 * profile.actualJitter;

  if (profile.category === "Savings") {
    multiplier *= bias < 0.32 ? 0.12 : bias < 0.55 ? 0.55 : 1;
  }
  if (profile.category === "Groceries") {
    multiplier *= bias > 0.78 ? 1.07 : bias < 0.22 ? 0.94 : 1;
  }
  if (profile.category === "Transport" && (month === 3 || month === 9)) {
    multiplier = Math.max(multiplier, 1.08 + bias * 0.1);
  }
  if (profile.category === "Donations" && month === 12) {
    multiplier = Math.max(multiplier, 1.2 + bias * 0.15);
  }
  if (profile.category === "Gifts & Events") {
    if (month === 12) {
      multiplier = Math.max(multiplier, 1.08 + bias * 0.14);
    } else if (planned < 80) {
      multiplier *= 0.85 + bias * 0.35;
    }
  }

  const actual = roundEur(planned * multiplier);
  if (profile.flow === "expense" && actual > 0 && actual < 1) {
    return roundEur(Math.max(1, actual));
  }
  return actual;
}

function shouldAttachNote(
  year: number,
  month: number,
  category: string,
): boolean {
  const r = budgetSeedRandom(year, month, category, 2);
  if (category === "Rent" || category === "Debt Repayment") return true;
  if (category === "Donations") return true;
  if (month === 12 || month === 8 || month === 9) return true;
  return r > 0.62;
}

export function buildGermanFamilyBudgetSeed(
  options: BudgetSeedOptions,
): BudgetSeedRow[] {
  const rows: BudgetSeedRow[] = [];
  const locale =
    normalizeCaptainLocale(options.locale) ??
    // Scripts / fingerprint defaults: keep German demo notes.
    ("de" satisfies CaptainLocale);

  for (
    let year = BUDGET_SEED_START_YEAR;
    year <= BUDGET_SEED_END_YEAR;
    year++
  ) {
    for (let month = 1; month <= 12; month++) {
      for (const profile of [...INCOME_PROFILES, ...CATEGORY_PROFILES]) {
        if (!seedMonthsForRecurrence(profile.recurrence).includes(month)) {
          continue;
        }

        const planned = plannedAmount(profile, year, month);
        const actual = actualAmount(profile, year, month, planned, options);
        const notes =
          shouldAttachNote(year, month, profile.category) && profile.note
            ? profile.note({ year, month, locale })
            : null;

        rows.push({
          year,
          month,
          category: profile.category,
          flow: profile.flow,
          entryKind: profile.entryKind,
          recurrence: usesRecurrenceSchedule(profile.entryKind)
            ? profile.recurrence
            : "",
          planned,
          actual,
          notes,
        });
      }
    }
  }

  return rows;
}

export type BudgetSeedSummary = {
  rowCount: number;
  months: number;
  categories: number;
  byYear: Array<{
    year: number;
    planned: number;
    actual: number;
    variance: number;
    monthsWithActual: number;
  }>;
  avgMonthlyPlanned: number;
  avgMonthlyIncomePlanned: number;
  avgMonthlyExpensePlanned: number;
  avgMonthlyNetPlanned: number;
  avgMonthlyActualClosed: number;
};

export function summarizeBudgetSeed(rows: BudgetSeedRow[]): BudgetSeedSummary {
  const byYear = new Map<
    number,
    { planned: number; actual: number; monthsWithActual: Set<number> }
  >();

  for (const row of rows) {
    const bucket = byYear.get(row.year) ?? {
      planned: 0,
      actual: 0,
      monthsWithActual: new Set<number>(),
    };
    bucket.planned += row.planned;
    bucket.actual += row.actual;
    if (row.actual > 0) bucket.monthsWithActual.add(row.month);
    byYear.set(row.year, bucket);
  }

  const yearSummaries = [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, bucket]) => ({
      year,
      planned: roundEur(bucket.planned),
      actual: roundEur(bucket.actual),
      variance: roundEur(bucket.actual - bucket.planned),
      monthsWithActual: bucket.monthsWithActual.size,
    }));

  const closedMonths = new Set<string>();
  let closedActual = 0;
  for (const row of rows) {
    if (row.actual <= 0) continue;
    const key = `${row.year}-${row.month}`;
    if (!closedMonths.has(key)) closedMonths.add(key);
  }
  for (const key of closedMonths) {
    const [y, m] = key.split("-").map(Number);
    const monthRows = rows.filter((r) => r.year === y && r.month === m);
    closedActual += monthRows.reduce((s, r) => s + r.actual, 0);
  }

  const months = (BUDGET_SEED_END_YEAR - BUDGET_SEED_START_YEAR + 1) * 12;
  const incomePlanned = rows
    .filter((row) => row.flow === "income")
    .reduce((sum, row) => sum + row.planned, 0);
  const expensePlanned = rows
    .filter((row) => row.flow === "expense")
    .reduce((sum, row) => sum + row.planned, 0);

  return {
    rowCount: rows.length,
    months,
    categories: GERMAN_FAMILY_BUDGET_CATEGORIES.length,
    byYear: yearSummaries,
    avgMonthlyPlanned: roundEur(
      rows.reduce((s, r) => s + r.planned, 0) / months,
    ),
    avgMonthlyIncomePlanned: roundEur(incomePlanned / months),
    avgMonthlyExpensePlanned: roundEur(expensePlanned / months),
    avgMonthlyNetPlanned: roundEur((incomePlanned - expensePlanned) / months),
    avgMonthlyActualClosed: closedMonths.size
      ? roundEur(closedActual / closedMonths.size)
      : 0,
  };
}

export function defaultBudgetSeedOptions(): BudgetSeedOptions {
  return {
    closedThroughYear: BUDGET_SEED_ACTUALS_THROUGH.year,
    closedThroughMonth: BUDGET_SEED_ACTUALS_THROUGH.month,
  };
}
