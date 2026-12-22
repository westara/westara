/**
 * One eToro Holen POST loop — combined depot chrome.
 */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type EtoroConnectHolenRun = {
  imported: number;
  anyPartial: boolean;
  cashAccounts: number;
  importedSample: { symbol: string; type: string } | null;
  cashSkipReason: "scope" | "empty" | "error" | "unsupported" | null;
};

export async function runEtoroConnectHolenSync(
  connections: readonly { id: string }[],
): Promise<EtoroConnectHolenRun> {
  let imported = 0;
  let anyPartial = false;
  let cashAccounts = 0;
  let importedSample: EtoroConnectHolenRun["importedSample"] = null;
  let cashSkipReason: EtoroConnectHolenRun["cashSkipReason"] = null;
  for (const row of connections) {
    const data = await captainFetchJson<{
      sync?: {
        imported?: number;
        partial?: boolean;
        cashAccounts?: number;
        importedSample?: { symbol: string; type: string } | null;
        cashSkipReason?: "scope" | "empty" | "error" | "unsupported" | null;
      };
    }>(withHouseholdPersonQuery("/api/etoro-connect/sync"), {
      method: "POST",
      body: JSON.stringify({ connectionId: row.id }),
    });
    imported += data.sync?.imported ?? 0;
    cashAccounts += data.sync?.cashAccounts ?? 0;
    if (!importedSample && data.sync?.importedSample?.symbol) {
      importedSample = data.sync.importedSample;
    }
    if (data.sync?.partial) anyPartial = true;
    if (!cashSkipReason && data.sync?.cashSkipReason) {
      cashSkipReason = data.sync.cashSkipReason;
    }
  }
  return { imported, anyPartial, cashAccounts, importedSample, cashSkipReason };
}
