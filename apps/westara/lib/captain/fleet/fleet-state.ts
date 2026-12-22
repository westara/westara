import "server-only";

import { getNetWorthFleetRows } from "@/lib/captain/budget/budget-cash-fx-networth";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { getFleetRows, getFleetRowsForLedger } from "@/lib/captain/fleet";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type FleetDataState = "empty" | "live";

/** True when the filtered books have at least one imported holding. Default Me. */
export async function hasFleetData(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<boolean> {
  // S4-c (flag on): same rows as net worth.
  if (await isPortemonnaieEnabledForUser(userId)) {
    return (await getNetWorthFleetRows(userId, personFilter)).length > 0;
  }
  if (personFilter.kind === "me") {
    const rows = await getFleetRows(userId);
    return rows.length > 0;
  }
  const rows = await getFleetRowsForLedger(userId, personFilter);
  return rows.length > 0;
}

export async function getFleetDataState(
  userId: string,
): Promise<FleetDataState> {
  return (await hasFleetData(userId)) ? "live" : "empty";
}
