/**
 * Cent and date helpers for the Familie Sommer book (full-year 2026).
 * Same inputs always return the same cents.
 */

import { demoId } from "@/fixtures/demo/ids";

import { eurToCents, type ShowcasePersonKey } from "./showcase-tenant-config";
import type { ShowcaseAccount } from "./showcase-tenant-types";

export type Month = { year: number; month: number; key: string; end: string };

export const NON_CONSUMPTION = new Set(["Account transfer", "Savings"]);

export function sid(key: string): string {
  return demoId(`showcase:${key}`);
}

export function cents(value: number): number {
  return eurToCents(value);
}

/** Full calendar year 2026: 2026-01 through 2026-12. */
export function months(): Month[] {
  const out: Month[] = [];
  const year = 2026;
  for (let month = 1; month <= 12; month += 1) {
    const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    out.push({
      year,
      month,
      key: `${year}-${String(month).padStart(2, "0")}`,
      end: `${year}-${String(month).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`,
    });
  }
  return out;
}

export function dateOn(month: Month, day: number): string {
  const last = Number(month.end.slice(-2));
  const clamped = Math.min(Math.max(day, 1), last);
  return `${month.key}-${String(clamped).padStart(2, "0")}`;
}

/**
 * Non-banking holiday on a fixed calendar date, year-independent.
 * Only 1 January for now: the seeded book never needs more, and adding
 * movable holidays (Easter) would move seeded 2026 dates.
 */
export function isBankHoliday(isoDate: string): boolean {
  return isoDate.slice(5) === "01-01";
}

/**
 * Nearest weekday on or after `day` (or on/before when direction is "prev").
 * Keeps German payroll and standing-order debits on realistic banking days,
 * which naturally shifts calendar posting dates from month to month.
 */
export function businessDay(
  month: Month,
  day: number,
  direction: "next" | "prev" = "next",
): number {
  const last = Number(month.end.slice(-2));
  let d = Math.min(Math.max(day, 1), last);
  for (let step = 0; step < 5; step += 1) {
    const dow = new Date(Date.UTC(month.year, month.month - 1, d)).getUTCDay();
    const holiday = isBankHoliday(`${month.key}-${String(d).padStart(2, "0")}`);
    if (dow !== 0 && dow !== 6 && !holiday) return d;
    d = direction === "next" ? Math.min(last, d + 1) : Math.max(1, d - 1);
  }
  return d;
}

/** First banking day of the month: not a weekend, not a bank holiday. */
export function firstBankingDay(month: Month): number {
  return businessDay(month, 1, "next");
}

export function allocateCents(
  weights: readonly { key: string; weight: number }[],
  target: number,
): Map<string, number> {
  const sum = weights.reduce((total, row) => total + row.weight, 0);
  const rows = weights.map((row) => {
    const exact = (row.weight * target) / sum;
    const floor = Math.floor(exact);
    return { key: row.key, floor, frac: exact - floor };
  });
  let left = target - rows.reduce((total, row) => total + row.floor, 0);
  const order = [...rows].sort(
    (a, b) => b.frac - a.frac || a.key.localeCompare(b.key),
  );
  const extra = new Set<string>();
  for (const row of order) {
    if (left <= 0) break;
    extra.add(row.key);
    left -= 1;
  }
  return new Map(
    rows.map((row) => [row.key, row.floor + (extra.has(row.key) ? 1 : 0)]),
  );
}

export function fitQtyPrice(
  valueCents: number,
  approxQty: number,
): { qty: number; price: number } {
  const center = Math.max(1, Math.round(approxQty * 10000));
  for (let delta = 0; delta < 8000; delta += 1) {
    for (const qtyMilli of [center + delta, center - delta]) {
      if (qtyMilli <= 0) continue;
      const qty = qtyMilli / 10000;
      const price = Number(((valueCents * 100) / qtyMilli).toFixed(6));
      if (Math.round(qty * price * 100) === valueCents) return { qty, price };
    }
  }
  throw new Error(`Showcase could not price ${valueCents} cents`);
}

export function splitCents(
  total: number,
  parts: number,
  salt: number,
): number[] {
  if (total <= 0 || parts <= 0) return [];
  const count = Math.min(parts, total);
  const weights: number[] = [];
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    const weight = 3 + ((salt + i * 5) % 7);
    weights.push(weight);
    sum += weight;
  }
  const out: number[] = [];
  let used = 0;
  for (let i = 0; i < count; i += 1) {
    if (i === count - 1) {
      out.push(total - used);
    } else {
      const share = Math.max(1, Math.floor((total * (weights[i] ?? 1)) / sum));
      const capped = Math.min(share, total - used - (count - i - 1));
      out.push(capped);
      used += capped;
    }
  }
  return out.filter((value) => value > 0);
}

export function ownerOf(
  accounts: readonly ShowcaseAccount[],
  key: string,
): ShowcasePersonKey {
  const account = accounts.find((row) => row.key === key);
  if (!account) throw new Error(`Showcase account ${key} is missing`);
  return account.owner;
}
