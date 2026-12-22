/**
 * Public rows for `list_holding_lots`.
 *
 * Same Finanzwerte universe as `list_holdings` (own and joint only). Each
 * position carries open purchase lots (FIFO) plus the Unrealisiert figures
 * the Fleet page shows: cost basis, current value, and unrealised gain.
 *
 * A name that would reveal a special category is replaced. Quantity, value,
 * and lot figures stay. Joint names stay replaced.
 */

import { fleetUnrealizedPctFromCost } from "@/lib/captain/fleet/fleet-focus-shared";
import type { OpenPurchaseLot } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { roundMcpAmount } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpHouseholdAccountVisible,
} from "@/lib/captain/mcp/mcp-data-filters";
import {
  isMcpHoldingAccount,
  type McpHoldingOwnership,
  type McpHoldingSource,
  type McpHoldingSourceRow,
  mcpHoldingOwnership,
  mcpHoldingPublicName,
  mcpHoldingPublicSymbol,
  mcpHoldingSourceKind,
} from "@/lib/captain/mcp/mcp-holdings-shared";

/**
 * MCP-only helper: when an opening-balance lot stored total fiat and left
 * `buyPrice` null, derive the per-unit trade price from unit cost and fees.
 */
export function mcpOpeningLotBuyPrice(lot: {
  buyPrice: number | null;
  quantity: number;
  fees: number;
  unitCost: number | null;
}): number | null {
  if (lot.buyPrice != null && Number.isFinite(lot.buyPrice)) {
    return lot.buyPrice;
  }
  if (
    lot.unitCost == null ||
    !Number.isFinite(lot.unitCost) ||
    !Number.isFinite(lot.quantity) ||
    Math.abs(lot.quantity) <= 0
  ) {
    return null;
  }
  const fees = Number.isFinite(lot.fees) ? lot.fees : 0;
  const derived = lot.unitCost - fees / lot.quantity;
  return Number.isFinite(derived) ? derived : null;
}

export type McpHoldingLotPublic = {
  buyDate: string | null;
  quantity: number;
  /** Trade price per unit before fees, when known. */
  buyPrice: number | null;
  /** Absolute remaining fee in the lot currency. */
  fees: number;
  currency: string;
};

export type McpHoldingLotsPositionPublic = {
  id: string;
  symbol: string;
  name: string | null;
  quantity: number;
  /** Portfolio-base cost of remaining lots (Unrealisiert Einstand). */
  costBasis: number | null;
  /** Home-currency mark, same as `list_holdings` value. */
  currentValue: number | null;
  /** currentValue − costBasis when both known. */
  unrealizedGain: number | null;
  /** Percent vs costBasis, same helper as the Fleet Unrealisiert sleeve. */
  unrealizedPct: number | null;
  /** Home currency of costBasis / currentValue / unrealizedGain. */
  currency: string;
  /** Trade / book currency of the lots. */
  lotCurrency: string;
  source: McpHoldingSource;
  ownership: McpHoldingOwnership;
  lots: McpHoldingLotPublic[];
};

export type McpHoldingLotSourceRow = McpHoldingSourceRow & {
  /** Portfolio-base cost basis from the holdings row (Unrealisiert). */
  costBasisBase: number | null;
  /** Stored unrealised PnL when present; recomputed when null. */
  unrealizedPnl: number | null;
  /** Trade / book currency of the position. */
  lotCurrency: string;
  openLots: readonly OpenPurchaseLot[];
};

function publicCurrency(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() || "EUR";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e8) / 1e8;
}

function roundFee(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e8) / 1e8;
}

function projectLots(
  lots: readonly OpenPurchaseLot[],
  lotCurrency: string,
): McpHoldingLotPublic[] {
  return lots.map((lot) => {
    const rawBuy = mcpOpeningLotBuyPrice({
      buyPrice: lot.buyPrice,
      quantity: lot.quantity,
      fees: lot.fees,
      unitCost: lot.unitCost,
    });
    return {
      buyDate: lot.buyDate,
      quantity: roundQuantity(lot.quantity),
      buyPrice:
        rawBuy == null || !Number.isFinite(rawBuy)
          ? null
          : roundMcpAmount(rawBuy),
      fees: roundFee(lot.fees),
      currency: publicCurrency(lot.currency || lotCurrency),
    };
  });
}

