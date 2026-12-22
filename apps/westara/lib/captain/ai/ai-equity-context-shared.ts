/** Client-safe xAI context — equities/ETFs only, percentages, no AUM or treasury data. */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { isBitcoinAssetClass } from "@/lib/captain/core/asset-class-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { isHoldingCashBucket } from "@/lib/captain/holdings/holding-bucket-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export const AI_EQUITY_ASSET_CLASSES = new Set<AssetClass>([
  "us_equity",
  "eu_equity",
  "etf",
]);

/** Stock/ETF rows safe to include in xAI prompts — excludes cash, BTC, and other buckets. */
export function isAiEquityFleetRow(
  row: Pick<FleetRow, "symbol" | "assetClass" | "accountType">,
): boolean {
  if (isHoldingCashBucket(row)) return false;
  if (isBitcoinAssetClass(row.assetClass)) return false;
  if (isBtcSymbol(row.symbol)) return false;
  return AI_EQUITY_ASSET_CLASSES.has(row.assetClass as AssetClass);
}

export function filterAiEquityFleetRows(rows: FleetRow[]): FleetRow[] {
  return rows.filter(isAiEquityFleetRow);
}

export type AiEquityWeightRow = {
  symbol: string;
  weightPct: number | null;
  momentumScore: number | null;
  momentumSignal: FleetRow["momentum"]["signal"];
  unrealizedPct: number | null;
  dayChangePct: number | null;
};

export function buildAiEquityWeightRows(rows: FleetRow[]): AiEquityWeightRow[] {
  const equity = filterAiEquityFleetRows(rows);
  const totalMv = equity.reduce((s, r) => s + (r.marketValue ?? 0), 0);

  return equity.map((r) => ({
    symbol: r.symbol,
    weightPct:
      totalMv > 0 && r.marketValue != null
        ? (r.marketValue / totalMv) * 100
        : null,
    momentumScore: r.momentum.score,
    momentumSignal: r.momentum.signal,
    unrealizedPct: r.unrealizedPct,
    dayChangePct: r.dayChangePct,
  }));
}

