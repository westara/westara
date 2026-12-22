/** Detect pulse vs deep briefing for watchlist UI chips. */

import type {
  CaptainVerdict,
  StockIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";
import { verdictTone } from "@/lib/captain/ai/ai-intelligence-shared";

export type WatchlistScanKind = "pulse" | "deep";

export function watchlistScanKind(
  result: StockIntelligenceResult | null | undefined,
): WatchlistScanKind | null {
  if (!result) return null;
  if (
    result.modelId.includes("pulse") ||
    result.riskRewardRatio.toLowerCase().includes("pulse")
  ) {
    return "pulse";
  }
  return "deep";
}

export function watchlistVerdictTone(
  verdict: CaptainVerdict | null | undefined,
) {
  if (!verdict) return "neutral" as const;
  return verdictTone(verdict);
}
