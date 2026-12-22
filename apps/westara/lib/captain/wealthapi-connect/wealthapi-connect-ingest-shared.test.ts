import { describe, expect, it } from "vitest";

import {
  isWealthapiImportExternalRef,
  mapWealthapiBooking,
  wealthapiImportIdentity,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-ingest-shared";
import {
  isWealthapiConnectPickerId,
  wealthapiConnectPickerId,
  wealthapiHolenLabels,
  withWealthapiConnectPicker,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { WEALTHAPI_EXAMPLE_BANK_SLUG } from "@/lib/captain/wealthapi-connect/wealthapi-connect-vendor-shared";

describe("wealthapi identity", () => {
  it("builds slug-scoped refs and rejects AIS-looking strings", () => {
    expect(
      wealthapiImportIdentity({
        slug: WEALTHAPI_EXAMPLE_BANK_SLUG,
        externalId: "abc",
      }),
    ).toBe("wealthapi:TradeRepublic:abc");
    expect(isWealthapiImportExternalRef("wealthapi:TradeRepublic:abc")).toBe(
      true,
    );
    expect(isWealthapiImportExternalRef("bankais:finapi:1")).toBe(false);
  });
});

describe("mapWealthapiBooking", () => {
  it("maps buy qty×price+fee and skips estimated NOL", () => {
    const mapped = mapWealthapiBooking({
      slug: WEALTHAPI_EXAMPLE_BANK_SLUG,
      row: {
        id: 9,
        externalId: "fill-1",
        type: "buy",
        bankBookingDate: "2026-01-02",
        numberOfLots: 2,
        securityPrice: 10,
        amount: 21,
        commission: 1,
        currency: "EUR",
        investment: { tickerSymbol: "SAP", isin: "DE0007164600", name: "SAP" },
      },
    });
    expect(mapped).toMatchObject({
      row: {
        Type: "buy",
        Qty: 2,
        Price: 10,
        Fee: 1,
        Symbol: "SAP",
        "External Ref": "wealthapi:TradeRepublic:fill-1",
      },
    });
    expect(
      mapWealthapiBooking({
        slug: WEALTHAPI_EXAMPLE_BANK_SLUG,
        row: {
          id: 1,
          type: "buy",
          bankBookingDate: "2026-01-02",
          numberOfLots: 1,
          securityPrice: 1,
          dataConsistencyStatus: "BOOKING_WITH_NOL_ESTIMATED",
          investment: { tickerSymbol: "SAP" },
        },
      }),
    ).toEqual({ skip: "unmapped" });
  });
});

describe("picker", () => {
  it("uses wealthapi:slug ids and prepends broker rows", () => {
    const id = wealthapiConnectPickerId(WEALTHAPI_EXAMPLE_BANK_SLUG);
    expect(isWealthapiConnectPickerId(id)).toBe(true);
    expect(
      withWealthapiConnectPicker([{ id: "sparkasse" }], [{ id }]).map(
        (row) => row.id,
      ),
    ).toEqual([id, "sparkasse"]);
    expect(wealthapiHolenLabels(["Trade Republic", "WealthAPI", ""])).toEqual([
      "Trade Republic",
    ]);
  });
});
