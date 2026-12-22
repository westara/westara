/**
 * Dates after the fixed Familie Sommer clock.
 * The Nov 2025–Oct 2026 book stays put. This module fills the current month
 * and the rest of the current year so spend, budget, and credits follow `now`.
 */

import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { buildYearForecastTable } from "@/lib/captain/budget/budget-shared";

import {
  SHOWCASE_CLOCK,
  showcaseSalaryCategory,
} from "./showcase-tenant-config";
import { buildContracts } from "./showcase-tenant-plan-flow";
import {
  dateOn,
  type Month,
  NON_CONSUMPTION,
  sid,
} from "./showcase-tenant-plan-math";
import type { ShowcaseBooking, ShowcaseEntry } from "./showcase-tenant-types";

/** Manual inbox rows. Cleared imports with a hash are hidden from Ausgaben. */
export const SHOWCASE_BOOKING_CLEARED = false;
export const SHOWCASE_BOOKING_IMPORT_HASH: string | null = null;

/** One grocery run in each month after the clock. Cash-neutral on the joint. */
export const SHOWCASE_HORIZON_SPEND_CENTS = 4_250;

const HORIZON_INCOME_CATEGORY = "Other Income";

type PushBooking = (row: Omit<ShowcaseBooking, "id" | "owner">) => void;

export function showcaseMonthsAfterClock(now: Date): Month[] {
  const [clockYear, clockMonth] = SHOWCASE_CLOCK.split("-").map(Number) as [
    number,
    number,
  ];
  let year = clockYear;
  let month = clockMonth + 1;
  if (month === 13) {
    month = 1;
    year += 1;
  }
  const endYear = now.getUTCFullYear();
  const endMonth = now.getUTCMonth() + 1;
  const out: Month[] = [];
  while (year < endYear || (year === endYear && month <= endMonth)) {
    out.push(monthOf(year, month));
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
    if (out.length > 36) break;
  }
  return out;
}

/** Current month through December of that year. */
export function showcaseRemainingMonths(
  now: Date,
): { year: number; month: number }[] {
  const year = now.getUTCFullYear();
  const start = now.getUTCMonth() + 1;
  const out: { year: number; month: number }[] = [];
  for (let month = start; month <= 12; month += 1) out.push({ year, month });
  return out;
}

/**
 * Actual spend after the clock. Salary in and the same cents out on the joint
 * account, so every cash ending stays where the historical book left it.
 */
export function appendShowcaseHorizonBookings(
  push: PushBooking,
  now: Date,
): void {
  const salary = showcaseSalaryCategory("full");
  for (const month of showcaseMonthsAfterClock(now)) {
    const date = spendDate(month, now);
    push({
      accountKey: "joint",
      date,
      payee: "Gehalt Brückner Technik GmbH",
      cents: SHOWCASE_HORIZON_SPEND_CENTS,
      flow: "income",
      category: salary,
      contractKey: null,
      transferPairId: null,
    });
    push({
      accountKey: "joint",
      date,
      payee: "REWE",
      cents: SHOWCASE_HORIZON_SPEND_CENTS,
      flow: "expense",
      category: "Groceries",
      contractKey: null,
      transferPairId: null,
    });
  }
}

/**
 * Planned rows for months the fixed book does not build.
 * Income is topped up after the year-grid fold so quarterly spread and the
 * new fixed lines still leave a surplus.
 */
export function appendShowcaseBudgetHorizon(
  entries: readonly ShowcaseEntry[],
  now: Date,
): ShowcaseEntry[] {
  const next = [...entries];
  addFixedPlans(next, now);
  for (const slot of showcaseRemainingMonths(now)) {
    const forecast = buildYearForecastTable(toBudgetRows(next), slot.year);
    const income = eurosToCents(forecast.income.monthTotals[slot.month] ?? 0);
    const expense = eurosToCents(forecast.expense.monthTotals[slot.month] ?? 0);
    const net = income - expense;
    if (income > 0 && net > 0) continue;
    const add = Math.max(0, expense - income) + 100;
    next.push({
      id: sid(`horizon-income:${slot.year}:${slot.month}`),
      owner: "jan",
      year: slot.year,
      month: slot.month,
      category: HORIZON_INCOME_CATEGORY,
      flow: "income",
      entryKind: "variable",
      recurrence: "",
      plannedCents: add,
      actualCents: 0,
      notes: null,
    });
  }
  return next;
}

function addFixedPlans(entries: ShowcaseEntry[], now: Date): void {
  const grouped = new Map<string, ShowcaseEntry>();
  for (const slot of showcaseRemainingMonths(now)) {
    const keyMonth = `${slot.year}-${String(slot.month).padStart(2, "0")}`;
    for (const contract of buildContracts()) {
      if (contract.status === "paused") continue;
      if (NON_CONSUMPTION.has(contract.category)) continue;
      if (contract.key === "sky" && keyMonth > "2026-03") continue;
      const recurrence = contract.cadence;
      if (
        entries.some(
          (row) =>
            row.owner === contract.owner &&
            row.year === slot.year &&
            row.month === slot.month &&
            row.category === contract.category &&
            row.flow === "expense" &&
            row.entryKind === "fixed" &&
            row.recurrence === recurrence,
        )
      ) {
        continue;
      }
      const groupKey = `${contract.owner}:${keyMonth}:${contract.category}:${recurrence}`;
      const monthly = monthlyEquivalent(contract);
      const existing = grouped.get(groupKey);
      if (existing) {
        existing.plannedCents += monthly;
        continue;
      }
      grouped.set(groupKey, {
        id: sid(`horizon-fixed:${groupKey}`),
        owner: contract.owner,
        year: slot.year,
        month: slot.month,
        category: contract.category,
        flow: "expense",
        entryKind: "fixed",
        recurrence,
        plannedCents: monthly,
        actualCents: 0,
        notes: null,
      });
    }
  }
  entries.push(...grouped.values());
}

function monthlyEquivalent(contract: {
  cadence: "monthly" | "quarterly" | "yearly";
  cents: number;
}): number {
  if (contract.cadence === "yearly") return Math.round(contract.cents / 12);
  if (contract.cadence === "quarterly") return Math.round(contract.cents / 3);
  return contract.cents;
}

function toBudgetRows(entries: readonly ShowcaseEntry[]): BudgetEntryRow[] {
  return entries.map((row) => ({
    id: row.id,
    year: row.year,
    month: row.month,
    category: row.category,
    flow: row.flow,
    entryKind: row.entryKind,
    recurrence: row.recurrence === "" ? null : row.recurrence,
    planned: row.plannedCents / 100,
    actual: row.actualCents / 100,
    variance: (row.actualCents - row.plannedCents) / 100,
    notes: row.notes,
    userId: row.owner,
  }));
}

function eurosToCents(value: number): number {
  return Math.round(value * 100);
}

function monthOf(year: number, month: number): Month {
  const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const key = `${year}-${String(month).padStart(2, "0")}`;
  return {
    year,
    month,
    key,
    end: `${key}-${String(endDay).padStart(2, "0")}`,
  };
}

function spendDate(month: Month, now: Date): string {
  const current =
    month.year === now.getUTCFullYear() &&
    month.month === now.getUTCMonth() + 1;
  const day = current ? Math.min(8, Math.max(1, now.getUTCDate())) : 8;
  return dateOn(month, day);
}
