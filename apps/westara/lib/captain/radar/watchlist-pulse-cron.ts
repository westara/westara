import "server-only";

import { isXaiConfiguredForUser } from "@/lib/captain/ai/ai-assistant";
import { generateStockIntelligence } from "@/lib/captain/ai/ai-intelligence-stock";
import { skipAutomaticGrok } from "@/lib/captain/ai/skip-automatic-grok";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import { canAccessRadarPreviewServer } from "@/lib/captain/radar/radar-preview-access";
import {
  planWatchlistPulseCronBatches,
  type WatchlistPulseBatch,
} from "@/lib/captain/radar/watchlist-pulse-cron-shared";
import { listWatchlistPulseCandidates } from "@/lib/db/cron-queries";
import { isSovereign } from "@/lib/deployment/mode";
import { EntitlementError } from "@/lib/entitlements/access";
import { logger } from "@/lib/logger";

export type WatchlistPulseCronSummary = {
  dueUsers: number;
  dueSymbols: number;
  pulsedUsers: number;
  symbolsPulsed: number;
  skippedNoXai: number;
  skippedBudget: number;
  skippedAiAutoDisabled: number;
  /** Users outside the Radar staff preview (temporary, see pulseBatch). */
  skippedNotStaff: number;
  failed: number;
};

/**
 * Daily L1 watchlist pulse: cheap stock_pulse for unscanned/stale symbols.
 * Caps per user / run; skips tenants without xAI or AI budget (no local noise).
 */
export async function runWatchlistPulseCron(): Promise<WatchlistPulseCronSummary> {
  if (isSovereign()) {
    return {
      dueUsers: 0,
      dueSymbols: 0,
      pulsedUsers: 0,
      symbolsPulsed: 0,
      skippedNoXai: 0,
      skippedBudget: 0,
      skippedAiAutoDisabled: 0,
      skippedNotStaff: 0,
      failed: 0,
    };
  }
  const candidates = await listWatchlistPulseCandidates();
  const batches = planWatchlistPulseCronBatches(candidates);
  const plannedSymbols = batches.reduce((n, b) => n + b.symbols.length, 0);

  const summary: WatchlistPulseCronSummary = {
    dueUsers: batches.length,
    dueSymbols: plannedSymbols,
    pulsedUsers: 0,
    symbolsPulsed: 0,
    skippedNoXai: 0,
    skippedBudget: 0,
    skippedAiAutoDisabled: 0,
    skippedNotStaff: 0,
    failed: 0,
  };

  for (const batch of batches) {
    await pulseBatch(batch, summary);
  }

  logger.info("watchlist.pulse_cron", {
    dueUsers: summary.dueUsers,
    dueSymbols: summary.dueSymbols,
    pulsedUsers: summary.pulsedUsers,
    symbolsPulsed: summary.symbolsPulsed,
    skippedNoXai: summary.skippedNoXai,
    skippedBudget: summary.skippedBudget,
    skippedAiAutoDisabled: summary.skippedAiAutoDisabled,
    skippedNotStaff: summary.skippedNotStaff,
    failed: summary.failed,
  });

  return summary;
}

async function pulseBatch(
  batch: WatchlistPulseBatch,
  summary: WatchlistPulseCronSummary,
): Promise<void> {
  try {
    // TEMPORARY: Radar is staff-only until it launches. Same check that
    // blocks normal captains from Radar; a lookup error counts as not staff.
    // Runs before any xAI work. Remove this block when Radar launches.
    if (!(await canAccessRadarPreviewServer(batch.userId))) {
      summary.skippedNotStaff += 1;
      return;
    }
    // Pulse reads the user's own watchlist and portfolio only (actor scope).
    if (
      await skipAutomaticGrok({
        actorUserId: batch.userId,
        includesOtherMembers: false,
      })
    ) {
      summary.skippedAiAutoDisabled += 1;
      return;
    }
    if (!(await isXaiConfiguredForUser(batch.userId))) {
      summary.skippedNoXai += 1;
      return;
    }
    const locale = await getUserLocale(batch.userId);
    const results = await generateStockIntelligence(
      batch.userId,
      {
        symbols: batch.symbols,
        includePortfolioContext: true,
        mode: "pulse",
      },
      locale,
    );

    // Live path only — generateStockIntelligence no longer returns offline stubs.
    const pulsed = results.filter((r) => r.source === "grok").length;
    if (pulsed === 0) {
      summary.failed += 1;
      return;
    }

    summary.pulsedUsers += 1;
    summary.symbolsPulsed += pulsed;
  } catch (err) {
    if (isAiBudgetRefusal(err)) {
      summary.skippedBudget += 1;
      return;
    }
    summary.failed += 1;
    logger.error("watchlist.pulse_cron.user_failed", {
      userId: batch.userId,
      symbols: batch.symbols.length,
      message: err instanceof Error ? err.message : "pulse failed",
    });
  }
}

/** generateStockIntelligence reserves the budget itself; refusals are skips. */
function isAiBudgetRefusal(err: unknown): boolean {
  if (err instanceof EntitlementError) return true;
  return (
    err instanceof Error && err.message.startsWith("Daily AI limit reached")
  );
}
