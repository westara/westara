/**
 * Bridge allocation **legend** labels (Klassen / categories mode).
 * Klassen shows asset classes (ETF · Aktien · Edelmetalle · Bargeld · Bitcoin · Sonstiges).
 * Listing regions stay on an optional Regionen view — never mixed in here.
 *
 * Cash in Klassen is the generic Bargeld label (rolled). Marketing previews
 * may still show short US / EU / BTC tokens when region keys appear.
 */

import { formatHoldingShortDisplayName } from "@/lib/captain/bridge/bridge-allocation-class-shared";
import type {
  BridgeAllocationDeltaWindow,
  BridgeAllocationHoldingRow,
} from "@/lib/captain/bridge/bridge-shared";

/** Cash legend: codes only — no "Cash ·" / "Bargeld ·" prefix. */
export function formatAllocationLegendCash(
  currencies: string[],
  genericLabel = "Cash",
): string {
  if (currencies.length === 0) return genericLabel;
  if (currencies.length === 1) return currencies[0] ?? genericLabel;
  if (currencies.length <= 4) {
    // EUR · USD — middle-dot matches product chrome, stays compact
    return currencies.join(" · ");
  }
  return `${genericLabel} (${currencies.length})`;
}

/** True for rolled cash or per-fiat keys (`cash:EUR`). */
export function isCashAllocationKey(key: string): boolean {
  return key === "cash" || key.startsWith("cash:");
}

/**
 * Fleet route for a Klassen slice. Holdings rows carry their own href.
 * Equities and ETFs open the investments sleeve. Fonds are report funds and
 * open their own Fonds view, not Aktien (2026-12-21).
 */
export function bridgeAllocationCategoryHref(key: string): string | null {
  if (key === "precious_metals") return "/fleet?view=equities&metal=1";
  if (key === "xbt") return "/fleet?view=xbt";
  if (key === "bitcoin") return "/fleet?view=btc";
  if (isCashAllocationKey(key)) return "/fleet?view=cash";
  if (key === "fund") return "/fleet?view=statement";
  if (
    key === "equity" ||
    key === "us_equity" ||
    key === "eu_equity" ||
    key === "etf"
  ) {
    return "/fleet?view=equities";
  }
  return null;
}

/** ISO code from `cash:EUR`, or null for generic `cash`. */
export function cashCodeFromAllocationKey(key: string): string | null {
  if (key.startsWith("cash:") && key.length > 5) {
    return key.slice(5).toUpperCase();
  }
  return null;
}

/**
 * Category legend short label.
 * Unknown keys fall back to `fallbackLabel` (full localized phrase).
 */
/**
 * Classes whose name comes from the copy, not the server. The server sends
 * English class names („Other“, „Managed“, „Funds“, „Bonds“); without this
 * the German legend showed them as they came.
 */
const TRANSLATED_CLASS_KEYS = new Set([
  "other",
  "managed",
  "fund",
  "bond",
  "etf",
  "precious_metals",
  "illiquid",
  "receivables",
]);

/** The class's name in the reader's language when the copy has one. */
export function allocationClassLabel(
  key: string,
  serverLabel: string | null | undefined,
  translate: (key: string) => string,
): string {
  if (TRANSLATED_CLASS_KEYS.has(key)) return translate(key);
  return serverLabel?.trim() || translate(key);
}

/** Read the active period's price delta from a holding or slice row. */
export function allocationChangeForWindow(
  row: {
    change7dPct?: number | null;
    change30dPct?: number | null;
    change90dPct?: number | null;
  },
  window: BridgeAllocationDeltaWindow = "30d",
): number | null {
  if (window === "7d") return row.change7dPct ?? null;
  if (window === "90d") return row.change90dPct ?? null;
  return row.change30dPct ?? null;
}

/** True when at least one row has a change to show for the active window. */
export function allocationHasChangeColumn(
  rows: readonly {
    change7dPct?: number | null;
    change30dPct?: number | null;
    change90dPct?: number | null;
  }[],
  window: BridgeAllocationDeltaWindow = "30d",
): boolean {
  return rows.some((row) => {
    const value = allocationChangeForWindow(row, window);
    return value != null && Number.isFinite(value) && value !== 0;
  });
}

