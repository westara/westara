/**
 * One WealthAPI Holen POST loop — combined depot chrome.
 */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type WealthapiConnectHolenRun = {
  imported: number;
  anyPartial: boolean;
  cashAccounts: number;
  importedSample: { symbol: string; type: string } | null;
};

export async function runWealthapiConnectHolenSync(
  connections: readonly { id: string }[],
): Promise<WealthapiConnectHolenRun> {
  let imported = 0;
  let anyPartial = false;
  let cashAccounts = 0;
  let importedSample: WealthapiConnectHolenRun["importedSample"] = null;
  for (const row of connections) {
    const data = await captainFetchJson<{
      sync?: {
        imported?: number;
        partial?: boolean;
        cashAccounts?: number;
        importedSample?: { symbol: string; type: string } | null;
      };
    }>(withHouseholdPersonQuery("/api/wealthapi-connect/sync"), {
      method: "POST",
      body: JSON.stringify({ connectionId: row.id }),
    });
    imported += data.sync?.imported ?? 0;
    cashAccounts += data.sync?.cashAccounts ?? 0;
    if (!importedSample && data.sync?.importedSample?.symbol) {
      importedSample = data.sync.importedSample;
    }
    if (data.sync?.partial) anyPartial = true;
  }
  return { imported, anyPartial, cashAccounts, importedSample };
}
