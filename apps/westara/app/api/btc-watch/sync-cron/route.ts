import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  listActiveBtcWatchForCron,
  markBtcWatchSyncError,
  syncBtcWatchConnection,
} from "@/lib/captain/btc-watch/btc-watch-sync";
import { isBtcWatchSyncEnabled } from "@/lib/captain/btc-watch/esplora-client";
import {
  CRON_FAN_OUT_DEFAULT_APPLY_BUDGET_MS,
  shouldStopForBudget,
} from "@/lib/cron/cron-fan-out-shared";
import { sanitizeCronError } from "@/lib/cron/cron-run-audit-shared";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Global concurrency for Bitcoin watch cron (DoS / indexer friendly). */
const GLOBAL_CONCURRENCY = 3;

/**
 * Shared cron body. Prefer POST for side effects; Vercel Cron still invokes GET
 * (platform constraint) so GET delegates here after `isCronAuthorized`.
 */
async function handleBtcWatchSyncCron(request: Request) {
  const requestId = resolveRequestId(request);

  if (!isCronAuthorized(request)) {
    return jsonError("Unauthorized", 401, {
      requestId,
      code: "UNAUTHORIZED",
    });
  }

  try {
    const result = await runCronJob({
      cronPath: "/api/btc-watch/sync-cron",
      metadata: (r) => ({
        skipped: r.skipped,
        due: r.due,
        queued: r.queued,
        synced: r.synced,
        partial: r.partial,
        failed: r.failed,
        errorCodes: r.errorCodes,
        incomplete: "incomplete" in r ? r.incomplete : false,
        requestId,
      }),
      handler: async () => {
        await ensurePlatformRuntimeSettingsLoaded();
        if (!isBtcWatchSyncEnabled()) {
          return {
            skipped: true as const,
            reason: "disabled",
            due: 0,
            queued: 0,
            synced: 0,
            partial: 0,
            failed: 0,
            incomplete: false,
          };
        }

        const due = await listActiveBtcWatchForCron(40);
        let synced = 0;
        let partial = 0;
        let failed = 0;
        const errors: string[] = [];
        // Plain object — avoid Map.set in GET body (react-doctor treats .set as a write).
        const errorCodeCounts: Record<string, number> = {};
        const applyStarted = Date.now();
        let incomplete = false;

        /**
         * Cap connections per household per tick so multi-wallet captains progress
         * without one tenant monopolizing the Esplora budget (was hard 1).
         */
        const MAX_CONNECTIONS_PER_USER = 2;
        // Prefer pure reduce over mutating Map in filter (clearer + doctor-friendly).
        const queue = due.reduce<typeof due>((acc, item) => {
          const n = acc.filter((x) => x.userId === item.userId).length;
          if (n >= MAX_CONNECTIONS_PER_USER) return acc;
          acc.push(item);
          return acc;
        }, []);

        for (let i = 0; i < queue.length; i += GLOBAL_CONCURRENCY) {
          if (
            shouldStopForBudget(
              applyStarted,
              CRON_FAN_OUT_DEFAULT_APPLY_BUDGET_MS,
              Date.now(),
            )
          ) {
            incomplete = true;
            break;
          }
          const batch = queue.slice(i, i + GLOBAL_CONCURRENCY);
          await Promise.all(
            batch.map(async (item) => {
              try {
                const result = await syncBtcWatchConnection(
                  item.userId,
                  item.connectionId,
                );
                if (result.partial) partial++;
                else synced++;
              } catch (err) {
                const msg = err instanceof Error ? err.message : "error";
                // Reconnect mid-flight or deleted row — unlock path already
                // skipped mark; do not stamp error on the new key.
                if (
                  msg === "STALE_CONNECTION" ||
                  msg === "CONNECTION_NOT_FOUND" ||
                  msg === "SYNC_IN_PROGRESS"
                ) {
                  return;
                }
                failed++;
                const code = msg.match(/^[A-Z][A-Z0-9_]+$/)
                  ? msg
                  : "SYNC_FAILED";
                errorCodeCounts[code] = (errorCodeCounts[code] ?? 0) + 1;
                errors.push(
                  `${item.connectionId.slice(0, 8)}: ${msg}`.slice(0, 120),
                );
                // unlock already marks most errors; re-mark is idempotent
                try {
                  await markBtcWatchSyncError(
                    item.userId,
                    item.connectionId,
                    msg,
                  );
                } catch {
                  /* ignore */
                }
              }
            }),
          );
        }

        return {
          skipped: false as const,
          due: due.length,
          queued: queue.length,
          synced,
          partial,
          failed,
          errors: errors.slice(0, 8),
          errorCodes: Object.entries(errorCodeCounts)
            .map(([code, n]) => `${code}×${n}`)
            .slice(0, 8),
          incomplete,
        };
      },
    });

    return jsonOk(result as Record<string, unknown>, requestId);
  } catch (err) {
    logger.error("btc_watch.cron_failed", {
      requestId,
      err: sanitizeCronError(err),
    });
    return jsonError("Cron failed", 500, { requestId });
  }
}

/** Preferred entry for side-effecting cron (manual triggers / future platforms). */
export async function POST(request: Request) {
  return handleBtcWatchSyncCron(request);
}

/**
 * Vercel Cron only supports GET. Auth is enforced via `isCronAuthorized`
 * (CRON_SECRET / bearer) — not an open CSRF surface.
 */
export async function GET(request: Request) {
  return handleBtcWatchSyncCron(request);
}
