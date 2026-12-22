/** Client-safe fetch helper for fleet holding rows. */

import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export function warnFleetHoldingsRefreshFailure(error: unknown): void {
  if (process.env.NODE_ENV === "production") return;
  console.warn("[fleet-holdings-refresh]", { error });
}

export async function fetchFleetHoldingsClient(): Promise<FleetRow[]> {
  const res = await fetch(withHouseholdPersonQuery("/api/fleet/holdings"), {
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as {
    rows?: FleetRow[];
    error?: string;
  } | null;
  if (!res.ok || !data?.rows) {
    throw new Error(data?.error ?? "Could not load fleet holdings.");
  }
  return data.rows;
}
