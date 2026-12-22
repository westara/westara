/**
 * Typed logbook API client — uses captainFetch for request-id + error envelope.
 */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export async function createLogbookTransactionClient(
  body: unknown,
): Promise<{ ok: boolean; transaction: unknown }> {
  return captainFetchJson(
    withHouseholdPersonQuery("/api/logbook/transactions"),
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function updateLogbookTransactionClient(
  id: string,
  body: unknown,
): Promise<{ ok: boolean; transaction: unknown }> {
  return captainFetchJson(
    withHouseholdPersonQuery(`/api/logbook/transactions/${id}`),
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
}

export async function deleteLogbookTransactionClient(
  id: string,
): Promise<{ ok: boolean }> {
  return captainFetchJson(
    withHouseholdPersonQuery(`/api/logbook/transactions/${id}`),
    {
      method: "DELETE",
    },
  );
}
