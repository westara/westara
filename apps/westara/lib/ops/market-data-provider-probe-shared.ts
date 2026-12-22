/**
 * Client-safe types + labels for Ops market-data provider probes.
 * Never includes API keys or raw vendor payloads.
 */

export type OpsMarketDataProbeProviderId =
  | "yahoo_eu"
  | "yahoo_us"
  | "polygon"
  | "finnhub"
  | "alpha_vantage"
  | "coingecko";

export type OpsMarketDataProbeStatus =
  | "ok"
  | "failed"
  | "skipped"
  | "rate_limited";

export type OpsMarketDataProbeResult = {
  provider: OpsMarketDataProbeProviderId;
  label: string;
  /** Whether a platform key is configured (Yahoo/CG free always true for capability). */
  configured: boolean;
  status: OpsMarketDataProbeStatus;
  /** Symbol used for the live probe (null when skipped). */
  symbol: string | null;
  /** EUR mark when status is ok — never a secret. */
  priceEur: number | null;
  changePct: number | null;
  source: string | null;
  latencyMs: number;
  /** Safe operator message — no keys, no tokens. */
  detail: string | null;
};

export type OpsMarketDataProbeReport = {
  generatedAt: string;
  results: OpsMarketDataProbeResult[];
  summary: {
    ok: number;
    failed: number;
    skipped: number;
    rateLimited: number;
    stocksPathHealthy: boolean;
    bitcoinPathHealthy: boolean;
  };
};

export const OPS_MARKET_DATA_PROBE_STOCK_PROVIDERS: readonly OpsMarketDataProbeProviderId[] =
  ["yahoo_eu", "yahoo_us", "polygon", "finnhub", "alpha_vantage"] as const;

export function opsMarketDataProbeStatusLabel(
  status: OpsMarketDataProbeStatus,
): string {
  switch (status) {
    case "ok":
      return "OK";
    case "failed":
      return "Failed";
    case "skipped":
      return "Skipped";
    case "rate_limited":
      return "Rate limited";
    default:
      return status;
  }
}

export function summarizeOpsMarketDataProbe(
  results: OpsMarketDataProbeResult[],
): OpsMarketDataProbeReport["summary"] {
  let ok = 0;
  let failed = 0;
  let skipped = 0;
  let rateLimited = 0;

  for (const row of results) {
    switch (row.status) {
      case "ok":
        ok += 1;
        break;
      case "failed":
        failed += 1;
        break;
      case "skipped":
        skipped += 1;
        break;
      case "rate_limited":
        rateLimited += 1;
        break;
      default:
        break;
    }
  }

  const stocksPathHealthy = results.some(
    (r) =>
      OPS_MARKET_DATA_PROBE_STOCK_PROVIDERS.includes(r.provider) &&
      r.status === "ok",
  );
  const bitcoinPathHealthy = results.some(
    (r) => r.provider === "coingecko" && r.status === "ok",
  );

  return {
    ok,
    failed,
    skipped,
    rateLimited,
    stocksPathHealthy,
    bitcoinPathHealthy,
  };
}

export function buildOpsMarketDataProbeReport(
  results: OpsMarketDataProbeResult[],
  generatedAt: string = new Date().toISOString(),
): OpsMarketDataProbeReport {
  return {
    generatedAt,
    results,
    summary: summarizeOpsMarketDataProbe(results),
  };
}