export function formatAllocationLegendLabel(
  key: string,
  options: {
    cashCurrencies?: string[] | null;
    cashGeneric?: string;
    /** Full localized label when no short code exists (e.g. other). */
    fallbackLabel: string;
    /** Klassen equity bucket, e.g. "Aktien". Omitted → "Equities". */
    equityLabel?: string;
    /** Regionen / legacy, e.g. "US Aktien". Omitted → "US". */
    usEquityLabel?: string;
    /** Regionen / legacy, e.g. "EU Aktien". Omitted → "EU". */
    euEquityLabel?: string;
    /** Product legend, e.g. "Bitcoin BTC". Omitted → "BTC". */
    bitcoinLabel?: string;
    /** Blake2b sleeve. Omitted → "Bitcoin XBT". */
    xbtLabel?: string;
    /** Quoted certificates, e.g. "Edelmetalle". Omitted → fallbackLabel. */
    preciousMetalsLabel?: string;
  },
): string {
  const cashCode = cashCodeFromAllocationKey(key);
  if (cashCode) return cashCode;

  switch (key) {
    case "equity":
      return options.equityLabel?.trim() || "Equities";
    case "us_equity":
      return options.usEquityLabel?.trim() || "US";
    case "eu_equity":
      return options.euEquityLabel?.trim() || "EU";
    case "bitcoin":
      return options.bitcoinLabel?.trim() || "BTC";
    case "xbt":
      return options.xbtLabel?.trim() || "Bitcoin XBT";
    case "etf":
      return "ETF";
    case "precious_metals":
      return options.preciousMetalsLabel?.trim() || options.fallbackLabel;
    case "cash":
      // Klassen rolls cash — prefer the generic Bargeld label over ISO codes.
      return (
        options.cashGeneric?.trim() ||
        formatAllocationLegendCash(
          options.cashCurrencies ?? [],
          options.cashGeneric ?? "Cash",
        )
      );
    default:
      return options.fallbackLabel;
  }
}

/**
 * Holdings legend: muted ticker plus a short clean name.
 * “TSLA · Tesla” — skip the name when empty or identical to the ticker.
 * Phone keeps ticker; rest is the short name (no ALL-CAPS legal wrap).
 */
export function formatHoldingLegendParts(
  symbol: string,
  name: string | null | undefined,
): { ticker: string; rest: string | null } {
  const ticker = symbol.trim();
  const shortName = formatHoldingShortDisplayName(name);
  if (!shortName || shortName.toUpperCase() === ticker.toUpperCase()) {
    return { ticker, rest: null };
  }
  return { ticker, rest: shortName };
}

export function formatHoldingLegendLabel(
  symbol: string,
  name: string | null | undefined,
): string {
  const { ticker, rest } = formatHoldingLegendParts(symbol, name);
  return rest ? `${ticker} · ${rest}` : ticker;
}

/** Vermögen dashboard: 8 top positions + „Sonstige“ = 9 rows filling the card cleanly beside the donut. */
export const BRIDGE_ALLOCATION_LEAN_TOP = 8;

/** A 7d / 30d move worth a colour pill on the dashboard (percent points, either way). */
export const BRIDGE_ALLOCATION_CHIP_MIN_PCT = 5;

/** A 90d move worth a colour pill on the dashboard (percent points, either way). */
export const BRIDGE_ALLOCATION_CHIP_MIN_PCT_90D = 10;

/**
 * The eight largest positions, the rest folded into one „Sonstige (n)“ row
 * with their value and share. Rows arrive largest first with any existing
 * „Other“ row last; up to eight positions come back unchanged.
 */
export function leanAllocationHoldings(
  rows: readonly BridgeAllocationHoldingRow[],
  top = BRIDGE_ALLOCATION_LEAN_TOP,
): BridgeAllocationHoldingRow[] {
  const positions = rows.filter((row) => row.kind !== "other");
  const other = rows.find((row) => row.kind === "other") ?? null;
  if (positions.length <= top || (!other && positions.length === top + 1)) {
    return [...rows];
  }
  const kept = positions.slice(0, top);
  const folded = positions.slice(top);
  const otherCount =
    folded.length + (other ? Math.max(other.otherCount ?? 1, 1) : 0);
  return [
    ...kept,
    {
      key: other?.key ?? "other",
      symbol: other?.symbol ?? "Other",
      name: null,
      value: folded.reduce((sum, row) => sum + row.value, other?.value ?? 0),
      pct: folded.reduce((sum, row) => sum + row.pct, other?.pct ?? 0),
      href: other?.href ?? "/fleet",
      kind: "other",
      otherCount,
      change7dPct: null,
      change30dPct: null,
      change90dPct: null,
    },
  ];
}

/** True when a move is large enough to earn a semantic colour pill. */
export function allocationChangeIsNotable(
  change: number | null | undefined,
  window: BridgeAllocationDeltaWindow = "30d",
): boolean {
  const floor =
    window === "90d"
      ? BRIDGE_ALLOCATION_CHIP_MIN_PCT_90D
      : BRIDGE_ALLOCATION_CHIP_MIN_PCT;
  return change != null && Number.isFinite(change) && Math.abs(change) >= floor;
}
