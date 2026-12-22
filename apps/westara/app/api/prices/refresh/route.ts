import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { formatEur } from "@/lib/captain/core/formatters";
import {
  decidePriceRefreshCron,
  formatPriceRefreshSkipDetail,
  priceRefreshClockGate,
} from "@/lib/captain/pricing/price-refresh-schedule-shared";
import {
  type AllFleetPricesRefreshOutcome,
  type FleetPriceRefreshResponse,
  getNewestPriceCacheFetchedAt,
  PRICE_REFRESH_USER_APPLY_ERROR_PREFIX,
  type PriceRefreshResult,
  parsePriceRefreshFanOut,
  refreshAllFleetPrices,
  refreshFleetPrices,
} from "@/lib/captain/pricing/price-service";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { consumeUserRateLimit } from "@/lib/rate-limit";

/** AV rate-limit queue can run several minutes on cold cache (Vercel Pro: extend as needed). */
export const maxDuration = 300;

type CronPriceRefreshOutcome =
  | {
      skipped: true;
      reason: "off_hours_fresh" | "off_hours_clock";
      newestMarkAgeMs: number | null;
      maxAgeMs: number;
      marketActive: boolean;
      results: PriceRefreshResult[];
    }
  | {
      skipped: false;
      reason: string;
      marketActive: boolean;
      newestMarkAgeMs: number | null;
      results: PriceRefreshResult[];
      fanOut: AllFleetPricesRefreshOutcome["fanOut"];
      cacheMs: number;
      applyMs: number;
      cache: AllFleetPricesRefreshOutcome["cache"];
    };

function buildResponse(
  mode: FleetPriceRefreshResponse["mode"],
  results: PriceRefreshResult[],
  extras?: {
    skipped?: boolean;
    skipReason?: string;
    fanOut?: FleetPriceRefreshResponse["fanOut"];
    cacheMs?: number;
    applyMs?: number;
  },
): FleetPriceRefreshResponse {
  if (extras?.skipped) {
    return {
      ok: true,
      mode,
      results: [],
      message:
        extras.skipReason ??
        formatPriceRefreshSkipDetail({ reason: "off_hours_fresh" }),
      skipped: true,
      skipReason: extras.skipReason,
    };
  }

  const primary = results[0];
  const totalAum = results.reduce((s, r) => s + r.totalAum, 0);
  const holdingsUpdated = results.reduce((s, r) => s + r.holdingsUpdated, 0);
  const fetched = results.reduce((s, r) => s + r.symbolsFetched, 0);
  const cached = results.reduce((s, r) => s + r.symbolsCached, 0);
  const failed = results.reduce((s, r) => s + r.symbolsFailed, 0);

  let message: string;
  if (mode === "cron") {
    message = `Cron refresh — ${results.length} fleet(s), ${holdingsUpdated} holdings, AUM ${formatEur(totalAum, true)}`;
  } else if (primary) {
    message = `Fleet refreshed — ${primary.holdingsUpdated} holdings, AUM ${formatEur(primary.totalAum, true)}`;
    if (fetched > 0 || cached > 0) {
      message += ` (${fetched} fetched, ${cached} cached${failed > 0 ? `, ${failed} failed` : ""})`;
    }
  } else {
    message = "No holdings to refresh";
  }

  return {
    ok: true,
    mode,
    results,
    message,
    fanOut: extras?.fanOut,
    cacheMs: extras?.cacheMs,
    applyMs: extras?.applyMs,
  };
}

function cronRefreshRan(
  reason: string,
  marketActive: boolean,
  newestMarkAgeMs: number | null,
  outcome: AllFleetPricesRefreshOutcome,
): CronPriceRefreshOutcome {
  return {
    skipped: false,
    reason,
    marketActive,
    newestMarkAgeMs,
    results: outcome.results,
    fanOut: outcome.fanOut,
    cacheMs: outcome.cacheMs,
    applyMs: outcome.applyMs,
    cache: outcome.cache,
  };
}

async function runCronPriceRefresh(
  request: Request,
): Promise<CronPriceRefreshOutcome> {
  const now = new Date();
  const fanOut = parsePriceRefreshFanOut(request);
  const gate = priceRefreshClockGate({
    now,
    applyOnly: !fanOut.refreshCache,
  });

  if (gate.phase === "skip") {
    return {
      skipped: true,
      reason: "off_hours_clock",
      newestMarkAgeMs: null,
      maxAgeMs: gate.maxAgeMs,
      marketActive: gate.market.marketActive,
      results: [],
    };
  }

  if (gate.phase === "run") {
    const outcome = await refreshAllFleetPrices(fanOut);
    return cronRefreshRan(gate.reason, gate.market.marketActive, null, outcome);
  }

  // Maybe run: only this path reads price_cache. Lookup failure → refresh.
  let newest: Date | null = null;
  try {
    newest = await getNewestPriceCacheFetchedAt();
  } catch (err) {
    logger.warn("prices.refresh.newest_mark_lookup_failed", {
      message: err instanceof Error ? err.message : String(err),
    });
  }

  const decision = decidePriceRefreshCron({
    now,
    newestMarkFetchedAt: newest,
    applyOnly: false,
  });

  if (!decision.run) {
    return {
      skipped: true,
      reason: "off_hours_fresh",
      newestMarkAgeMs: decision.newestMarkAgeMs,
      maxAgeMs: decision.maxAgeMs,
      marketActive: decision.market.marketActive,
      results: [],
    };
  }

  const outcome = await refreshAllFleetPrices(fanOut);
  return cronRefreshRan(
    decision.reason,
    decision.market.marketActive,
    decision.newestMarkAgeMs,
    outcome,
  );
}

