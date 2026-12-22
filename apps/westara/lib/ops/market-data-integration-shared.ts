/** Client-safe platform market-data wiring for Ops — no secrets. */

import {
  ALPHA_VANTAGE_CONSOLE_URL,
  COINGECKO_CONSOLE_URL,
  FINNHUB_CONSOLE_URL,
  POLYGON_CONSOLE_URL,
  ROIC_CONSOLE_URL,
} from "@/lib/captain/integrations/pricing-integration-shared";
import { isPriceCacheE2eStub } from "@/lib/captain/pricing/price-cache-source-shared";
import {
  PRICE_CACHE_HEALTH_STALE_MINUTES,
  PRICE_REFRESH_MARKET_HOUR_END,
  PRICE_REFRESH_MARKET_HOUR_START,
  PRICE_REFRESH_MARKET_TIME_ZONE,
  PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS,
} from "@/lib/captain/pricing/price-refresh-schedule-shared";
import {
  cronRunSucceeded,
  formatCronRunDetail,
} from "@/lib/cron/cron-run-audit-shared";
import {
  type OpsXbtReferenceStatus,
  opsPriceCronXbtNote,
} from "@/lib/ops/market-data-xbt-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type OpsMarketDataConsoleLink = {
  label: string;
  href: string;
};

/** Provider priority for equities chain / operator guidance. */
export type OpsMarketDataProviderTier = "primary" | "fallback" | "optional";

export type OpsMarketDataProviderFlag = {
  configured: boolean;
  label: string;
  envVar: string;
  role: string;
  /** Where operators create / rotate the key. */
  dashboardUrl: string;
  tier: OpsMarketDataProviderTier;
};

export type OpsMarketDataReadiness = "live" | "partial" | "not_provisioned";

export type OpsMarketDataCacheStats = {
  totalSymbols: number;
  freshCount: number;
  staleCount: number;
  /**
   * Rows written by E2E quote stubs (`source=e2e_stub`) — excluded from
   * fresh/stale operational counts but listed in cacheSources.
   */
  testStubCount?: number;
};

/** True when a price_cache row is an E2E fixture, not a live vendor mark. */
export function isOpsPriceCacheTestStub(
  source: string | null | undefined,
): boolean {
  return isPriceCacheE2eStub(source);
}

/** Counts of price_cache.source values (what actually wrote last marks). */
export type OpsMarketDataSourceCount = {
  source: string;
  count: number;
};

export type OpsMarketDataIntegrationReport = {
  generatedAt: string;
  deploymentMode: "saas" | "sovereign";
  /** SaaS always true for “platform owns keys”; sovereign may allow captain BYOK. */
  captainKeysBlocked: boolean;
  polygonConfigured: boolean;
  finnhubConfigured: boolean;
  coingeckoConfigured: boolean;
  alphaVantageConfigured: boolean;
  /** Optional preferred fundamentals vendor. */
  roicConfigured: boolean;
  /**
   * Equities can mark via Yahoo without paid keys.
   * Always true while the free Yahoo path is available.
   */
  stocksReady: boolean;
  /**
   * At least one paid equity env key is set (Polygon / Finnhub / Alpha Vantage).
   * False = Yahoo free path only — still stocksReady.
   */
  paidEquityConfigured: boolean;
  /** CoinGecko free tier works without a key. */
  bitcoinReady: boolean;
  /**
   * Thin Fleet position fundamentals available when ROIC or Finnhub is set.
   * Quotes work without this — fundamentals strip simply stays empty.
   */
  fundamentalsReady: boolean;
  readiness: OpsMarketDataReadiness;
  stocksChain: string[];
  fundamentalsChain: string[];
  lastRefreshAt: string | null;
  cache: OpsMarketDataCacheStats;
  /** Global price_cache rows grouped by vendor source label. */
  cacheSources: OpsMarketDataSourceCount[];
  /** Global fundamentals_cache (24h TTL). */
  fundamentalsCache: OpsMarketDataCacheStats;
  /** Quote / price providers. */
  providers: OpsMarketDataProviderFlag[];
  /** Fundamentals-only vendors (ROIC preferred; Finnhub doubles as quote fallback). */
  fundamentalProviders: OpsMarketDataProviderFlag[];
  /** Provider consoles — create keys here, then set in Vercel env. */
  consoleLinks: OpsMarketDataConsoleLink[];
  /** Newest live vendor mark age (excludes e2e stubs). */
  newestMarkAgeMinutes: number | null;
  priceCacheStaleForHealth: boolean;
  marketActiveNow: boolean;
  marketWindow: {
    timeZone: string;
    hourStart: number;
    hourEnd: number;
    offHoursMaxAgeMinutes: number;
  };
  /** Dominant live cache source (stubs excluded). */
  servedBy: string | null;
  lastPriceCron: OpsMarketDataCronRun | null;
  recentPriceCrons: OpsMarketDataCronRun[];
  tips: OpsMarketDataTip[];
  /** BLAKE2b XBT (`BTCB2`). Separate from `bitcoinReady`, which is CoinGecko. */
  xbt: OpsXbtReferenceStatus;
};

