import { NextResponse } from "next/server";
import {
  isAccountAggregationConfigured,
  isAggregationSyncEnabled,
} from "@/lib/captain/account-aggregation/account-aggregation";
import { listLinkedConnectionsForCron } from "@/lib/captain/bank-ais/bank-ais-cron-due";
import { healAbandonedIncompleteAisConsents } from "@/lib/captain/bank-ais/bank-ais-incomplete-consent";
import { userHasBankOpenBanking } from "@/lib/captain/bank-ais/bank-ais-service";
import { syncBankAisConnection } from "@/lib/captain/bank-ais/bank-ais-sync-service";
import {
  BANK_AIS_CRON_BATCH,
  BANK_AIS_CRON_ROTATION_INTERVAL_MS,
  BANK_AIS_PER_SYNC_TIMEOUT_MS,
  BANK_AIS_SYNC_TIMEOUT_CODE,
  CRON_FAN_OUT_DEFAULT_APPLY_BUDGET_MS,
  rotateItems,
  rotationStartIndex,
  shouldStopForBudget,
  withDeadline,
} from "@/lib/cron/cron-fan-out-shared";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Vercel cron: sync due linked AIS connections (12h min interval).
 * Bearer CRON_SECRET. Records cron.bank_ais_sync via runCronJob for Cockpit jobs.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runCronJob({
      cronPath: "/api/bank-ais/cron-sync",
      handler: async () => {
        await ensurePlatformRuntimeSettingsLoaded();
        if (!isAccountAggregationConfigured()) {
          return {
            skipped: true,
            reason: "not_configured" as const,
            due: 0,
            synced: 0,
            failed: 0,
          };
        }
        if (!isAggregationSyncEnabled()) {
          return {
            skipped: true,
            reason: "sync_paused" as const,
            due: 0,
            synced: 0,
            failed: 0,
          };
        }

        await healAbandonedIncompleteAisConsents().catch((err) => {
          logger.warn("bank_ais.heal_incomplete_consent_failed", {
            message: err instanceof Error ? err.message : "error",
          });
        });

        const due = (await listLinkedConnectionsForCron()).filter((item) =>
          isAggregationSyncEnabled(item.provider),
        );
        const start = rotationStartIndex(
          due.length,
          Date.now(),
          BANK_AIS_CRON_ROTATION_INTERVAL_MS,
          BANK_AIS_CRON_BATCH,
        );
        const queue = rotateItems(due, start);
        let synced = 0;
        let failed = 0;
        let skippedLocked = 0;
        let incomplete = false;
        const errors: string[] = [];
        const applyStarted = Date.now();

        for (const item of queue) {
          if (
            synced + failed >= BANK_AIS_CRON_BATCH ||
            (synced + failed > 0 &&
              shouldStopForBudget(
                applyStarted,
                CRON_FAN_OUT_DEFAULT_APPLY_BUDGET_MS,
                Date.now(),
              ))
          ) {
            incomplete = true;
            break;
          }
          if (!(await userHasBankOpenBanking(item.userId))) {
            skippedLocked += 1;
            continue;
          }
          try {
            await withDeadline(
              syncBankAisConnection(item.userId, item.connectionId),
              BANK_AIS_PER_SYNC_TIMEOUT_MS,
              BANK_AIS_SYNC_TIMEOUT_CODE,
            );
            synced++;
          } catch (err) {
            failed++;
            const timedOut =
              err instanceof Error &&
              (err as { code?: string }).code === BANK_AIS_SYNC_TIMEOUT_CODE;
            errors.push(
              `${item.connectionId.slice(0, 8)}: ${
                timedOut
                  ? BANK_AIS_SYNC_TIMEOUT_CODE
                  : err instanceof Error
                    ? err.message
                    : "error"
              }`.slice(0, 120),
            );
          }
        }

        return {
          skipped: false as const,
          due: due.length,
          queued: Math.min(queue.length, BANK_AIS_CRON_BATCH),
          synced,
          failed,
          skippedLocked,
          incomplete,
          // Truncated error samples only — no PII (connection id prefix only)
          errors: errors.slice(0, 5),
        };
      },
      metadata: (summary) => {
        logger.info("bank_ais.cron_sync", {
          due: summary.due,
          synced: summary.synced,
          failed: summary.failed,
          skipped: summary.skipped,
          skippedLocked:
            "skippedLocked" in summary ? summary.skippedLocked : undefined,
          incomplete: "incomplete" in summary ? summary.incomplete : undefined,
        });
        return {
          due: summary.due,
          synced: summary.synced,
          failed: summary.failed,
          skipped: summary.skipped,
          skippedLocked:
            "skippedLocked" in summary ? summary.skippedLocked : undefined,
          incomplete: "incomplete" in summary ? summary.incomplete : undefined,
          reason: "reason" in summary ? summary.reason : undefined,
        };
      },
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Bank AIS cron failed";
    logger.error("bank_ais.cron_sync_failed", { message });
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