async function handleRefresh(request: Request) {
  const requestId = resolveRequestId(request);
  const cron = isCronAuthorized(request);

  if (cron) {
    const outcome = await runCronJob({
      cronPath: "/api/prices/refresh",
      handler: () => runCronPriceRefresh(request),
      metadata: (cronOutcome) => {
        if (cronOutcome.skipped) {
          logger.info("prices.refresh.cron_skipped", {
            reason: cronOutcome.reason,
            newestMarkAgeMs: cronOutcome.newestMarkAgeMs,
            maxAgeMs: cronOutcome.maxAgeMs,
            marketActive: cronOutcome.marketActive,
          });
          return {
            skipped: true,
            reason: cronOutcome.reason,
            newestMarkAgeMs: cronOutcome.newestMarkAgeMs,
            maxAgeMs: cronOutcome.maxAgeMs,
            marketActive: cronOutcome.marketActive,
            fleets: 0,
            holdingsUpdated: 0,
            symbolsFailed: 0,
          };
        }

        const cronResults = cronOutcome.results;
        // Apply failures append PRICE_REFRESH_USER_APPLY_ERROR_PREFIX (see price-service).
        // Do not compare error array lengths to the first row — that missed first-user failures
        // and under-counted when all users failed.
        const usersFailed = cronResults.filter((row) =>
          row.errors.some((e) =>
            e.startsWith(PRICE_REFRESH_USER_APPLY_ERROR_PREFIX),
          ),
        ).length;
        const holdingsUpdated = cronResults.reduce(
          (sum, row) => sum + row.holdingsUpdated,
          0,
        );
        const symbolsFailed = cronResults.reduce(
          (sum, row) => sum + row.symbolsFailed,
          0,
        );
        logger.info("prices.refresh.cron", {
          fleets: cronResults.length,
          usersFailed,
          holdingsUpdated,
          // Per-tenant sum (= shared failures × tenants on shard 0).
          symbolsFailed,
          // Shared cache refresh, counted once, with the failing keys named
          // (instrument tickers only, capped; no user ids or personal data).
          cacheKeys: cronOutcome.cache.keys,
          cacheFetched: cronOutcome.cache.fetched,
          cacheCached: cronOutcome.cache.cached,
          cacheFailed: cronOutcome.cache.failed,
          failedSymbols: cronOutcome.cache.failedSymbols,
          failedSymbolsTruncated: cronOutcome.cache.failedSymbolsTruncated,
          reason: cronOutcome.reason,
          marketActive: cronOutcome.marketActive,
          shard: cronOutcome.fanOut.shard,
          shards: cronOutcome.fanOut.shards,
          usersTotal: cronOutcome.fanOut.usersTotal,
          usersProcessed: cronOutcome.fanOut.usersProcessed,
          incomplete: cronOutcome.fanOut.incomplete,
          cacheMs: cronOutcome.cacheMs,
          applyMs: cronOutcome.applyMs,
        });
        return {
          fleets: cronResults.length,
          usersFailed,
          holdingsUpdated,
          symbolsFailed,
          cacheFailed: cronOutcome.cache.failed,
          failedSymbols: cronOutcome.cache.failedSymbols,
          reason: cronOutcome.reason,
          marketActive: cronOutcome.marketActive,
          shard: cronOutcome.fanOut.shard,
          shards: cronOutcome.fanOut.shards,
          usersTotal: cronOutcome.fanOut.usersTotal,
          usersProcessed: cronOutcome.fanOut.usersProcessed,
          incomplete: cronOutcome.fanOut.incomplete,
          nextCursor: cronOutcome.fanOut.nextCursor,
          cacheRefreshed: cronOutcome.fanOut.cacheRefreshed,
          cacheMs: cronOutcome.cacheMs,
          applyMs: cronOutcome.applyMs,
        };
      },
    });

    if (outcome.skipped) {
      return NextResponse.json(
        buildResponse("cron", [], {
          skipped: true,
          skipReason: formatPriceRefreshSkipDetail(outcome),
        }),
      );
    }
    return NextResponse.json(
      buildResponse("cron", outcome.results, {
        fanOut: "fanOut" in outcome ? outcome.fanOut : undefined,
        cacheMs: "cacheMs" in outcome ? outcome.cacheMs : undefined,
        applyMs: "applyMs" in outcome ? outcome.applyMs : undefined,
      }),
    );
  }

  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await consumeUserRateLimit(userId, "price_refresh");
    const result = await refreshFleetPrices(userId);
    const { revalidateFleetBridgeCachesAsync } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesAsync(userId);
    return NextResponse.json(buildResponse("user", [result]));
  } catch (err) {
    return mapApiError(err, {
      route: "prices.refresh",
      userId,
      requestId,
      fallbackMessage: "Price refresh failed",
    });
  }
}

/** Manual refresh from Captain's Bar */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  try {
    return await handleRefresh(request);
  } catch (err) {
    return mapApiError(err, {
      route: "prices.refresh",
      requestId,
      fallbackMessage: "Price refresh failed",
    });
  }
}

/**
 * Vercel Cron invokes GET with `Authorization: Bearer $CRON_SECRET`.
 * Schedule: :00/:30 from 04:00–20:59 UTC, 22:00 and 01:00 UTC at night
 * as one cron (`?shard=0&shards=1`) — see vercel.json.
 * Off market hours the clock skips with no Postgres except on the 3-hour
 * check grid, which reads price_cache and refreshes when marks are stale.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    return await handleRefresh(request);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Price refresh failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
