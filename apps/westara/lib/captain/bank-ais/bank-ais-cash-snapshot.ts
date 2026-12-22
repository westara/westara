import "server-only";

import {
  applyCashBalanceSnapshot,
  type CashSnapshotInput,
  rebuildHoldingsFromActivityAndBustCaches,
} from "@/lib/captain/import/cash-snapshot";
import { isCashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";

export type HolenCashSnapshotOutcome = "written" | "stale" | "failed";

/**
 * Holen closing → cash opening. Never sends `force`: an older `dateTo` keeps
 * the stored figure (server 409 `staleAsOf`) and is logged without amounts
 * or ids. Any non-written outcome (stale or failed) still rebuilds Holdings
 * from existing Activity, best-effort (#360 S3-7).
 */
export async function applyHolenCashSnapshot(input: {
  actorUserId: string;
  snapshot: Omit<CashSnapshotInput, "force">;
  locale: CaptainLocale;
  personFilter: HouseholdPersonFilter;
  rebuildUserId: string;
}): Promise<HolenCashSnapshotOutcome> {
  let outcome: HolenCashSnapshotOutcome;
  try {
    await applyCashBalanceSnapshot(
      input.actorUserId,
      { ...input.snapshot, force: false },
      { locale: input.locale, personFilter: input.personFilter },
    );
    return "written";
  } catch (err) {
    if (isCashSnapshotError(err) && err.code === "staleAsOf") {
      logger.info("bank_ais.cash_snapshot_stale", { code: "staleAsOf" });
      outcome = "stale";
    } else {
      outcome = "failed";
    }
  }
  // Opening not written — still rebuild Holdings from existing Activity.
  await rebuildHoldingsFromActivityAndBustCaches(input.actorUserId, {
    kind: "person",
    userId: input.rebuildUserId,
  }).catch(() => {});
  return outcome;
}