export type OpsMarketDataCronRun = {
  at: string;
  ok: boolean | null;
  skipped: boolean;
  detail: string;
  reason: string | null;
  shard: number | null;
  shards: number | null;
};

export type OpsMarketDataTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
  href?: string;
  cta?: string;
};

export function minutesSinceIso(
  iso: string | null | undefined,
  nowMs: number,
): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t) || t > nowMs) return null;
  return Math.round((nowMs - t) / 60_000);
}

export function defaultMarketDataWindow(): OpsMarketDataIntegrationReport["marketWindow"] {
  return {
    timeZone: PRICE_REFRESH_MARKET_TIME_ZONE,
    hourStart: PRICE_REFRESH_MARKET_HOUR_START,
    hourEnd: PRICE_REFRESH_MARKET_HOUR_END,
    offHoursMaxAgeMinutes: Math.round(
      PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS / 60_000,
    ),
  };
}

export function dominantLiveCacheSource(
  sources: readonly OpsMarketDataSourceCount[],
): string | null {
  const live = sources.filter(
    (row) =>
      !isOpsPriceCacheTestStub(row.source) &&
      row.source !== "unknown" &&
      row.count > 0,
  );
  return live[0]?.source ?? null;
}

export function parseOpsPriceCronRun(input: {
  createdAt: Date | string;
  metadata: unknown;
}): OpsMarketDataCronRun {
  const at =
    input.createdAt instanceof Date
      ? input.createdAt.toISOString()
      : new Date(input.createdAt).toISOString();
  const meta =
    input.metadata && typeof input.metadata === "object"
      ? (input.metadata as Record<string, unknown>)
      : {};
  const shard = typeof meta.shard === "number" ? meta.shard : null;
  const shards = typeof meta.shards === "number" ? meta.shards : null;
  const reason = typeof meta.reason === "string" ? meta.reason : null;
  const baseDetail = formatCronRunDetail(input.metadata);
  const xbtNote = opsPriceCronXbtNote(meta.failedSymbols);
  const detail =
    xbtNote && !baseDetail.includes(xbtNote)
      ? `${baseDetail} · ${xbtNote}`
      : baseDetail;
  return {
    at,
    ok: cronRunSucceeded(input.metadata),
    skipped: meta.skipped === true,
    detail,
    reason,
    shard,
    shards,
  };
}