export function computeAiEquityMomentumAvg(rows: FleetRow[]): number | null {
  const scores = filterAiEquityFleetRows(rows)
    .map((r) => r.momentum.score)
    .filter((s): s is number => s != null);
  if (!scores.length) return null;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

export type AiEquityLabels = {
  weightOnly: string;
  weightOnlyNoCurrency: string;
  noPositions: string;
  suggestLog: string;
  positionsCount: string;
  avgMomentum: string;
  momentumLeader: string;
  momentumLaggard: string;
  topHoldings: string;
  topMovers: string;
  none: string;
  weight: string;
  pnl: string;
  day: string;
  momentum: string;
};

export const EN_AI_EQUITY_LABELS: AiEquityLabels = {
  weightOnly: "weight percentages only",
  weightOnlyNoCurrency: "weight percentages only — no currency amounts",
  noPositions: "No stock or ETF positions in scope.",
  suggestLog:
    "Suggest logging equity trades in Activity at /log before position-specific answers.",
  positionsCount: "Stock/ETF positions",
  avgMomentum: "Average momentum",
  momentumLeader: "Momentum leader",
  momentumLaggard: "Momentum laggard",
  topHoldings: "TOP HOLDINGS BY WEIGHT (up to {max})",
  /** Ranked by |weight% × day%| — portfolio impact proxy (no currency). */
  topMovers: "TOP DAY MOVES (ranked by |weight × day %|)",
  none: "(none)",
  weight: "weight",
  pnl: "P&L",
  day: "day",
  momentum: "momentum",
};

export function formatAiEquityHoldingLine(
  row: AiEquityWeightRow,
  labels: AiEquityLabels = EN_AI_EQUITY_LABELS,
): string {
  const parts = [`- ${row.symbol}`];
  if (row.weightPct != null) {
    parts.push(`| ${row.weightPct.toFixed(1)}% ${labels.weight}`);
  }
  if (row.unrealizedPct != null) {
    parts.push(
      `| ${labels.pnl} ${row.unrealizedPct >= 0 ? "+" : ""}${row.unrealizedPct.toFixed(1)}%`,
    );
  }
  if (row.dayChangePct != null) {
    parts.push(
      `| ${labels.day} ${row.dayChangePct >= 0 ? "+" : ""}${row.dayChangePct.toFixed(2)}%`,
    );
  }
  if (row.momentumScore != null) {
    parts.push(
      `| ${labels.momentum} ${Math.round(row.momentumScore)} (${row.momentumSignal ?? "—"})`,
    );
  }
  return parts.join(" ");
}

export type AiEquitySnapshotOptions = {
  /** Section title prefix — e.g. "EQUITIES OVERVIEW" */
  heading?: string;
  maxPositions?: number;
  /** Include top day moves (ranked by |weight × day %| when weight known). */
  includeMovers?: boolean;
  maxMovers?: number;
  labels?: AiEquityLabels;
};

/** Portfolio-impact proxy without currency: |weight% × day%|. Falls back to |day%|. */
export function aiEquityDayMoveImpactScore(
  row: Pick<AiEquityWeightRow, "weightPct" | "dayChangePct">,
): number {
  const day = row.dayChangePct;
  if (day == null || !Number.isFinite(day)) return 0;
  const weight = row.weightPct;
  if (weight != null && Number.isFinite(weight)) {
    return Math.abs(weight * day);
  }
  return Math.abs(day);
}

const DEFAULT_HEADING = "EQUITIES SNAPSHOT";
const FORBIDDEN_CONTEXT_TOKENS =
  /\b(aum|btc|bitcoin|cash|treasury|crypto|satoshis?)\b/i;

/** Assert Grok context never mentions treasury buckets or absolute portfolio totals. */
export function assertAiEquityContextSafe(context: string): void {
  if (FORBIDDEN_CONTEXT_TOKENS.test(context)) {
    throw new Error("AI equity context leaked forbidden treasury data");
  }
  if (/€|EUR|\$|USD|£|GBP/.test(context)) {
    throw new Error("AI equity context leaked currency amounts");
  }
}

export function buildAiEquitySnapshotContext(
  rows: FleetRow[],
  options: AiEquitySnapshotOptions = {},
): string {
  const heading = options.heading ?? DEFAULT_HEADING;
  const maxPositions = options.maxPositions ?? 24;
  const maxMovers = options.maxMovers ?? 6;
  const labels = options.labels ?? EN_AI_EQUITY_LABELS;
  const equity = filterAiEquityFleetRows(rows);

  if (!equity.length) {
    return [
      `${heading} (${labels.weightOnly}):`,
      labels.noPositions,
      labels.suggestLog,
    ].join("\n");
  }

  const weightRows = buildAiEquityWeightRows(rows);
  const momentumAvg = computeAiEquityMomentumAvg(rows);

  const topByWeight = [...weightRows]
    .sort((a, b) => (b.weightPct ?? 0) - (a.weightPct ?? 0))
    .slice(0, maxPositions);

  const scored = weightRows
    .filter((r) => r.momentumScore != null)
    .sort((a, b) => (b.momentumScore ?? 0) - (a.momentumScore ?? 0));

  const strongest = scored[0] ?? null;
  const weakest = scored.length > 1 ? scored[scored.length - 1] : null;

  const lines = [
    `${heading} (${labels.weightOnlyNoCurrency}):`,
    `- ${labels.positionsCount}: ${equity.length}`,
    momentumAvg != null
      ? `- ${labels.avgMomentum}: ${Math.round(momentumAvg)}/100`
      : `- ${labels.avgMomentum}: —`,
    strongest
      ? `- ${labels.momentumLeader}: ${strongest.symbol} (${Math.round(strongest.momentumScore ?? 0)}/100)`
      : null,
    weakest
      ? `- ${labels.momentumLaggard}: ${weakest.symbol} (${Math.round(weakest.momentumScore ?? 0)}/100)`
      : null,
    "",
    formatMessage(labels.topHoldings, { max: maxPositions }),
    ...topByWeight.map((row) => formatAiEquityHoldingLine(row, labels)),
  ];

  if (options.includeMovers) {
    const movers = [...weightRows]
      .filter((r) => r.dayChangePct != null && Number.isFinite(r.dayChangePct))
      .sort(
        (a, b) => aiEquityDayMoveImpactScore(b) - aiEquityDayMoveImpactScore(a),
      )
      .slice(0, maxMovers);

    lines.push("", labels.topMovers);
    if (movers.length) {
      for (const m of movers) {
        lines.push(
          `- ${m.symbol}: ${(m.dayChangePct ?? 0) >= 0 ? "+" : ""}${(m.dayChangePct ?? 0).toFixed(2)}%`,
        );
      }
    } else {
      lines.push(`- ${labels.none}`);
    }
  }

  const context = lines.filter(Boolean).join("\n");
  assertAiEquityContextSafe(context);
  return context;
}

export const AI_EQUITY_PRIVACY_RULES = [
  "Use ONLY the equity data below for position-specific facts (symbols and percentages).",
  "Never reference Bitcoin, crypto, cash, treasury, or total portfolio value.",
  "Never invent currency amounts, quantities, company names, or account names.",
] as const;
