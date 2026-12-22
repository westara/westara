import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type FleetHealResponse = {
  ok?: boolean;
  healed?: number;
  remaining?: number;
  scanned?: { mismatchCount?: number; healableCount?: number };
  error?: string;
};

export type FleetRebuildResponse = {
  ok?: boolean;
  error?: string;
};

export async function postFleetHeal(): Promise<FleetHealResponse> {
  return captainFetchJson<FleetHealResponse>(
    withHouseholdPersonQuery("/api/fleet/reconcile"),
    { method: "POST" },
  );
}

export async function postFleetRebuild(options?: {
  backfill?: boolean;
  /** Explicit write. API defaults to dry-run; the UI Rebuild button must opt in. */
  dryRun?: boolean;
}): Promise<FleetRebuildResponse> {
  return captainFetchJson<FleetRebuildResponse>(
    withHouseholdPersonQuery("/api/fleet/rebuild"),
    {
      method: "POST",
      body: JSON.stringify({
        backfill: options?.backfill ?? true,
        // UI Rebuild must rewrite holdings — never ride the dry-run default.
        dryRun: options?.dryRun ?? false,
      }),
    },
  );
}
