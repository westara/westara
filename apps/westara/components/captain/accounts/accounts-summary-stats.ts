import type { AccountsSummaryStats } from "@/components/captain/accounts/accounts-summary-strip";
import { accountPositionsColumnKind } from "@/lib/captain/accounts/accounts-positions-column-shared";
import {
  type AccountSettingsRow,
  accountListEventsCount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { accountSourceSplitCounts } from "@/lib/captain/accounts/accounts-source-shared";
import { accountsStripInventoryTotal } from "@/lib/captain/accounts/illiquid-net-shared";
import { normalizeIsoCurrencyCode } from "@/lib/captain/bridge/treasury-shared";

/** Currencies that hold cash on the list, sorted. */
function collectCashCurrenciesFromAccounts(
  rows: AccountSettingsRow[],
): string[] {
  const codes = new Set<string>();
  for (const row of rows) {
    if (row.cashValue <= 0) continue;
    const code = normalizeIsoCurrencyCode(row.nativeCurrency);
    if (code) codes.add(code);
  }
  return [...codes].sort();
}

/** Summary strip numbers for the rows the Konten list shows. */
export function computeAccountsStats(
  rows: AccountSettingsRow[],
): AccountsSummaryStats {
  return {
    accounts: rows.length,
    sourceSplit: accountSourceSplitCounts(rows),
    // Open instrument lines only (depot/other) — cash/BTC use qty or dash in the table.
    positions: rows.reduce((sum, r) => {
      if (accountPositionsColumnKind(r.accountType) !== "instrument_count") {
        return sum;
      }
      return sum + r.positionCount;
    }, 0),
    events: rows.reduce((sum, r) => sum + accountListEventsCount(r), 0),
    totalValue: accountsStripInventoryTotal({ rows }),
    cashValue: rows.reduce((sum, r) => sum + r.cashValue, 0),
    btcValue: rows.reduce((sum, r) => sum + r.btcValue, 0),
    equitiesValue: rows.reduce((sum, r) => sum + r.equitiesValue, 0),
    cashCurrencies: collectCashCurrenciesFromAccounts(rows),
  };
}
