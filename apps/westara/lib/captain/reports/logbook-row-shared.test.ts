import { describe, expect, it } from "vitest";

import { BANK_AIS_DEPOT_HOLDING_NOTE } from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import { BTC_WATCH_RECONCILE_NOTES } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import {
  logbookRowBadgeKind,
  logbookRowDisplayName,
  logbookRowFeeTaxValue,
  logbookRowIsDepotSnapshot,
} from "@/lib/captain/reports/logbook-row-shared";

describe("logbookRowFeeTaxValue", () => {
  it("hides fee and tax on Open Banking snapshot Kaufs", () => {
    expect(logbookRowIsDepotSnapshot(BANK_AIS_DEPOT_HOLDING_NOTE)).toBe(true);
    expect(logbookRowFeeTaxValue(0, BANK_AIS_DEPOT_HOLDING_NOTE)).toBeNull();
    expect(logbookRowFeeTaxValue(12.5, "CSV import")).toBe(12.5);
  });

  it("hides fee and tax on watch-only UTXO plugs", () => {
    expect(
      logbookRowFeeTaxValue(0, BTC_WATCH_RECONCILE_NOTES, "btc:reconcile:acct"),
    ).toBeNull();
  });
});

describe("logbookRowBadgeKind", () => {
  it("labels a watch-only plug as adjustment, not a transfer", () => {
    expect(
      logbookRowBadgeKind({
        transactionType: "transfer_out",
        notes: BTC_WATCH_RECONCILE_NOTES,
        externalRef: "btc:reconcile:acct",
      }),
    ).toBe("adjustment");
    expect(
      logbookRowDisplayName(
        {
          name: null,
          notes: BTC_WATCH_RECONCILE_NOTES,
          externalRef: "btc:reconcile:acct",
        },
        "Balance adjustment",
      ),
    ).toBe("Balance adjustment");
  });
});
