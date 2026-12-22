import { describe, expect, it } from "vitest";

import {
  deriveFinapiWebformBaseUrl,
  FINAPI_DEFAULT_SANDBOX_BASE,
  FINAPI_DEFAULT_WEBFORM_SANDBOX_BASE,
  FINAPI_LIVE_WEBFORM_BASE,
  finapiAccessHostIsSandbox,
  isFinapiPublicHttpsCallback,
  isFinapiSandboxAccessBase,
  parseFinapiEnv,
  withFinapiWebFormReturnQuery,
} from "@/lib/captain/account-aggregation/finapi-env-shared";

describe("parseFinapiEnv", () => {
  it("returns null when either secret is missing", () => {
    expect(
      parseFinapiEnv({ clientId: "id", clientSecret: "", baseUrl: null }),
    ).toBeNull();
    expect(
      parseFinapiEnv({ clientId: "", clientSecret: "sec", baseUrl: null }),
    ).toBeNull();
  });

  it("defaults to the finAPI sandbox host", () => {
    const env = parseFinapiEnv({
      clientId: "id",
      clientSecret: "sec",
      baseUrl: null,
    });
    expect(env?.baseUrl).toBe(FINAPI_DEFAULT_SANDBOX_BASE);
    expect(env?.clientId).toBe("id");
  });

  it("strips a trailing slash on a custom base", () => {
    const env = parseFinapiEnv({
      clientId: "id",
      clientSecret: "sec",
      baseUrl: "https://live.finapi.io/",
    });
    expect(env?.baseUrl).toBe("https://live.finapi.io");
    expect(env?.webformBaseUrl).toBe(FINAPI_LIVE_WEBFORM_BASE);
  });

  it("defaults the Web Form host from the Access sandbox", () => {
    const env = parseFinapiEnv({
      clientId: "id",
      clientSecret: "sec",
      baseUrl: null,
    });
    expect(env?.webformBaseUrl).toBe(FINAPI_DEFAULT_WEBFORM_SANDBOX_BASE);
  });

  it("honors an explicit Web Form host", () => {
    const env = parseFinapiEnv({
      clientId: "id",
      clientSecret: "sec",
      baseUrl: "https://sandbox.finapi.io",
      webformBaseUrl: "https://webform-sandbox.finapi.io/",
    });
    expect(env?.webformBaseUrl).toBe(FINAPI_DEFAULT_WEBFORM_SANDBOX_BASE);
  });
});

describe("deriveFinapiWebformBaseUrl", () => {
  it("maps Access sandbox and live hosts", () => {
    expect(deriveFinapiWebformBaseUrl(FINAPI_DEFAULT_SANDBOX_BASE)).toBe(
      FINAPI_DEFAULT_WEBFORM_SANDBOX_BASE,
    );
    expect(deriveFinapiWebformBaseUrl("https://live.finapi.io/")).toBe(
      FINAPI_LIVE_WEBFORM_BASE,
    );
    expect(isFinapiSandboxAccessBase(FINAPI_DEFAULT_SANDBOX_BASE)).toBe(true);
    expect(isFinapiSandboxAccessBase("https://live.finapi.io")).toBe(false);
    expect(
      finapiAccessHostIsSandbox({
        clientId: "id",
        clientSecret: "secret",
        baseUrl: FINAPI_DEFAULT_SANDBOX_BASE,
      }),
    ).toBe(true);
    expect(
      finapiAccessHostIsSandbox({
        clientId: "id",
        clientSecret: "secret",
        baseUrl: "https://live.finapi.io",
      }),
    ).toBe(false);
    expect(
      finapiAccessHostIsSandbox({
        clientId: "",
        clientSecret: "secret",
        baseUrl: FINAPI_DEFAULT_SANDBOX_BASE,
      }),
    ).toBe(false);
  });
});

describe("isFinapiPublicHttpsCallback", () => {
  it("accepts public https and rejects local http", () => {
    expect(
      isFinapiPublicHttpsCallback(
        "https://app.westara.io/api/bank-ais/callback",
      ),
    ).toBe(true);
    expect(
      isFinapiPublicHttpsCallback(
        "http://localhost:3003/api/bank-ais/callback",
      ),
    ).toBe(false);
    expect(
      isFinapiPublicHttpsCallback("https://127.0.0.1/api/bank-ais/callback"),
    ).toBe(false);
    expect(
      isFinapiPublicHttpsCallback("https://192.168.1.10/api/bank-ais/callback"),
    ).toBe(false);
    expect(
      isFinapiPublicHttpsCallback("https://[::1]/api/bank-ais/callback"),
    ).toBe(false);
    expect(
      isFinapiPublicHttpsCallback("https://app.local/api/bank-ais/callback"),
    ).toBe(false);
    expect(
      isFinapiPublicHttpsCallback("https://10.0.0.8/api/bank-ais/callback"),
    ).toBe(false);
    expect(
      isFinapiPublicHttpsCallback("https://172.16.0.4/api/bank-ais/callback"),
    ).toBe(false);
  });
});

describe("withFinapiWebFormReturnQuery", () => {
  it("appends return URLs and language on the Web Form link", () => {
    const next = withFinapiWebFormReturnQuery(
      "https://webform-sandbox.finapi.io/wf/abc",
      "http://localhost:3003/api/bank-ais/callback?ref=captain.1.accounts",
      "de",
    );
    const url = new URL(next);
    expect(url.searchParams.get("redirectUrl")).toBe(
      "http://localhost:3003/api/bank-ais/callback?ref=captain.1.accounts",
    );
    expect(url.searchParams.get("language")).toBe("de");
  });
});