export function sortMarketDataTips(
  tips: readonly OpsMarketDataTip[],
): OpsMarketDataTip[] {
  const rank = { action: 0, warn: 1, info: 2 };
  return [...tips].sort((a, b) => {
    const d = rank[a.severity] - rank[b.severity];
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}

export function pickMarketDataNextAction(
  tips: readonly OpsMarketDataTip[],
): OpsMarketDataTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function marketDataReadinessStatus(
  readiness: OpsMarketDataReadiness,
): OpsHealthStatus {
  if (readiness === "live") return "ok";
  if (readiness === "partial") return "warn";
  return "error";
}

export function buildMarketDataTips(input: {
  readiness: OpsMarketDataReadiness;
  paidEquityConfigured: boolean;
  newestMarkAgeMinutes: number | null;
  priceCacheStaleForHealth: boolean;
  testStubCount: number;
  lastPriceCron: OpsMarketDataCronRun | null;
  marketActiveNow: boolean;
  servedBy: string | null;
}): OpsMarketDataTip[] {
  const tips: OpsMarketDataTip[] = [];

  if (input.priceCacheStaleForHealth) {
    tips.push({
      id: "marks-stale",
      severity: "action",
      title: "Marks older than health threshold",
      detail: `Newest live mark is ${input.newestMarkAgeMinutes ?? "?"}m old (fails GET /api/health after ${PRICE_CACHE_HEALTH_STALE_MINUTES}m). Check price cron and Probe providers.`,
      href: "/api/health",
      cta: "Ready probe",
    });
  }

  if (input.lastPriceCron?.ok === false) {
    tips.push({
      id: "cron-failed",
      severity: "action",
      title: "Last price cron failed",
      detail: input.lastPriceCron.detail,
      href: "/ops#jobs",
      cta: "Cockpit jobs",
    });
  }

  if (!input.lastPriceCron) {
    tips.push({
      id: "cron-missing",
      severity: "warn",
      title: "No price-cron audit yet",
      detail:
        "Vercel should invoke GET /api/prices/refresh every 30 minutes by day (04–20 UTC) and every 3 hours at night (22:00, 01:00 UTC). Confirm CRON_SECRET and the production cron log.",
    });
  }

  if (
    input.lastPriceCron?.skipped &&
    input.marketActiveNow &&
    input.lastPriceCron.reason === "off_hours_fresh"
  ) {
    tips.push({
      id: "skip-during-market",
      severity: "warn",
      title: "Cron skipped while market is open",
      detail:
        "Off-hours skip fired during Berlin market hours. Check host timezone vs PRICE_REFRESH_MARKET_TIME_ZONE.",
    });
  }

  if ((input.testStubCount ?? 0) > 0) {
    tips.push({
      id: "e2e-stubs",
      severity: "action",
      title: `${input.testStubCount} E2E stub row${input.testStubCount === 1 ? "" : "s"} in price_cache`,
      detail:
        "Playwright fixtures in the global cache. Purge them — they are excluded from fresh counts but still confuse source mix.",
      cta: "Purge stubs",
    });
  }

  if (!input.paidEquityConfigured) {
    tips.push({
      id: "yahoo-only",
      severity: "warn",
      title: "Equities on Yahoo free path only",
      detail:
        "Marks still work. Set POLYGON_API_KEY in Vercel Production and redeploy for stronger US coverage and rate limits, then Probe providers.",
      href: POLYGON_CONSOLE_URL,
      cta: "Polygon dashboard",
    });
  }

  if (input.readiness === "not_provisioned") {
    tips.push({
      id: "not-provisioned",
      severity: "action",
      title: "No working quote path",
      detail:
        "Yahoo and CoinGecko free tiers normally cover stocks and BTC. Run Probe providers and check outbound network.",
    });
  }

  if (
    input.servedBy &&
    input.paidEquityConfigured &&
    input.servedBy.toLowerCase().includes("yahoo")
  ) {
    tips.push({
      id: "paid-unused",
      severity: "info",
      title: "Paid keys set but cache is mostly Yahoo",
      detail: `Dominant source is ${input.servedBy}. Probe providers after the next cron if you expected Polygon/Finnhub.`,
    });
  }

  return sortMarketDataTips(tips);
}

/** Aggregate price_cache.source for Ops (no secrets). */
export function aggregateOpsPriceCacheSources(
  rows: ReadonlyArray<{ source: string | null | undefined }>,
): OpsMarketDataSourceCount[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const raw = row.source?.trim();
    const key = raw && raw.length > 0 ? raw : "unknown";
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));
}

/** Static provider dashboard links for Ops footer / runbook. */
export const OPS_MARKET_DATA_CONSOLE_LINKS: OpsMarketDataConsoleLink[] = [
  { label: "Polygon.io", href: POLYGON_CONSOLE_URL },
  { label: "Finnhub", href: FINNHUB_CONSOLE_URL },
  { label: "CoinGecko", href: COINGECKO_CONSOLE_URL },
  { label: "Alpha Vantage", href: ALPHA_VANTAGE_CONSOLE_URL },
  { label: "ROIC.ai", href: ROIC_CONSOLE_URL },
];

export function resolveOpsMarketDataReadiness(input: {
  stocksReady: boolean;
  bitcoinReady: boolean;
}): OpsMarketDataReadiness {
  if (input.stocksReady && input.bitcoinReady) return "live";
  if (input.stocksReady || input.bitcoinReady) return "partial";
  return "not_provisioned";
}

export function opsMarketDataReadinessLabel(
  readiness: OpsMarketDataReadiness,
): string {
  switch (readiness) {
    case "live":
      return "Live for all tenants";
    case "partial":
      return "Partial (BTC or stocks only)";
    case "not_provisioned":
      return "Not provisioned";
    default:
      return readiness;
  }
}

