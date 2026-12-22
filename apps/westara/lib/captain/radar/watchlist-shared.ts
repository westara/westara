import type {
  CaptainVerdict,
  StockIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";

export type WatchlistMomentumSignal = "strong" | "neutral" | "weak";

export type WatchlistRow = {
  id: string;
  symbol: string;
  assetClass: string;
  notes: string | null;
  createdAt: string;
  /** Composite momentum 0–100 when a signal exists (fleet or watchlist compute). */
  momentumScore: number | null;
  momentumSignal: WatchlistMomentumSignal | null;
  /** Last deep-scan / War Room briefing timestamp (ISO). */
  lastDeepScanAt: string | null;
  lastVerdict: CaptainVerdict | null;
  lastHeadline: string | null;
  /** Full last scan for session-cache hydrate (null when never scanned). */
  lastScanResult: StockIntelligenceResult | null;
};
