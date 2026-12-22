import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  ibkrConnectSyncBudgetMs,
  isIbkrConnectSyncEnabled,
} from "@/lib/captain/ibkr-connect/ibkr-connect-enabled";
import {
  listIbkrConnectForCron,
  markIbkrConnectSyncError,
  syncIbkrConnection,
} from "@/lib/captain/ibkr-connect/ibkr-connect-sync";
import { connectSyncCronBatchBudgetMs } from "@/lib/cron/cron-fan-out-shared";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const GLOBAL_CONCURRENCY = 3;
const MAX_CONNECTIONS_PER_USER = 1;

async function handleIbkrConnectSyncCron(request: Request) {
  const requestId = resolveRequestId(request);
  if (!isCronAuthorized(request)) {
    return jsonError("Unauthorized", 401, {
      requestId,
      code: "UNAUTHORIZED",
    });
  }

  try {
    const result = await runCronJob({
      cronPath: "/api/ibkr-connect/sync-cron",
      metadata: (r) => ({
        skipped: r.skipped,
        due: r.due,
        queued: r.queued,
        synced: r.synced,
        partial: r.partial,
        failed: r.failed,
        incomplete: r.incomplete,
        deferred: r.deferred,
        errorCodes: r.errorCodes,
        requestId,
      }),
      handler: async () => {
        const cronStarted = Date.now();
        await ensurePlatformRuntimeSettingsLoaded();
        if (!isIbkrConnectSyncEnabled()) {
          return {
            skipped: true as const,
            reason: "disabled",
            due: 0,
            queued: 0,
            synced: 0,
            partial: 0,
            failed: 0,
            incomplete: false,
            deferred: 0,
          };
        }

        const due = await listIbkrConnectForCron(40);
        let synced = 0;
        let partial = 0;
        let failed = 0;
        const errorCodeCounts: Record<string, number> = {};

        const queue = due.reduce<typeof due>((acc, item) => {
          const n = acc.filter((x) => x.userId === item.userId).length;
          if (n >= MAX_CONNECTIONS_PER_USER) return acc;
          acc.push(item);
          return acc;
        }, []);

        // Connections not started keep their older lastSyncedAt and lead the next run.
        let incomplete = false;
        let deferred = 0;
        const perSyncBudgetMs = ibkrConnectSyncBudgetMs();
        for (let i = 0; i < queue.length; i += GLOBAL_CONCURRENCY) {
          if (
            connectSyncCronBatchBudgetMs({
              startedAtMs: cronStarted,
              nowMs: Date.now(),
              perSyncBudgetMs,
              minSyncMs: perSyncBudgetMs,
            }) == null
          ) {
            incomplete = true;
            deferred = queue.length - i;
            break;
          }
          const batch = queue.slice(i, i + GLOBAL_CONCURRENCY);
          await Promise.all(
            batch.map(async (item) => {
              try {
                const result = await syncIbkrConnection(
                  item.userId,
                  item.connectionId,
                );
                if (result.partial) partial += 1;
                else synced += 1;
              } catch (err) {
                const msg = err instanceof Error ? err.message : "error";
                if (
                  msg === "CONNECTION_NOT_FOUND" ||
                  msg === "CONNECT_DISABLED" ||
                  msg === "SYNC_IN_PROGRESS"
                ) {
                  return;
                }
                failed += 1;
                const code = /^[A-Z][A-Z0-9_]+$/.test(msg)
                  ? msg
                  : "SYNC_FAILED";
                errorCodeCounts[code] = (errorCodeCounts[code] ?? 0) + 1;
                try {
                  await markIbkrConnectSyncError(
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
          incomplete,
          deferred,
          errorCodes: Object.entries(errorCodeCounts)
            .map(([code, n]) => `${code}×${n}`)
            .slice(0, 8),
        };
      },
    });

    return jsonOk(result as Record<string, unknown>, requestId);
  } catch (err) {
    logger.error("ibkr_connect.cron_failed", {
      requestId,
      err: err instanceof Error ? err.message : "error",
    });
    return jsonError("Cron failed", 500, { requestId });
  }
}

export async function POST(request: Request) {
  return handleIbkrConnectSyncCron(request);
}

export async function GET(request: Request) {
  return handleIbkrConnectSyncCron(request);
}