export function opsMarketDataReadinessDetail(
  readiness: OpsMarketDataReadiness,
  captainKeysBlocked: boolean,
): string {
  const who = captainKeysBlocked
    ? "SaaS tenants cannot paste quote keys — configure Vercel env only."
    : "Sovereign: env keys preferred; tenants may still add personal keys under Integrations.";

  switch (readiness) {
    case "live":
      return `Platform quote providers are ready for fleet refresh. ${who}`;
    case "partial":
      return `Some quote paths degraded. Yahoo covers equities without a key; set POLYGON_API_KEY (or Finnhub/Alpha Vantage) for stronger US coverage. CoinGecko free tier covers BTC without a key. ${who}`;
    case "not_provisioned":
      return `No working quote path detected. Yahoo and CoinGecko free tiers normally cover equities and BTC — check network or run the live provider probe. ${who}`;
    default:
      return who;
  }
}

export function opsFundamentalsReadinessDetail(
  fundamentalsReady: boolean,
  roicConfigured: boolean,
  finnhubConfigured: boolean,
): string {
  if (fundamentalsReady) {
    const chain: string[] = [];
    if (roicConfigured) chain.push("ROIC.ai");
    if (finnhubConfigured) chain.push("Finnhub metrics");
    return `Fleet position fundamentals strip can load (${chain.join(" → ")}). Cached 24h in fundamentals_cache.`;
  }
  return "No fundamentals vendor set — Fleet still works; position sheet omits the thin fundamentals strip. Set ROIC_API_KEY (preferred) or FINNHUB_API_KEY.";
}

export function opsMarketDataProviderTierLabel(
  tier: OpsMarketDataProviderTier,
): string {
  switch (tier) {
    case "primary":
      return "Recommended";
    case "fallback":
      return "Fallback";
    case "optional":
      return "Optional";
    default:
      return tier;
  }
}

/**
 * Status badge for a provider row.
 * CoinGecko free tier / ROIC optional — "optional" when unset.
 */
export function opsMarketDataProviderStatusLabel(
  provider: Pick<OpsMarketDataProviderFlag, "configured" | "tier" | "envVar">,
): { ok: boolean; label: string } {
  if (provider.configured) {
    return { ok: true, label: "set" };
  }
  if (
    provider.tier === "optional" ||
    provider.envVar === "COINGECKO_API_KEY" ||
    provider.envVar === "ROIC_API_KEY"
  ) {
    return { ok: false, label: "optional" };
  }
  return { ok: false, label: "missing" };
}

/** Canonical quote provider descriptors for the Ops report (no secrets). */
export function buildOpsMarketDataProviderFlags(input: {
  polygonConfigured: boolean;
  finnhubConfigured: boolean;
  coingeckoConfigured: boolean;
  alphaVantageConfigured: boolean;
}): OpsMarketDataProviderFlag[] {
  return [
    {
      configured: input.polygonConfigured,
      label: "Polygon.io",
      envVar: "POLYGON_API_KEY",
      role: "Primary equities / ETFs",
      dashboardUrl: POLYGON_CONSOLE_URL,
      tier: "primary",
    },
    {
      configured: input.finnhubConfigured,
      label: "Finnhub",
      envVar: "FINNHUB_API_KEY",
      role: "US equity fallback + thin fundamentals fallback",
      dashboardUrl: FINNHUB_CONSOLE_URL,
      tier: "fallback",
    },
    {
      configured: input.coingeckoConfigured,
      label: "CoinGecko",
      envVar: "COINGECKO_API_KEY",
      role: "BTC higher limits (free tier works without a key)",
      dashboardUrl: COINGECKO_CONSOLE_URL,
      tier: "optional",
    },
    {
      configured: input.alphaVantageConfigured,
      label: "Alpha Vantage",
      envVar: "ALPHA_VANTAGE_API_KEY",
      role: "Last-resort equity + FX",
      dashboardUrl: ALPHA_VANTAGE_CONSOLE_URL,
      tier: "fallback",
    },
  ];
}

/** Fundamentals-only descriptors (ROIC preferred; Finnhub shared with quotes). */
export function buildOpsFundamentalsProviderFlags(input: {
  roicConfigured: boolean;
  finnhubConfigured: boolean;
}): OpsMarketDataProviderFlag[] {
  return [
    {
      configured: input.roicConfigured,
      label: "ROIC.ai",
      envVar: "ROIC_API_KEY",
      role: "Preferred thin fundamentals (P/E, ROIC, growth, leverage)",
      dashboardUrl: ROIC_CONSOLE_URL,
      tier: "optional",
    },
    {
      configured: input.finnhubConfigured,
      label: "Finnhub metrics",
      envVar: "FINNHUB_API_KEY",
      role: "Fundamentals fallback when ROIC unset (same key as quote fallback)",
      dashboardUrl: FINNHUB_CONSOLE_URL,
      tier: "fallback",
    },
  ];
}
