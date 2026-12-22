/**
 * Stored historical FX for the Allokation 30 T column.
 * Reads fx_rates only. Never live-fetches and never uses static fallbacks.
 */
import "server-only";

import { and, gte, inArray, lte } from "drizzle-orm";

import { isFallbackFxRow } from "@/lib/captain/fx/fx-service";
import {
  FX_DB_MAX_GAP_DAYS,
  fxRatesToDisplayMap,
  normalizeCurrencyCode,
  type StoredFxRow,
} from "@/lib/captain/fx/fx-shared";
import { withServiceDb } from "@/lib/db";
import { fxRates } from "@/lib/db/domain-schema";

export type StoredFxNeed = {
  currency: string;
  date: string;
};

function isoDaysBefore(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Map of `historicalFxKey(quote, display, date)` → display units per 1 quote.
 * Empty needs skip the database. A missing rate is simply absent.
 */
export async function loadStoredFxToDisplay(
  needs: readonly StoredFxNeed[],
  displayCurrency: string,
): Promise<Map<string, number>> {
  const display = normalizeCurrencyCode(displayCurrency);
  if (!display || needs.length === 0) return new Map();

  const fromCodes = new Set<string>();
  let minDate = "9999-12-31";
  let maxDate = "0000-01-01";
  for (const need of needs) {
    const quote = normalizeCurrencyCode(need.currency);
    const date = need.date.slice(0, 10);
    if (!quote || quote === display) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    fromCodes.add(quote);
    if (date < minDate) minDate = date;
    if (date > maxDate) maxDate = date;
  }
  if (fromCodes.size === 0 || minDate > maxDate) return new Map();
  // Triangulation reads display→EUR. bestStoredRate does not invert EUR→display.
  if (display !== "EUR") {
    fromCodes.add("EUR");
    fromCodes.add(display);
  }

  const toCodes = display === "EUR" ? ["EUR"] : [display, "EUR"];
  const windowStart = isoDaysBefore(minDate, FX_DB_MAX_GAP_DAYS);
  const loaded = await withServiceDb((db) =>
    db
      .select({
        fromCurrency: fxRates.fromCurrency,
        toCurrency: fxRates.toCurrency,
        rate: fxRates.rate,
        asOfDate: fxRates.asOfDate,
        source: fxRates.source,
      })
      .from(fxRates)
      .where(
        and(
          inArray(fxRates.fromCurrency, [...fromCodes]),
          inArray(fxRates.toCurrency, toCodes),
          gte(fxRates.asOfDate, windowStart),
          lte(fxRates.asOfDate, maxDate),
        ),
      ),
  );

  const trusted: StoredFxRow[] = [];
  for (const row of loaded) {
    const rate = Number(row.rate);
    if (!Number.isFinite(rate) || !(rate > 0)) continue;
    const fromCurrency = String(row.fromCurrency).trim();
    const toCurrency = String(row.toCurrency).trim();
    if (
      isFallbackFxRow({
        fromCurrency,
        toCurrency,
        rate,
        source: row.source,
      })
    ) {
      continue;
    }
    trusted.push({
      fromCurrency,
      toCurrency,
      asOfDate: String(row.asOfDate).slice(0, 10),
      rate,
    });
  }
  return fxRatesToDisplayMap(trusted, needs, display);
}
