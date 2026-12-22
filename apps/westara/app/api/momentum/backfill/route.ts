import { NextResponse } from "next/server";

import {
  buildPricingRefreshPlan,
  COIN_PRICE_ASSET_CLASS,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import {
  purgeUnverifiedCoinHistory,
  reverifySharedCoinHistory,
  seedPriceHistoryForSymbols,
} from "@/lib/captain/pricing/price-history-service";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import {
  listDistinctFleetInstruments,
  listFleetPricingHoldingRows,
} from "@/lib/db/cron-queries";
import type { assetClassEnum } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export const maxDuration = 300;

const MAX_SEEDS_PER_RUN = 8;

/**
 * Coin keys the fleet prices through the shared allowlist (`SYMBOL:bitcoin`).
 * eToro coins sit on stock-class holdings, so the plan (not the holding class)
 * decides which keys are coins.
 */
async function listSharedCoinHistorySymbols(): Promise<string[]> {
  const plan = buildPricingRefreshPlan(await listFleetPricingHoldingRows());
  return plan.keys
    .filter((key) => key.assetClass === COIN_PRICE_ASSET_CLASS)
    .map((key) => key.symbol);
}

/** Cron: backfill price_history for fleet symbols (AV rate-limited). */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const payload = await runCronJob({
      cronPath: "/api/momentum/backfill",
      handler: async () => {
        const instruments = await listDistinctFleetInstruments();
        const result = await seedPriceHistoryForSymbols(
          instruments.map((instrument) => ({
            symbol: instrument.symbol,
            assetClass:
              instrument.assetClass as (typeof assetClassEnum.enumValues)[number],
            pricingTicker: instrument.pricingTicker,
          })),
          { maxSeeds: MAX_SEEDS_PER_RUN },
        );
        // S0 cleanup: shared coin history only from allowlist ids. Drop tapes
        // no allowlist id backs, then overwrite allowlisted coin tapes with
        // the verified vendor series (old bars are never re-fetched otherwise).
        let coinHistoryPurged = 0;
        let coinReverify = {
          reverified: 0,
          bars: 0,
          skipped: 0,
          nextIndex: 0,
        };
        try {
          coinHistoryPurged = await purgeUnverifiedCoinHistory();
          coinReverify = await reverifySharedCoinHistory(
            await listSharedCoinHistorySymbols(),
          );
        } catch (err) {
          logger.warn("momentum.backfill.coin_history_cleanup_failed", {
            message: err instanceof Error ? err.message : String(err),
          });
        }
        return { instruments, result, coinHistoryPurged, coinReverify };
      },
      metadata: ({ instruments, result, coinHistoryPurged, coinReverify }) => {
        logger.info("momentum.backfill.cron", {
          symbols: instruments.length,
          seeded: result.seeded,
          skipped: result.skipped,
          coinHistoryPurged,
          coinHistoryReverified: coinReverify.reverified,
          coinHistorySkipped: coinReverify.skipped,
          coinHistoryNextIndex: coinReverify.nextIndex,
        });
        return {
          symbols: instruments.length,
          seeded: result.seeded,
          skipped: result.skipped,
          coinHistoryPurged,
          coinHistoryReverified: coinReverify.reverified,
          coinHistorySkipped: coinReverify.skipped,
        };
      },
    });

    return NextResponse.json({
      ok: true,
      symbols: payload.instruments.length,
      ...payload.result,
      coinHistoryReverified: payload.coinReverify.reverified,
      coinHistorySkipped: payload.coinReverify.skipped,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Backfill failed";
    logger.error("momentum.backfill.cron_failed", { message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
