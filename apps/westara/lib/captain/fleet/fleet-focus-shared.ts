/** Focus holdings glance — stacked identity / value / mark helpers. */

import { displayCfdBookSymbol } from "@/lib/captain/bridge/treasury-shared";
import {
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { estimateSleeveRowDayChange } from "@/lib/captain/fleet/fleet-day-change-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { companyNameHintForSymbol } from "@/lib/captain/pricing/wkn-ticker-shared";

export type FleetMoveWhisperParts = {
  amount: number | null;
  pct: number | null;
};

function isFiniteNumber(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value);
}

function distinctFromTicker(
  label: string | null | undefined,
  symbol: string,
): string | null {
  const name = label?.trim();
  if (!name) return null;
  const ticker = symbol.trim().toUpperCase();
  if (!ticker) return name;
  if (name.toUpperCase() === ticker) return null;
  if (name.toUpperCase() === displayCfdBookSymbol(symbol).toUpperCase()) {
    return null;
  }
  return name;
}

/**
 * Company name under the nickname. Omit when empty or the same as the ticker
 * so Focus never double-prints QCOM / QCOM. Fall back to the WKN catalog
 * when the holding label is missing or is just the ticker (YPF / YPF).
 */
export function fleetNicknameNameWhisper(
  row: Pick<FleetRow, "symbol" | "name">,
): string | null {
  return (
    distinctFromTicker(row.name, row.symbol) ??
    distinctFromTicker(companyNameHintForSymbol(row.symbol), row.symbol)
  );
}

export function fleetRowSincePurchaseMove(
  row: Pick<FleetRow, "unrealizedPnl" | "unrealizedPct">,
): FleetMoveWhisperParts {
  return {
    amount: isFiniteNumber(row.unrealizedPnl) ? row.unrealizedPnl : null,
    pct: isFiniteNumber(row.unrealizedPct) ? row.unrealizedPct : null,
  };
}

export function fleetRowDayMove(
  row: Pick<FleetRow, "marketValue" | "dayChangePct">,
): FleetMoveWhisperParts {
  return {
    amount: estimateSleeveRowDayChange(row),
    pct: isFiniteNumber(row.dayChangePct) ? row.dayChangePct : null,
  };
}

/** Phone list: hide Tag when every visible row has no fresh day move. */
export function fleetMobileDayChangeUnavailable(
  rows: ReadonlyArray<Pick<FleetRow, "marketValue" | "dayChangePct">>,
): boolean {
  return (
    rows.length > 0 &&
    rows.every((row) => {
      const dayMove = fleetRowDayMove(row);
      return dayMove.amount == null && dayMove.pct == null;
    })
  );
}

/** Signed € · % on one line. Null when neither part is a real mark. */
export function formatFleetMoveWhisper(
  input: FleetMoveWhisperParts & { currency: string },
  formatLocale: string,
): string | null {
  const hasAmount = isFiniteNumber(input.amount);
  const hasPct = isFiniteNumber(input.pct);
  if (!hasAmount && !hasPct) return null;

  const parts: string[] = [];
  if (hasAmount) {
    parts.push(formatSignedMoney(input.amount, input.currency, formatLocale));
  }
  if (hasPct) {
    parts.push(formatSignedPct(input.pct, formatLocale));
  }
  return parts.join(" · ");
}

/** Color the whisper from the euro move, then the %. */
export function fleetMoveToneValue(
  input: FleetMoveWhisperParts,
): number | null {
  if (isFiniteNumber(input.amount)) return input.amount;
  if (isFiniteNumber(input.pct)) return input.pct;
  return null;
}

/** Sleeve / footer % vs cost (same basis as row unrealizedPct). */
export function fleetUnrealizedPctFromCost(
  unrealizedPnl: number,
  costBasis: number,
): number | null {
  if (!Number.isFinite(unrealizedPnl) || !Number.isFinite(costBasis)) {
    return null;
  }
  if (costBasis === 0) return null;
  return (unrealizedPnl / costBasis) * 100;
}

export type FleetSleeveCostSummary = {
  unrealizedPnl: number;
  costBasis: number;
  unrealizedPct: number | null;
};

/**
 * Aktien / BTC header P&L. Omit when the sleeve has neither a cost nor an
 * open gain or loss. Bargeld uses fleetCashFxValueChange instead.
 */
export function fleetSleeveCostSummary(
  unrealizedPnl: number | null | undefined,
  costBasis: number | null | undefined,
): FleetSleeveCostSummary | null {
  if (unrealizedPnl == null || !Number.isFinite(unrealizedPnl)) return null;
  const cost = costBasis != null && Number.isFinite(costBasis) ? costBasis : 0;
  if (cost <= 0 && unrealizedPnl === 0) return null;
  return {
    unrealizedPnl,
    costBasis: cost,
    unrealizedPct: fleetUnrealizedPctFromCost(unrealizedPnl, cost),
  };
}

export type CashFxValueRow = {
  currency: string;
  marketValue: number | null;
  costBasis: number | null;
  unrealizedPnl: number | null;
};

/**
 * Book-currency change of foreign cash versus the rate it was booked at.
 * Base-currency cash is skipped. Foreign gaps are summed first. The total
 * is hidden under half a unit in the portfolio currency, because the sleeve
 * prints whole units. A single 0.40 gap stays hidden; two of them print.
 */
export function fleetCashFxValueChange(
  rows: readonly CashFxValueRow[],
  baseCurrency: string,
): { unrealizedPnl: number; unrealizedPct: number | null } | null {
  const base = baseCurrency.trim().toUpperCase();
  let pnl = 0;
  let cost = 0;
  for (const row of rows) {
    const currency = row.currency.trim().toUpperCase();
    if (!currency || currency === base) continue;
    const marketValue = row.marketValue ?? 0;
    const basis = row.costBasis ?? 0;
    const rowPnl =
      row.unrealizedPnl != null && Number.isFinite(row.unrealizedPnl)
        ? row.unrealizedPnl
        : marketValue - basis;
    if (!Number.isFinite(rowPnl)) continue;
    pnl += rowPnl;
    if (basis > 0) cost += basis;
  }
  if (Math.abs(pnl) < 0.5) return null;
  return {
    unrealizedPnl: pnl,
    unrealizedPct: fleetUnrealizedPctFromCost(pnl, cost),
  };
}
