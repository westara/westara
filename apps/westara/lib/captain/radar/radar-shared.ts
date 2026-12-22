/** Client-safe radar types and utilities — no database imports. */

import {
  isBtcAccountType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { isBridgeCashHolding } from "@/lib/captain/bridge/bridge-shared";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { isBitcoinAssetClass } from "@/lib/captain/core/asset-class-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Daily bars required for MACD(12,26,9) momentum compute. */
export const RADAR_MOMENTUM_MIN_HISTORY_DAYS = 35;

export type MomentumSignalKind = "strong" | "neutral" | "weak";

export type RadarScanRow = {
  id: string;
  symbol: string;
  name: string | null;
  accountId: string;
  accountName: string;
  accountColor: string | null;
  accountType?: string | null;
  assetClass: string;
  marketValue: number | null;
  weightPct: number | null;
  compositeScore: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  strength52w: number | null;
  signal: MomentumSignalKind | null;
  computedAt: string | null;
  /** Cached daily bars in price_history for this symbol. */
  historyDays: number;
  /** True when history is below RADAR_MOMENTUM_MIN_HISTORY_DAYS. */
  needsHistory: boolean;
  /** Miner diverging from BTC momentum */
  minerFlip?: boolean;
};

export type RadarScanMeta = {
  hasFleetData: boolean;
  lastScanAt: string | null;
  totalAum: number;
  scannedCount: number;
  scoredCount: number;
  pendingCount: number;
  strongCount: number;
  neutralCount: number;
  weakCount: number;
  avgScore: number | null;
};

export type RadarScanStatus = {
  scanning: boolean;
  scoredCount: number;
  totalCount: number;
  skippedCount?: number;
};

/** Subtle column header hint for the composite score — default EN for tests. */
export const RADAR_SCORE_COLUMN_TOOLTIP =
  "Composite 0–100 from RSI (14), MACD momentum, and 52-week strength. Strong ≥70 · Neutral 40–69 · Weak <40.";

export type RadarScanFormatCopy = {
  lastScanNever: string;
  phaseNoFleet: string;
  phaseScored: string;
  phaseScoredWithAvg: string;
  badgeScanning: string;
  badgeScanningProgress: string;
  badgeScored: string;
  pendingHistoryZero: string;
  pendingHistoryPartial: string;
};

export const DEFAULT_RADAR_SCAN_FORMAT_COPY: RadarScanFormatCopy = {
  lastScanNever: "Never",
  phaseNoFleet: "No fleet",
  phaseScored: "{scored}/{scanned} scored",
  phaseScoredWithAvg: "{scored}/{scanned} scored · avg {avg}",
  badgeScanning: "Scanning…",
  badgeScanningProgress: "Scanning… {scored}/{total}",
  badgeScored: "{scored}/{total} scored",
  pendingHistoryZero: "Waiting for {minDays} days of data — rescanning soon",
  pendingHistoryPartial:
    "Waiting for {minDays} days of data — {historyDays}/{minDays} bars · rescanning soon",
};

export function formatRadarScanTabBadge(
  status: RadarScanStatus,
  copy: RadarScanFormatCopy = DEFAULT_RADAR_SCAN_FORMAT_COPY,
): string | null {
  if (!status.totalCount) return null;
  if (status.scanning) {
    return status.scoredCount > 0
      ? formatMessage(copy.badgeScanningProgress, {
          scored: status.scoredCount,
          total: status.totalCount,
        })
      : copy.badgeScanning;
  }
  return formatMessage(copy.badgeScored, {
    scored: status.scoredCount,
    total: status.totalCount,
  });
}

export function formatRadarPhaseLabel(
  meta: Pick<RadarScanMeta, "scannedCount" | "scoredCount" | "avgScore">,
  copy: RadarScanFormatCopy = DEFAULT_RADAR_SCAN_FORMAT_COPY,
): string {
  if (meta.scannedCount <= 0) return copy.phaseNoFleet;
  const base = formatMessage(copy.phaseScored, {
    scored: meta.scoredCount,
    scanned: meta.scannedCount,
  });
  if (meta.avgScore == null) return base;
  return formatMessage(copy.phaseScoredWithAvg, {
    scored: meta.scoredCount,
    scanned: meta.scannedCount,
    avg: Math.round(meta.avgScore),
  });
}

export function formatRadarLastScanLabel(
  lastScanAt: string | null,
  locale = "de-DE",
  neverLabel = DEFAULT_RADAR_SCAN_FORMAT_COPY.lastScanNever,
): string {
  if (!lastScanAt) return neverLabel;
  const date = new Date(lastScanAt);
  if (Number.isNaN(date.getTime())) return neverLabel;
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function radarPendingHistoryMessage(
  historyDays: number,
  minDays = RADAR_MOMENTUM_MIN_HISTORY_DAYS,
  copy: RadarScanFormatCopy = DEFAULT_RADAR_SCAN_FORMAT_COPY,
): string {
  if (historyDays <= 0) {
    return formatMessage(copy.pendingHistoryZero, { minDays });
  }
  return formatMessage(copy.pendingHistoryPartial, {
    minDays,
    historyDays,
  });
}

export function isRadarRowPending(
  row: Pick<RadarScanRow, "compositeScore" | "needsHistory">,
): boolean {
  return row.compositeScore == null || row.needsHistory;
}

export type RadarHoldingRef = {
  symbol: string;
  assetClass: string;
  accountType?: string | null;
};

/** Equities-only holdings for Radar — excludes cash and BTC treasury rows/accounts. */
export function isRadarEquityHolding(row: RadarHoldingRef): boolean {
  if (isBridgeCashHolding(row)) return false;
  if (isBitcoinAssetClass(row.assetClass)) return false;
  if (isBtcSymbol(row.symbol)) return false;
  if (isCashAccountType(row.accountType ?? undefined)) return false;
  // Credit cards are a liability, never investable.
  if (row.accountType === "credit_card") return false;
  if (isBtcAccountType(row.accountType ?? undefined)) return false;
  return true;
}

export type RadarPageData = {
  rows: RadarScanRow[];
  accounts: {
    id: string;
    name: string;
    color: string | null;
    accountType?: string | null;
  }[];
  meta: RadarScanMeta;
};
