/**
 * Parity map: fleet table “full” columns ↔ position detail sheet surfaces.
 * Pure — Vitest + product docs; keep in sync when sheet fields change.
 */

import { formatEur } from "@/lib/captain/core/formatters";
import type { FleetTableColumnId } from "@/lib/captain/fleet/fleet-table-shared";
import { FLEET_TABLE_COLUMN_ORDER } from "@/lib/captain/fleet/fleet-table-shared";

/** Where a full-table column is represented on the equity position sheet. */
export type FleetSheetFieldSurface =
  | "header"
  | "snapshot"
  | "chart"
  | "momentum"
  | "fundamentals"
  | "notes"
  | "missing";

/**
 * Full preset column → primary sheet surface.
 * `missing` means not yet first-class on the sheet (should stay empty).
 */
export const FLEET_FULL_COLUMN_SHEET_SURFACE: Record<
  FleetTableColumnId,
  FleetSheetFieldSurface
> = {
  symbol: "header",
  priceListing: "header",
  name: "header",
  accountName: "header",
  momentum: "momentum",
  sparkline: "chart",
  lastPurchaseDate: "snapshot",
  quantity: "snapshot",
  avgCost: "snapshot",
  lastPrice: "snapshot",
  dayChangePct: "snapshot",
  sharePnl: "snapshot",
  costBasis: "snapshot",
  marketValue: "snapshot",
  unrealizedPnl: "snapshot",
  unrealizedPct: "snapshot",
  weightPct: "snapshot",
  roic: "fundamentals",
  ev: "fundamentals",
  ebitda: "fundamentals",
  notes: "notes",
};

/** Columns that must not be `missing` for product parity with Alle Spalten. */
export const FLEET_SHEET_REQUIRED_FULL_COLUMNS: readonly FleetTableColumnId[] =
  FLEET_TABLE_COLUMN_ORDER.filter(
    (id) => FLEET_FULL_COLUMN_SHEET_SURFACE[id] !== "missing",
  );

export type FleetTableMetricChip = {
  id: "ev" | "ebitda";
  label: string;
  value: string;
};

/**
 * Absolute EV / EBITDA chips from the fleet row (table Alle Spalten parity).
 * Shown whenever the row has finite non-zero values — independent of the
 * fundamentals strip (which uses different ratio-style metrics).
 */
export function buildFleetTableMetricFallbackChips(params: {
  ev: number | null | undefined;
  ebitda: number | null | undefined;
  evLabel: string;
  ebitdaLabel: string;
  formatLocale?: string;
}): FleetTableMetricChip[] {
  const chips: FleetTableMetricChip[] = [];
  if (params.ev != null && Number.isFinite(params.ev) && params.ev !== 0) {
    chips.push({
      id: "ev",
      label: params.evLabel,
      value: formatEur(params.ev, false, params.formatLocale),
    });
  }
  if (
    params.ebitda != null &&
    Number.isFinite(params.ebitda) &&
    params.ebitda !== 0
  ) {
    chips.push({
      id: "ebitda",
      label: params.ebitdaLabel,
      value: formatEur(params.ebitda, false, params.formatLocale),
    });
  }
  return chips;
}
