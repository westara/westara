/** Client-safe POST helper for deferred rollup repair on budget pages. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export async function reconcileBudgetActualsClient(
  year?: number,
  month?: number,
): Promise<{ buckets: number; changed: number | null }> {
  const params = new URLSearchParams();
  if (year != null) params.set("year", String(year));
  if (month != null) params.set("month", String(month));
  const qs = params.toString();
  const data = await captainFetchJson<{ buckets?: number; changed?: number }>(
    withHouseholdPersonQuery(
      `/api/budget/entries/reconcile-actuals${qs ? `?${qs}` : ""}`,
    ),
    { method: "POST", cache: "no-store" },
  );
  // An older server sends no count: treat that as changed, so the page
  // still refreshes.
  return {
    buckets: data.buckets ?? 0,
    changed: typeof data.changed === "number" ? data.changed : null,
  };
}
