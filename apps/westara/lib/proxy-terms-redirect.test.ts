import { describe, expect, it } from "vitest";

import {
  matchProductTermsPath,
  productTermsRedirect,
} from "./proxy-terms-redirect";

const APP = "https://app.westara.io";

describe("product terms redirect", () => {
  it("sends /terms to the public www terms page", () => {
    expect(matchProductTermsPath("/terms")).toEqual({ locale: null });
    expect(matchProductTermsPath("/terms/")).toEqual({ locale: null });
    expect(
      productTermsRedirect({
        path: "/terms",
        requestOrigin: APP,
        productPublicOrigin: APP,
        nodeEnv: "production",
      }),
    ).toEqual({
      url: "https://www.westara.io/terms",
      status: 307,
    });
  });

  it("sends the locale path to the same page with locale", () => {
    expect(matchProductTermsPath("/en/terms")).toEqual({ locale: "en" });
    expect(matchProductTermsPath("/fr/terms/")).toEqual({ locale: "fr" });
    expect(
      productTermsRedirect({
        path: "/en/terms",
        requestOrigin: APP,
        productPublicOrigin: APP,
        nodeEnv: "production",
        search: "?theme=light",
        permanent: true,
      }),
    ).toEqual({
      url: "https://www.westara.io/terms?theme=light",
      status: 308,
    });
  });

  it("ignores other paths and refuses a same-origin loop", () => {
    expect(matchProductTermsPath("/login")).toBeNull();
    expect(matchProductTermsPath("/en/privacy")).toBeNull();
    expect(matchProductTermsPath("/terms/extra")).toBeNull();
    expect(
      productTermsRedirect({
        path: "/bridge",
        requestOrigin: APP,
        nodeEnv: "production",
      }),
    ).toBeNull();
    expect(
      productTermsRedirect({
        path: "/terms",
        requestOrigin: "https://www.westara.io",
        marketingSiteUrl: "https://www.westara.io",
        nodeEnv: "production",
      }),
    ).toBeNull();
  });
});
