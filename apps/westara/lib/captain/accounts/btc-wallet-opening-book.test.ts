import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accountHubNavActions } from "@/lib/captain/accounts/account-hub-actions-shared";
import { formatAccountPositionsColumn } from "@/lib/captain/accounts/accounts-positions-format-shared";
import { btcWalletLedgerSymbol } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { ledgerPricePerBtcLabel } from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  type FleetRow,
  partitionFleetRows,
} from "@/lib/captain/fleet/fleet-shared";
import {
  resolveHoldingPricingRoute,
  resolveSharedCoingeckoId,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { priceFeedInstrumentPresent } from "@/lib/captain/pricing/instrument-feed-status-shared";
import { resolveHoldingAssetClass } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  bookingNeedsXbtLiveMark,
  resolveManualAddPrice,
  XBT_LIVE_SOURCE,
  XBT_MANUAL_FOOTNOTE_KEY,
} from "@/lib/captain/pricing/xbt-live-shared";

function row(symbol: string): FleetRow {
  return { symbol, assetClass: "bitcoin" } as FleetRow;
}

describe("BLAKE2b wallet opening book", () => {
  it("prices BTCB2 from xbt.live, in the XBT sleeve, with the footnote", () => {
    expect(btcWalletLedgerSymbol("btc_wallet", "xbt")).toBe("BTCB2");
    expect(resolveHoldingAssetClass({ symbol: "BTCB2" })).toBe("bitcoin");
    expect(
      resolveHoldingPricingRoute({
        symbol: "BTCB2",
        assetClass: "bitcoin",
      }),
    ).toEqual({ kind: "xbt_live" });
    expect(resolveSharedCoingeckoId("BTCB2")).toBeNull();
    const manual = resolveManualAddPrice("BTCB2");
    expect(manual).toMatchObject({
      bookSymbol: "BTCB2",
      source: XBT_LIVE_SOURCE,
      footnoteKey: XBT_MANUAL_FOOTNOTE_KEY,
    });
    const sleeves = partitionFleetRows([row("BTCB2")]);
    expect(sleeves.xbt.map((entry) => entry.symbol)).toEqual(["BTCB2"]);
    expect(sleeves.btc).toHaveLength(0);
  });

  it("keeps a SHA-256 wallet on Bitcoin", () => {
    expect(btcWalletLedgerSymbol("btc_wallet", "bitcoin")).toBe("BTC");
    expect(btcWalletLedgerSymbol("btc_wallet", null)).toBe("BTC");
    expect(
      resolveHoldingPricingRoute({ symbol: "BTC", assetClass: "bitcoin" }).kind,
    ).not.toBe("xbt_live");
    const sleeves = partitionFleetRows([row("BTC")]);
    expect(sleeves.btc.map((entry) => entry.symbol)).toEqual(["BTC"]);
    expect(sleeves.xbt).toHaveLength(0);
    expect(bookingNeedsXbtLiveMark(["BTC"])).toBe(false);
    expect(resolveSharedCoingeckoId("BTC")).toBe("bitcoin");
    expect(
      priceFeedInstrumentPresent({ symbol: "BTC", hasUserInstrument: false }),
    ).toBe(false);
    expect(ledgerPricePerBtcLabel("EUR")).toBe("Price per Bitcoin BTC (EUR)");
    expect(ledgerPricePerBtcLabel("EUR", "bitcoin")).toBe(
      "Price per Bitcoin BTC (EUR)",
    );
  });

  it("attaches xbt.live for every BTCB2 booking and keeps the chain wording", () => {
    expect(bookingNeedsXbtLiveMark(["BTCB2"])).toBe(true);
    expect(bookingNeedsXbtLiveMark(["BIP110", "AAPL"])).toBe(true);
    expect(bookingNeedsXbtLiveMark(["XBT"])).toBe(false);
    expect(
      priceFeedInstrumentPresent({
        symbol: "BTCB2",
        hasUserInstrument: false,
      }),
    ).toBe(true);
    expect(ledgerPricePerBtcLabel("EUR", "xbt")).toBe(
      "Price per Bitcoin XBT (EUR)",
    );
    expect(
      formatAccountPositionsColumn(
        {
          accountType: "btc_wallet",
          network: "xbt",
          positionCount: 1,
          btcQuantity: 0,
          xbtQuantity: 1,
        },
        "en-US",
      ),
    ).toBe("1");
    expect(
      formatAccountPositionsColumn(
        {
          accountType: "btc_wallet",
          network: "bitcoin",
          positionCount: 1,
          btcQuantity: 1,
          xbtQuantity: 0,
        },
        "en-US",
      ),
    ).toContain("BTC");
    expect(
      accountHubNavActions({
        id: "w1",
        accountType: "btc_wallet",
        network: "xbt",
        positionCount: 1,
      }).find((action) => action.id === "view_xbt_holdings")?.href,
    ).toBe("/fleet?view=xbt&accountId=w1");
    const write = readFileSync(
      new URL("../reports/logbook-transactions-write.ts", import.meta.url),
      "utf8",
    );
    const statementWrite = readFileSync(
      new URL("../statements/statement-write.ts", import.meta.url),
      "utf8",
    );
    expect(statementWrite).toContain("scheduleXbtLiveMarkRefresh(");
    expect(statementWrite).not.toContain("await refreshXbtLiveMarkBestEffort(");
    const schedules = write.split("scheduleXbtLiveMarkRefresh(").length - 1;
    expect(schedules).toBeGreaterThanOrEqual(3);
    expect(write).toContain("after(run)");
    expect(write).not.toContain("await refreshXbtLiveMarkBestEffort(");
    expect(write).toContain("refreshXbtLiveMarkBestEffort(");
    expect(write).not.toContain("fetchCoinGeckoPrices");
  });
});
