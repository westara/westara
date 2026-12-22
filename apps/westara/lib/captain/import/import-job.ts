import "server-only";

import { eq } from "drizzle-orm";

import type {
  ImportJobPayload,
  ImportPreview,
  ImportProgress,
  ImportSheetKey,
  ParsedWorkbook,
} from "@/lib/captain/core/types";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import type { TransactionInstrumentMapping } from "@/lib/captain/import/import-instrument-map-shared";
import { persistWorkbookImport } from "@/lib/captain/import/import-persist";
import type { TransactionAccountMapping } from "@/lib/captain/import/import-transaction-accounts-shared";
import type { CaptainDb } from "@/lib/db";
import { importJobs } from "@/lib/db/domain-schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { recordRealDataActivation } from "@/lib/onboarding/activation-analytics";

async function patchImportJob(
  db: CaptainDb,
  jobId: string,
  patch: {
    status?: (typeof importJobs.$inferInsert)["status"];
    rowsImported?: number;
    errors?: ImportJobPayload;
    completedAt?: Date;
  },
) {
  await db.update(importJobs).set(patch).where(eq(importJobs.id, jobId));
}

export async function runImportJob(
  actorUserId: string,
  jobId: string,
  _filename: string,
  parsed: ParsedWorkbook,
  preview: ImportPreview,
  selectedSheets?: ImportSheetKey[],
  transactionAccountMapping?: TransactionAccountMapping,
  transactionInstrumentMapping?: TransactionInstrumentMapping,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const committed = await withHouseholdLedgerDb(scope, async (db) => {
    try {
      await patchImportJob(db, jobId, {
        status: "importing",
        errors: {
          progress: { phase: "importing", step: "start", current: 0, total: 1 },
          preview,
        },
      });

      const household = await ensurePersonalHousehold(userId);
      const persist = await persistWorkbookImport(
        actorUserId,
        parsed,
        async (progress: ImportProgress) => {
          await patchImportJob(db, jobId, {
            rowsImported: progress.current,
            errors: { progress, preview },
          });
        },
        {
          selectedSheets,
          transactionAccountMapping,
          transactionInstrumentMapping,
          householdId: household.id,
          personFilter,
        },
      );

      const payload: ImportJobPayload = {
        preview,
        persist,
        message: persist.message,
        progress: {
          phase: "completed",
          step: "done",
          current: 1,
          total: 1,
        },
      };

      await patchImportJob(db, jobId, {
        status: "completed",
        rowsImported:
          persist.counts.accounts +
          persist.counts.holdings +
          persist.counts.transactions +
          persist.counts.closedPositions +
          persist.counts.dividends +
          persist.counts.budgetEntries +
          persist.counts.aumSnapshots +
          persist.counts.momentumSignals,
        errors: payload,
        completedAt: new Date(),
      });

      return {
        persistTransactionOrBudget:
          persist.counts.transactions > 0 || persist.counts.budgetEntries > 0,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Import failed";
      await patchImportJob(db, jobId, {
        status: "failed",
        errors: {
          error: message,
          preview,
          progress: { phase: "failed", step: "error", current: 0, total: 1 },
        },
        completedAt: new Date(),
      });
      return null;
    }
  });

  if (!committed) return;

  // After the tenant tx commits — expire:0 inside the tx can refill
  // bridge-page with empty fleet, so Einrichten hasPortfolio stays false.
  await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, userId);
  if (committed.persistTransactionOrBudget) {
    await recordRealDataActivation(userId, "import");
  }
}
