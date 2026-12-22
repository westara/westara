/** Client calls for the Immer-so offer. The category save does not use these. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { ImmerSoPreview } from "@/lib/captain/budget/budget-rules-immer-so-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export async function previewImmerSoClient(
  transactionId: string,
  person?: string | null,
): Promise<ImmerSoPreview | null> {
  try {
    const data = await captainFetchJson<{ offer?: ImmerSoPreview | null }>(
      withHouseholdPersonQuery("/api/budget/rules/immer-so/preview", person),
      {
        method: "POST",
        body: JSON.stringify({ transactionId }),
      },
    );
    return data.offer ?? null;
  } catch {
    return null;
  }
}

export async function immerSoMismatchesClient(
  ruleId: string,
  ownerId: string,
  apply: boolean,
  person?: string | null,
): Promise<number> {
  const data = await captainFetchJson<{ count?: number }>(
    withHouseholdPersonQuery(`/api/budget/rules/${ruleId}/immer-so`, person),
    {
      method: "POST",
      body: JSON.stringify({ ownerId, apply }),
    },
  );
  return typeof data.count === "number" ? data.count : 0;
}
