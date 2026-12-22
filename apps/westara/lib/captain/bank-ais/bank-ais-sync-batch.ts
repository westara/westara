import "server-only";

/**
 * Multi-remote Holen in one isolate — shared heal + silent-refresh gate.
 * Grok leftover categorize still runs on Holen (parallel remotes).
 */

import { assertBankOpenBanking } from "@/lib/captain/bank-ais/bank-ais-connection-store";
import {
  AIS_HOLEN_REMOTE_CONCURRENCY,
  aisHolenGrokDeadlineAt,
  mapWithConcurrency,
} from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import {
  backfillMissingAisRemoteIdentity,
  backfillMissingInstitutionLogos,
  healBankAisConnectionList,
} from "@/lib/captain/bank-ais/bank-ais-service";
import {
  type BankAisSyncBatchItem,
  syncBankAisConnection,
} from "@/lib/captain/bank-ais/bank-ais-sync-service";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export async function syncBankAisConnections(
  actorUserId: string,
  connectionIds: readonly string[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
  customerIp?: string | null,
  options?: { userAgent?: string | null },
): Promise<BankAisSyncBatchItem[]> {
  const ids = [
    ...new Set(connectionIds.map((id) => id.trim()).filter(Boolean)),
  ];
  if (ids.length === 0) return [];
  await assertBankOpenBanking(actorUserId);
  await ensurePlatformRuntimeSettingsLoaded();
  await healBankAisConnectionList(actorUserId, personFilter).catch(() => {});
  await backfillMissingAisRemoteIdentity(actorUserId, personFilter).catch(
    () => {},
  );
  const grokDeadlineAt = aisHolenGrokDeadlineAt();
  const results = await mapWithConcurrency(
    ids,
    AIS_HOLEN_REMOTE_CONCURRENCY,
    async (connectionId) => {
      try {
        const result = await syncBankAisConnection(
          actorUserId,
          connectionId,
          personFilter,
          customerIp,
          {
            skipHouseholdMaintenance: true,
            grokDeadlineAt,
            userAgent: options?.userAgent,
          },
        );
        return { ok: true as const, ...result };
      } catch (err) {
        return {
          ok: false as const,
          connectionId,
          error: err instanceof Error ? err.message : "Sync failed",
        };
      }
    },
  );
  await backfillMissingInstitutionLogos(actorUserId, personFilter).catch(
    () => {},
  );
  return results;
}
