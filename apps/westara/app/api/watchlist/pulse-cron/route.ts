import { NextResponse } from "next/server";

import { runWatchlistPulseCron } from "@/lib/captain/radar/watchlist-pulse-cron";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Vercel cron: daily L1 watchlist pulse (unscanned + stale, capped).
 * Bearer CRON_SECRET. Records cron.watchlist_pulse via runCronJob.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runCronJob({
      cronPath: "/api/watchlist/pulse-cron",
      handler: () => runWatchlistPulseCron(),
      metadata: (result) => {
        logger.info("watchlist.pulse_cron.done", result);
        return {
          dueUsers: result.dueUsers,
          dueSymbols: result.dueSymbols,
          pulsedUsers: result.pulsedUsers,
          symbolsPulsed: result.symbolsPulsed,
          skippedNoXai: result.skippedNoXai,
          skippedBudget: result.skippedBudget,
          skippedAiAutoDisabled: result.skippedAiAutoDisabled,
          failed: result.failed,
        };
      },
    });

    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Watchlist pulse cron failed";
    logger.error("watchlist.pulse_cron.failed", { message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
