import { describe, expect, it } from "vitest";

import { WEALTHAPI_AIS_PROVIDER } from "@/lib/captain/wealthapi-connect/wealthapi-connect-env-shared";
import {
  buildWealthApiTppWebFormBody,
  mapWealthApiBanks,
  WEALTHAPI_AIS_REFUSED,
  WEALTHAPI_EXAMPLE_BANK_SLUG,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-vendor-shared";

describe("buildWealthApiTppWebFormBody", () => {
  it("locks WEALTH_API and accepts the TradeRepublic example slug", () => {
    expect(
      buildWealthApiTppWebFormBody({
        bankSlug: WEALTHAPI_EXAMPLE_BANK_SLUG,
        redirectUrl: "https://app.westara.io/api/wealthapi-connect/callback",
      }),
    ).toEqual({
      bankSlug: "TradeRepublic",
      multibankingApiProvider: "WEALTH_API",
      redirectUrl: "https://app.westara.io/api/wealthapi-connect/callback",
    });
  });

  it("refuses FIN_API so this rail cannot become a third AIS", () => {
    expect(() =>
      buildWealthApiTppWebFormBody({
        bankSlug: WEALTHAPI_EXAMPLE_BANK_SLUG,
        multibankingApiProvider: WEALTHAPI_AIS_PROVIDER,
      }),
    ).toThrow(WEALTHAPI_AIS_REFUSED);
  });
});

describe("mapWealthApiBanks", () => {
  it("keeps WEALTH_API rows and drops FIN_API", () => {
    const rows = mapWealthApiBanks({
      banks: [
        {
          slug: WEALTHAPI_EXAMPLE_BANK_SLUG,
          name: "Trade Republic",
          bic: "SOBKDEBBXXX",
          iconUrl: "https://example.test/tr.png",
          multibankingApiProvider: "WEALTH_API",
        },
        {
          slug: "SomeSparkasse",
          name: "Sparkasse",
          multibankingApiProvider: "FIN_API",
        },
        { slug: "", name: "Empty", multibankingApiProvider: "WEALTH_API" },
      ],
    });
    expect(rows).toEqual([
      {
        slug: "TradeRepublic",
        name: "Trade Republic",
        bic: "SOBKDEBBXXX",
        iconUrl: "https://example.test/tr.png",
      },
    ]);
  });
});