/** Uppercase book symbols for the logbook read behind `list_holding_lots`. */
export function mcpHoldingLotQuerySymbols(
  symbols: readonly string[],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of symbols) {
    const symbol = raw.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push(symbol);
  }
  return out;
}

function comparePositions(
  a: McpHoldingLotsPositionPublic,
  b: McpHoldingLotsPositionPublic,
): number {
  if (a.ownership !== b.ownership) return a.ownership === "own" ? -1 : 1;
  const bySymbol = a.symbol.localeCompare(b.symbol);
  if (bySymbol !== 0) return bySymbol;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Visible Finanzwerte positions with open lots. Partner-private, Fonds, and
 * Sachwerte are dropped. The cap counts shown positions.
 */
export function projectMcpHoldingLots(input: {
  scope: McpHouseholdBookingScope;
  holdings: readonly McpHoldingLotSourceRow[];
  unmaskOwn?: boolean;
  limit: number;
}): {
  positions: McpHoldingLotsPositionPublic[];
  truncated: boolean;
  total: number;
} {
  const unmaskOwn = input.unmaskOwn === true;
  const lotLimit = Math.max(0, input.limit);
  let lotsTruncated = false;
  const shown: McpHoldingLotsPositionPublic[] = [];
  for (const row of input.holdings) {
    if (!isMcpHoldingAccount(row)) continue;
    if (
      !mcpHouseholdAccountVisible(
        {
          id: row.accountId,
          userId: row.userId,
          householdId: row.householdId,
          attribution: row.attribution,
          connectionStatus: row.connectionStatus,
        },
        input.scope,
      )
    ) {
      continue;
    }
    const symbol = mcpHoldingPublicSymbol({
      symbol: row.symbol,
      userId: row.userId,
      actorUserId: input.scope.actorUserId,
      attribution: row.attribution,
      unmaskOwn,
    });
    if (!symbol) continue;

    const homeCurrency = publicCurrency(row.currency);
    const lotCurrency = publicCurrency(row.lotCurrency || row.currency);
    const currentValue =
      row.value == null || !Number.isFinite(row.value)
        ? null
        : roundMcpAmount(row.value);
    const costBasis =
      row.costBasisBase == null || !Number.isFinite(row.costBasisBase)
        ? null
        : roundMcpAmount(row.costBasisBase);
    let unrealizedGain: number | null = null;
    if (row.unrealizedPnl != null && Number.isFinite(row.unrealizedPnl)) {
      unrealizedGain = roundMcpAmount(row.unrealizedPnl);
    } else if (currentValue != null && costBasis != null) {
      unrealizedGain = roundMcpAmount(currentValue - costBasis);
    }
    const unrealizedPct =
      unrealizedGain == null || costBasis == null
        ? null
        : fleetUnrealizedPctFromCost(unrealizedGain, costBasis);

    shown.push({
      id: row.id,
      symbol,
      name: mcpHoldingPublicName({
        name: row.name,
        rawName: row.rawName,
        userId: row.userId,
        actorUserId: input.scope.actorUserId,
        attribution: row.attribution,
        unmaskOwn,
      }),
      quantity: roundQuantity(row.quantity),
      costBasis,
      currentValue,
      unrealizedGain,
      unrealizedPct:
        unrealizedPct == null
          ? null
          : Math.round((unrealizedPct + Number.EPSILON) * 100) / 100,
      currency: homeCurrency,
      lotCurrency,
      source: mcpHoldingSourceKind(row),
      ownership: mcpHoldingOwnership(row.attribution),
      lots: projectLots(row.openLots.slice(0, lotLimit), lotCurrency),
    });
    if (row.openLots.length > lotLimit) lotsTruncated = true;
  }
  shown.sort(comparePositions);
  const total = shown.length;
  const limit = Math.max(0, input.limit);
  if (total <= limit) {
    return { positions: shown, truncated: lotsTruncated, total };
  }
  return {
    positions: shown.slice(0, limit),
    truncated: true,
    total,
  };
}
